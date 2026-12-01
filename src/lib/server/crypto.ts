import {
	createHash,
	createHmac,
	randomBytes,
	scrypt,
	scryptSync,
	timingSafeEqual
} from 'node:crypto';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LENGTH = 64;

export interface ParsedScryptHash {
	N: number;
	r: number;
	p: number;
	salt: string;
	expectedHex: string;
	keyLen: number;
}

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
 * Parses and validates the full 6-part scrypt password hash format:
 *   scrypt$<N>$<r>$<p>$<saltHex>$<derivedHex>
 * Shared between startup config validation (fail-fast) and login verification.
 */
export function parseScryptHash(storedHash: string): ParsedScryptHash | null {
	const parts = storedHash.split('$');
	if (parts.length !== 6 || parts[0] !== 'scrypt') {
		return null;
	}

	const [, nRaw, rRaw, pRaw, salt, expectedHex] = parts;
	if (!/^\d+$/.test(nRaw) || !/^\d+$/.test(rRaw) || !/^\d+$/.test(pRaw)) {
		return null;
	}

	const N = Number.parseInt(nRaw, 10);
	const r = Number.parseInt(rRaw, 10);
	const p = Number.parseInt(pRaw, 10);

	// N must be a power of 2 in a safe range (>= 16384 and bounded against DoS params)
	const isPowerOfTwo = N >= 16384 && N <= 1048576 && (N & (N - 1)) === 0;
	if (!isPowerOfTwo || r < 1 || r > 64 || p < 1 || p > 16) {
		return null;
	}

	if (!/^[0-9a-f]{16,128}$/i.test(salt)) {
		return null;
	}

	if (!/^[0-9a-f]{32,256}$/i.test(expectedHex) || expectedHex.length % 2 !== 0) {
		return null;
	}

	return {
		N,
		r,
		p,
		salt,
		expectedHex,
		keyLen: expectedHex.length / 2
	};
}

export function isValidAdminPasswordHash(storedHash: string): boolean {
	return parseScryptHash(storedHash) !== null;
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

function scryptAsync(
	password: string,
	salt: string,
	keylen: number,
	options: { N: number; r: number; p: number }
): Promise<Buffer> {
	return new Promise((resolve, reject) => {
		scrypt(password, salt, keylen, options, (err, derivedKey) => {
			if (err) reject(err);
			else resolve(derivedKey);
		});
	});
}

/**
 * Asynchronously verifies an admin password without blocking the Node.js event loop.
 */
export async function verifyAdminPassword(password: string, storedHash: string): Promise<boolean> {
	const parsed = parseScryptHash(storedHash);
	if (!parsed) {
		return false;
	}

	try {
		const derived = await scryptAsync(password, parsed.salt, parsed.keyLen, {
			N: parsed.N,
			r: parsed.r,
			p: parsed.p
		});
		const expected = Buffer.from(parsed.expectedHex, 'hex');
		if (derived.length !== expected.length) return false;
		return timingSafeEqual(derived, expected);
	} catch {
		return false;
	}
}
