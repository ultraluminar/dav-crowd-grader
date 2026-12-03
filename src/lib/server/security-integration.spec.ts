import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Cookies, RequestEvent } from '@sveltejs/kit';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { handle } from '../../hooks.server.js';
import { POST as adminCyclesPost } from '../../routes/api/admin/cycles/+server.js';
import { POST as adminCycleReactivatePost } from '../../routes/api/admin/cycles/[id]/reactivate/+server.js';
import { POST as adminLoginPost } from '../../routes/api/admin/login/+server.js';
import { PUT as adminMembersSyncPut } from '../../routes/api/admin/members/sync/+server.js';
import {
	DELETE as adminTagResetDelete,
	GET as adminTagResetGet,
	POST as adminTagResetPost
} from '../../routes/api/admin/tags/[tagId]/reset/+server.js';
import { POST as authLoginPost } from '../../routes/api/auth/login/+server.js';
import { POST as authLogoutPost } from '../../routes/api/auth/logout/+server.js';
import {
	DELETE as voteDelete,
	PUT as votePut
} from '../../routes/api/routes/[tagId]/vote/+server.js';
import { GET as healthGet } from '../../routes/health/+server.js';
import { buildPreHashFromRaw, DEFAULT_NORMALIZATION_CONFIG } from '../shared/member-hash.js';
import { resetConfigCacheForTests } from './config.js';
import { hashAdminPassword } from './crypto.js';
import { closeDatabaseForTests } from './db/index.js';
import {
	adminLoginGlobalLimiter,
	adminLoginIpLimiter,
	memberLoginGlobalLimiter,
	memberLoginIpLimiter,
	voteSessionLimiter
} from './rate-limit.js';

const TEST_ORIGIN = 'https://grad.dav-test.de';
const TEST_ADMIN_PASSWORD = 'super-secure-dav-admin-pass';

interface CookieEntry {
	value: string;
	opts?: Record<string, unknown>;
}

type AnyRouteHandler = (event: never) => Response | Promise<Response>;

class TestCookieJar {
	readonly store = new Map<string, CookieEntry>();

	asSvelteCookies(): Cookies {
		const jar = this.store;
		return {
			get: (name: string) => jar.get(name)?.value,
			getAll: () =>
				Array.from(jar.entries()).map(([name, entry]) => ({ name, value: entry.value })),
			set: (name: string, value: string, opts?: Record<string, unknown>) => {
				jar.set(name, { value, opts });
			},
			delete: (name: string) => {
				jar.delete(name);
			},
			serialize: (name: string, value: string) => `${name}=${value}`
		} as unknown as Cookies;
	}
}

async function invokeThroughHook(options: {
	method: string;
	pathname: string;
	handler: AnyRouteHandler;
	params?: Record<string, string>;
	body?: unknown;
	headers?: Record<string, string>;
	jar?: TestCookieJar;
	clientAddress?: string;
}): Promise<Response> {
	const jar = options.jar ?? new TestCookieJar();
	const headers = new Headers(options.headers ?? {});
	let rawBody: string | undefined;
	if (options.body !== undefined) {
		if (!headers.has('content-type')) {
			headers.set('content-type', 'application/json');
		}
		rawBody = JSON.stringify(options.body);
	}

	const url = new URL(options.pathname, TEST_ORIGIN);
	const request = new Request(url, {
		method: options.method,
		headers,
		body: rawBody
	});

	const event = {
		cookies: jar.asSvelteCookies(),
		fetch: globalThis.fetch,
		getClientAddress: () => options.clientAddress ?? '198.51.100.10',
		locals: { member: null, isAdmin: false },
		params: options.params ?? {},
		platform: undefined,
		request,
		route: { id: options.pathname },
		setHeaders: () => {},
		url,
		isDataRequest: false,
		isSubRequest: false,
		tracing: {}
	} as unknown as RequestEvent;

	return handle({
		event,
		resolve: async (resolvedEvent) => {
			return options.handler(resolvedEvent as never);
		}
	});
}

