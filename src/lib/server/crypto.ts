import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LENGTH = 64;

/**
 * Computes the server-peppered member hash stored in allowed_members.
 * Prevents offline brute-force against a leaked database without MEMBER_PEPPER.
 */
export function computeMemberHash(preHash: string, memberPepper: string): string {
	return createHmac('sha256', memberPepper).update(preHash, 'utf8').digest('hex');
}

/**
 * Computes a cycle-scoped voter key stored in votes so votes cannot be correlated across cycles.
 */
export function computeVoterKey(memberHash: string, cycleId: number, votePepper: string): string {
	return createHmac('sha256', votePepper).update(`${memberHash}:${cycleId}`, 'utf8').digest('hex');
}

export function generateSessionToken(): string {
	return randomBytes(32).toString('hex');
}

export function hashSessionToken(token: string): string {
	return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function timingSafeEqualHex(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	const bufA = Buffer.from(a, 'utf8');
	const bufB = Buffer.from(b, 'utf8');
	if (bufA.length !== bufB.length) return false;
	return timingSafeEqual(bufA, bufB);
}

/**
 * Hashes an admin password with Node's built-in memory-hard scrypt KDF.
 * Format: scrypt$<N>$<r>$<p>$<saltHex>$<derivedHex>
 */
export function hashAdminPassword(password: string): string {
	const salt = randomBytes(16).toString('hex');
	const derived = scryptSync(password, salt, SCRYPT_KEY_LENGTH, {
		N: SCRYPT_N,
		r: SCRYPT_R,
		p: SCRYPT_P
	}).toString('hex');
	return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived}`;
}

export function verifyAdminPassword(password: string, storedHash: string): boolean {
	const parts = storedHash.split('$');
	if (parts.length !== 6 || parts[0] !== 'scrypt') {
		return false;
	}

	const N = Number.parseInt(parts[1], 10);
	const r = Number.parseInt(parts[2], 10);
	const p = Number.parseInt(parts[3], 10);
	const salt = parts[4];
	const expectedHex = parts[5];

	if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) {
		return false;
	}
	if (!salt || !/^[0-9a-f]+$/i.test(expectedHex) || expectedHex.length % 2 !== 0) {
		return false;
	}

	const keyLen = expectedHex.length / 2;
	try {
		const derived = scryptSync(password, salt, keyLen, { N, r, p });
		const expected = Buffer.from(expectedHex, 'hex');
		if (derived.length !== expected.length) return false;
		return timingSafeEqual(derived, expected);
	} catch {
		return false;
	}
}
