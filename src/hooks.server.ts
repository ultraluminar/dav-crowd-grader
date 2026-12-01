import { json } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import {
	ADMIN_SESSION_COOKIE,
	clearAdminSessionCookie,
	clearMemberSessionCookie,
	isAllowedMutatingOrigin,
	MEMBER_SESSION_COOKIE,
	setMemberSessionCookie
} from '#lib/server/auth.js';
import { getConfig } from '#lib/server/config.js';
import { hashSessionToken } from '#lib/server/crypto.js';
import { getRepository } from '#lib/server/db/index.js';

const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
let lastCleanupAt = 0;

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export const handle: Handle = async ({ event, resolve }) => {
	const config = getConfig();
	const repo = getRepository();

	// Opportunistic expired session cleanup (at most once per hour)
	const now = Date.now();
	if (now - lastCleanupAt > CLEANUP_INTERVAL_MS) {
		lastCleanupAt = now;
		try {
			repo.cleanupExpiredSessions();
		} catch {
			// Ignore transient cleanup failures
		}
	}

	// CSRF defense-in-depth for mutating API endpoints
	if (event.url.pathname.startsWith('/api/') && MUTATING_METHODS.has(event.request.method)) {
		if (!isAllowedMutatingOrigin(event, config)) {
			return json({ error: 'Ungültige Anfrage-Herkunft (CSRF-Schutz).' }, { status: 403 });
		}
	}

	// Authenticate member session if present
	event.locals.member = null;
	const rawMemberToken = event.cookies.get(MEMBER_SESSION_COOKIE);
	if (rawMemberToken) {
		const sessionIdHash = hashSessionToken(rawMemberToken);
		const session = repo.getMemberSession(sessionIdHash);
		if (session && repo.isMemberAllowed(session.memberHash)) {
			event.locals.member = {
				memberHash: session.memberHash,
				sessionIdHash
			};
			// Rolling cookie refresh at most once per day
			if (repo.touchMemberSessionIfStale(sessionIdHash, config.sessionTtlDays)) {
				setMemberSessionCookie(event.cookies, rawMemberToken, config);
			}
		} else {
			if (session) {
				repo.deleteMemberSession(sessionIdHash);
			}
			clearMemberSessionCookie(event.cookies, config);
		}
	}

	// Authenticate admin session if present
	event.locals.isAdmin = false;
	const rawAdminToken = event.cookies.get(ADMIN_SESSION_COOKIE);
	if (rawAdminToken) {
		const adminSessionHash = hashSessionToken(rawAdminToken);
		if (repo.hasValidAdminSession(adminSessionHash)) {
			event.locals.isAdmin = true;
		} else {
			clearAdminSessionCookie(event.cookies, config);
		}
	}

	const response = await resolve(event);

	// Security headers (CSP is managed by SvelteKit with per-request nonces)
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'no-referrer');
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

	return response;
};
