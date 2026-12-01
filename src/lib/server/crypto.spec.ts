import { describe, expect, it } from 'vitest';
import {
	computeMemberHash,
	computeVoterKey,
	generateSessionToken,
	hashAdminPassword,
	hashSessionToken,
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

	it('hashes and verifies admin passwords with scrypt', () => {
		const hash = hashAdminPassword('SuperGeheim!2026');
		expect(hash.startsWith('scrypt$')).toBe(true);
		expect(verifyAdminPassword('SuperGeheim!2026', hash)).toBe(true);
		expect(verifyAdminPassword('FalschesPasswort', hash)).toBe(false);
		expect(verifyAdminPassword('SuperGeheim!2026', 'invalid-format')).toBe(false);
	});
});