describe('HTTP security boundary & end-to-end server workflows', () => {
	let tempDir: string;
	let envBackup: Record<string, string | undefined>;

	beforeEach(() => {
		tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dav-cg-sec-'));
		const dbFile = path.join(tempDir, 'test.sqlite');

		envBackup = {
			NODE_ENV: process.env.NODE_ENV,
			PUBLIC_BASE_URL: process.env.PUBLIC_BASE_URL,
			DATABASE_PATH: process.env.DATABASE_PATH,
			MEMBER_PEPPER: process.env.MEMBER_PEPPER,
			VOTE_PEPPER: process.env.VOTE_PEPPER,
			ADMIN_PASSWORD_HASH: process.env.ADMIN_PASSWORD_HASH,
			TRUST_PROXY: process.env.TRUST_PROXY,
			XFF_DEPTH: process.env.XFF_DEPTH,
			MAX_TAG_ID: process.env.MAX_TAG_ID
		};

		process.env.NODE_ENV = 'test';
		process.env.PUBLIC_BASE_URL = TEST_ORIGIN;
		process.env.DATABASE_PATH = dbFile;
		process.env.MEMBER_PEPPER = 'a'.repeat(64);
		process.env.VOTE_PEPPER = 'b'.repeat(64);
		process.env.ADMIN_PASSWORD_HASH = hashAdminPassword(TEST_ADMIN_PASSWORD);
		process.env.TRUST_PROXY = 'true';
		process.env.XFF_DEPTH = '1';
		process.env.MAX_TAG_ID = '150';

		resetConfigCacheForTests();
		closeDatabaseForTests();
		memberLoginIpLimiter.clear();
		memberLoginGlobalLimiter.clear();
		adminLoginIpLimiter.clear();
		adminLoginGlobalLimiter.clear();
		voteSessionLimiter.clear();
	});

	afterEach(() => {
		closeDatabaseForTests();
		resetConfigCacheForTests();
		for (const [key, value] of Object.entries(envBackup)) {
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
		fs.rmSync(tempDir, { recursive: true, force: true });
	});

	async function loginAsAdmin(): Promise<TestCookieJar> {
		const jar = new TestCookieJar();
		const res = await invokeThroughHook({
			method: 'POST',
			pathname: '/api/admin/login',
			handler: adminLoginPost,
			headers: { origin: TEST_ORIGIN },
			body: { password: TEST_ADMIN_PASSWORD },
			jar
		});
		expect(res.status).toBe(200);
		return jar;
	}

	async function makePreHash(number: string, lastName: string): Promise<string> {
		const res = await buildPreHashFromRaw(number, lastName, DEFAULT_NORMALIZATION_CONFIG);
		if (!res.ok) throw new Error(`Unexpected hash failure: ${res.error}`);
		return res.preHash;
	}

	it('enforces CSRF origin checks on mutating API routes and attaches strict security headers', async () => {
		// GET /health works without Origin and carries hardened security headers
		const healthRes = await invokeThroughHook({
			method: 'GET',
			pathname: '/health',
			handler: healthGet
		});
		expect(healthRes.status).toBe(200);
		expect(healthRes.headers.get('x-frame-options')).toBe('DENY');
		expect(healthRes.headers.get('x-content-type-options')).toBe('nosniff');
		expect(healthRes.headers.get('referrer-policy')).toBe('no-referrer');
		expect(healthRes.headers.get('permissions-policy')).toContain('camera=()');

		// Evil Origin header -> 403
		const evilOriginRes = await invokeThroughHook({
			method: 'POST',
			pathname: '/api/admin/login',
			handler: adminLoginPost,
			headers: { origin: 'https://evil.example' },
			body: { password: TEST_ADMIN_PASSWORD }
		});
		expect(evilOriginRes.status).toBe(403);

		// Evil Referer header -> 403
		const evilRefererRes = await invokeThroughHook({
			method: 'PUT',
			pathname: '/api/routes/42/vote',
			handler: votePut,
			params: { tagId: '42' },
			headers: { referer: 'https://evil.example/phish' },
			body: { gradeIndex: 10 }
		});
		expect(evilRefererRes.status).toBe(403);

		// Missing Origin + Referer + cross-site fetch -> 403
		const crossSiteRes = await invokeThroughHook({
			method: 'DELETE',
			pathname: '/api/routes/42/vote',
			handler: voteDelete,
			params: { tagId: '42' },
			headers: { 'sec-fetch-site': 'cross-site' }
		});
		expect(crossSiteRes.status).toBe(403);

		// Valid Sec-Fetch-Site: same-origin passes CSRF gate (reaches auth -> 401)
		const sameOriginFetchRes = await invokeThroughHook({
			method: 'DELETE',
			pathname: '/api/routes/42/vote',
			handler: voteDelete,
			params: { tagId: '42' },
			headers: { 'sec-fetch-site': 'same-origin' }
		});
		expect(sameOriginFetchRes.status).toBe(401);
	});

	it('enforces login rate limiting on member and admin endpoints and blocks X-Forwarded-For spoofing', async () => {
		const bogusPreHash = await makePreHash('999999', 'Unbekannt');

		// 5 failed member login attempts from real proxy hop 203.0.113.55 (with spoofed left hops!)
		for (let i = 0; i < 5; i++) {
			const res = await invokeThroughHook({
				method: 'POST',
				pathname: '/api/auth/login',
				handler: authLoginPost,
				headers: {
					origin: TEST_ORIGIN,
					'x-forwarded-for': `10.0.0.${i}, 172.16.0.${i}, 203.0.113.55`
				},
				body: { preHash: bogusPreHash }
			});
			expect(res.status).toBe(401);
		}

		// 6th attempt from same rightmost hop -> 429 despite fresh spoofed leftmost IP
		const memberBlocked = await invokeThroughHook({
			method: 'POST',
			pathname: '/api/auth/login',
			handler: authLoginPost,
			headers: {
				origin: TEST_ORIGIN,
				'x-forwarded-for': '192.0.2.250, 203.0.113.55'
			},
			body: { preHash: bogusPreHash }
		});
		expect(memberBlocked.status).toBe(429);
		expect(Number(memberBlocked.headers.get('retry-after'))).toBeGreaterThan(0);

		// Admin login: 3 failed attempts -> 4th blocked with 429
		for (let i = 0; i < 3; i++) {
			const res = await invokeThroughHook({
				method: 'POST',
				pathname: '/api/admin/login',
				handler: adminLoginPost,
				headers: {
					origin: TEST_ORIGIN,
					'x-forwarded-for': '203.0.113.77'
				},
				body: { password: 'wrong-password' }
			});
			expect(res.status).toBe(401);
		}

		const adminBlocked = await invokeThroughHook({
			method: 'POST',
			pathname: '/api/admin/login',
			handler: adminLoginPost,
			headers: {
				origin: TEST_ORIGIN,
				'x-forwarded-for': '203.0.113.77'
			},
			body: { password: TEST_ADMIN_PASSWORD }
		});
		expect(adminBlocked.status).toBe(429);
		expect(Number(adminBlocked.headers.get('retry-after'))).toBeGreaterThan(0);
	});

	it('handles concurrent vote UPSERTs without duplicates and revokes sessions when member is removed in sync', async () => {
		const adminJar = await loginAsAdmin();
		const m1Hash = await makePreHash('123-00-004512', 'Müller');
		const m2Hash = await makePreHash('123-00-008811', 'Weiß');
		const m3Hash = await makePreHash('123-00-009900', 'Schmidt');

		// Sync 3 members
		const syncRes = await invokeThroughHook({
			method: 'PUT',
			pathname: '/api/admin/members/sync',
			handler: adminMembersSyncPut,
			headers: { origin: TEST_ORIGIN },
			body: { preHashes: [m1Hash, m2Hash, m3Hash] },
			jar: adminJar
		});
		expect(syncRes.status).toBe(200);

		// All 3 members log in (m1 uses ASCII umlaut + short suffix)
		const m1LoginHash = await makePreHash('4512', 'Mueller');
		expect(m1LoginHash).toBe(m1Hash);

		const jars = [new TestCookieJar(), new TestCookieJar(), new TestCookieJar()];
		for (const [idx, preHash] of [m1LoginHash, m2Hash, m3Hash].entries()) {
			const res = await invokeThroughHook({
				method: 'POST',
				pathname: '/api/auth/login',
				handler: authLoginPost,
				headers: { origin: TEST_ORIGIN },
				body: { preHash },
				jar: jars[idx]
			});
			expect(res.status).toBe(200);
		}

		// Fire parallel concurrent UPSERTs (same member toggling rapidly + 2 peers simultaneously)
		const concurrentVotes = await Promise.all([
			...[8, 9, 10, 11, 12].map((gradeIndex) =>
				invokeThroughHook({
					method: 'PUT',
					pathname: '/api/routes/42/vote',
					handler: votePut,
					params: { tagId: '42' },
					headers: { origin: TEST_ORIGIN },
					body: { gradeIndex },
					jar: jars[0]
				})
			),
			invokeThroughHook({
				method: 'PUT',
				pathname: '/api/routes/42/vote',
				handler: votePut,
				params: { tagId: '42' },
				headers: { origin: TEST_ORIGIN },
				body: { gradeIndex: 10 },
				jar: jars[1]
			}),
			invokeThroughHook({
				method: 'PUT',
				pathname: '/api/routes/42/vote',
				handler: votePut,
				params: { tagId: '42' },
				headers: { origin: TEST_ORIGIN },
				body: { gradeIndex: 11 },
				jar: jars[2]
			})
		]);

		for (const res of concurrentVotes) {
			expect(res.status).toBe(200);
		}

		// Final consistent check: exactly 3 distinct votes (no duplicate from concurrent UPSERTs)
		const finalVote = await invokeThroughHook({
			method: 'PUT',
			pathname: '/api/routes/42/vote',
			handler: votePut,
			params: { tagId: '42' },
			headers: { origin: TEST_ORIGIN },
			body: { gradeIndex: 12 },
			jar: jars[0]
		});
		expect(finalVote.status).toBe(200);
		const finalPayload = (await finalVote.json()) as {
			stats: { count: number; medianLabel: string };
		};
		expect(finalPayload.stats.count).toBe(3);
		expect(finalPayload.stats.medianLabel).toBe('7-'); // [10 (6+), 11 (7-), 12 (7)] -> median 7-

		// Admin re-syncs removing member 1 -> member 1's active session is immediately revoked
		const resync = await invokeThroughHook({
			method: 'PUT',
			pathname: '/api/admin/members/sync',
			handler: adminMembersSyncPut,
			headers: { origin: TEST_ORIGIN },
			body: { preHashes: [m2Hash, m3Hash] },
			jar: adminJar
		});
		expect(resync.status).toBe(200);

		const revokedRes = await invokeThroughHook({
			method: 'PUT',
			pathname: '/api/routes/42/vote',
			handler: votePut,
			params: { tagId: '42' },
			headers: { origin: TEST_ORIGIN },
			body: { gradeIndex: 9 },
			jar: jars[0]
		});
		expect(revokedRes.status).toBe(401);
		expect(jars[0].store.size).toBe(0);

		// Member 2 can cleanly log out
		const logoutRes = await invokeThroughHook({
			method: 'POST',
			pathname: '/api/auth/logout',
			handler: authLogoutPost,
			headers: { origin: TEST_ORIGIN },
			body: {},
			jar: jars[1]
		});
		expect(logoutRes.status).toBe(200);
		expect(jars[1].store.size).toBe(0);
	});

	it('executes full cycle switch, duplicate-label guard, cycle undo, and single-tag reset/undo HTTP flows', async () => {
		const adminJar = await loginAsAdmin();
		const memberHash = await makePreHash('4512', 'Müller');
		await invokeThroughHook({
			method: 'PUT',
			pathname: '/api/admin/members/sync',
			handler: adminMembersSyncPut,
			headers: { origin: TEST_ORIGIN },
			body: { preHashes: [memberHash] },
			jar: adminJar
		});

		const memberJar = new TestCookieJar();
		await invokeThroughHook({
			method: 'POST',
			pathname: '/api/auth/login',
			handler: authLoginPost,
			headers: { origin: TEST_ORIGIN },
			body: { preHash: memberHash },
			jar: memberJar
		});

		// Member votes on tag #42 in initial cycle (id=1)
		const v1 = await invokeThroughHook({
			method: 'PUT',
			pathname: '/api/routes/42/vote',
			handler: votePut,
			params: { tagId: '42' },
			headers: { origin: TEST_ORIGIN },
			body: { gradeIndex: 11 },
			jar: memberJar
		});
		expect(v1.status).toBe(200);

		// Start new cycle -> succeeds; duplicate German umlaut case variant -> 409
		const startC2 = await invokeThroughHook({
			method: 'POST',
			pathname: '/api/admin/cycles',
			handler: adminCyclesPost,
			headers: { origin: TEST_ORIGIN },
			body: { label: 'Umschrauben Frühjahr 2027', confirm: true },
			jar: adminJar
		});
		expect(startC2.status).toBe(200);

		const dupCycle = await invokeThroughHook({
			method: 'POST',
			pathname: '/api/admin/cycles',
			handler: adminCyclesPost,
			headers: { origin: TEST_ORIGIN },
			body: { label: 'umschrauben FRÜHJAHR 2027', confirm: true },
			jar: adminJar
		});
		expect(dupCycle.status).toBe(409);

		// Reactivate cycle 1 -> empty cycle 2 is auto-deleted and its name is freed
		const reactivateRes = await invokeThroughHook({
			method: 'POST',
			pathname: '/api/admin/cycles/1/reactivate',
			handler: adminCycleReactivatePost,
			params: { id: '1' },
			headers: { origin: TEST_ORIGIN },
			body: { confirm: true },
			jar: adminJar
		});
		expect(reactivateRes.status).toBe(200);
		const reactivateJson = (await reactivateRes.json()) as { previousCycleAction: string };
		expect(reactivateJson.previousCycleAction).toBe('deleted_empty');

		// Single-tag reset on #42 -> status shows 0 active votes and canUndo=true
		const resetTagRes = await invokeThroughHook({
			method: 'POST',
			pathname: '/api/admin/tags/42/reset',
			handler: adminTagResetPost,
			params: { tagId: '42' },
			headers: { origin: TEST_ORIGIN },
			body: { confirm: true },
			jar: adminJar
		});
		expect(resetTagRes.status).toBe(200);

		const statusAfterReset = await invokeThroughHook({
			method: 'GET',
			pathname: '/api/admin/tags/42/reset',
			handler: adminTagResetGet,
			params: { tagId: '42' },
			jar: adminJar
		});
		expect(statusAfterReset.status).toBe(200);
		const statusJson = (await statusAfterReset.json()) as {
			status: { activeVoteCount: number; canUndo: boolean };
		};
		expect(statusJson.status.activeVoteCount).toBe(0);
		expect(statusJson.status.canUndo).toBe(true);

		// Undo single-tag reset restores the 1 vote
		const undoRes = await invokeThroughHook({
			method: 'DELETE',
			pathname: '/api/admin/tags/42/reset',
			handler: adminTagResetDelete,
			params: { tagId: '42' },
			headers: { origin: TEST_ORIGIN },
			jar: adminJar
		});
		expect(undoRes.status).toBe(200);
		const undoJson = (await undoRes.json()) as { result: { restoredVoteCount: number } };
		expect(undoJson.result.restoredVoteCount).toBe(1);

		// Reset again + submit new vote -> undo is now blocked (409)
		await invokeThroughHook({
			method: 'POST',
			pathname: '/api/admin/tags/42/reset',
			handler: adminTagResetPost,
			params: { tagId: '42' },
			headers: { origin: TEST_ORIGIN },
			body: { confirm: true },
			jar: adminJar
		});
		await invokeThroughHook({
			method: 'PUT',
			pathname: '/api/routes/42/vote',
			handler: votePut,
			params: { tagId: '42' },
			headers: { origin: TEST_ORIGIN },
			body: { gradeIndex: 14 },
			jar: memberJar
		});

		const blockedUndo = await invokeThroughHook({
			method: 'DELETE',
			pathname: '/api/admin/tags/42/reset',
			handler: adminTagResetDelete,
			params: { tagId: '42' },
			headers: { origin: TEST_ORIGIN },
			jar: adminJar
		});
		expect(blockedUndo.status).toBe(409);
	});
});
