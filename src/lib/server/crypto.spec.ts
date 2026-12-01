import { describe, expect, it } from 'vitest';
import {
	computeMemberHash,
	computeVoterKey,
	generateSessionToken,
	hashAdminPassword,
	hashSessionToken,
	isValidAdminPasswordHash,
	verifyAdminPassword
} from './crypto.js';

describe('server crypto primitives', () => {
	it('produces deterministic HMAC member hashes that depend on MEMBER_PEPPER', () => {
		const preHash = 'a'.repeat(64);
		const h1 = computeMemberHash(preHash, 'pepper-one-000000000000000000000000');
		const h2 = computeMemberHash(preHash, 'pepper-two-000000000000000000000000');

		expect(h1).toMatch(/^[0-9a-f]{64}$/);
		expect(h1).not.toBe(preHash);
		expect(h1).not.toBe(h2);
	});

	it('isolates voter keys across cycles so votes cannot be correlated between resets', () => {
		const memberHash = 'b'.repeat(64);
		const pepper = 'vote-pepper-000000000000000000000000';
		const k1 = computeVoterKey(memberHash, 1, pepper);
		const k2 = computeVoterKey(memberHash, 2, pepper);

		expect(k1).toMatch(/^[0-9a-f]{64}$/);
		expect(k1).not.toBe(k2);
		expect(k1).not.toBe(memberHash);
	});

	it('generates high-entropy session tokens and hashes them deterministically', () => {
		const t1 = generateSessionToken();
		const t2 = generateSessionToken();
		expect(t1).toMatch(/^[0-9a-f]{64}$/);
		expect(t1).not.toBe(t2);
		expect(hashSessionToken(t1)).toBe(hashSessionToken(t1));
		expect(hashSessionToken(t1)).not.toBe(t1);
	});

	it('hashes and asynchronously verifies admin passwords with scrypt', async () => {
		const hash = hashAdminPassword('SuperGeheim!2026');
		expect(isValidAdminPasswordHash(hash)).toBe(true);
		expect(await verifyAdminPassword('SuperGeheim!2026', hash)).toBe(true);
		expect(await verifyAdminPassword('FalschesPasswort', hash)).toBe(false);
		expect(await verifyAdminPassword('SuperGeheim!2026', 'invalid-format')).toBe(false);
	});

	it('rejects truncated, shell-expanded, or weak scrypt hash strings', () => {
		expect(isValidAdminPasswordHash('scrypt$')).toBe(false);
		expect(isValidAdminPasswordHash('scrypt$$$abc$def')).toBe(false);
		expect(isValidAdminPasswordHash(`scrypt$1024$8$1$${'a'.repeat(32)}$${'b'.repeat(128)}`)).toBe(
			false
		);
		expect(isValidAdminPasswordHash(`scrypt$16384$8$1$short$${'b'.repeat(128)}`)).toBe(false);
		expect(isValidAdminPasswordHash(`scrypt$16384$8$1$${'a'.repeat(32)}$abc`)).toBe(false);
	});
});
