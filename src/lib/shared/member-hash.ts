export type MemberIdMode = 'last_segment' | 'last_digits';

export interface MemberNormalizationConfig {
	mode: MemberIdMode;
	digits: number;
}

export const DEFAULT_NORMALIZATION_CONFIG: MemberNormalizationConfig = {
	mode: 'last_segment',
	digits: 6
};

const PRE_HASH_DOMAIN = 'dav-cg:v1';

/**
 * Normalizes a DAV membership number consistently across CSV import and member login.
 * Examples (mode='last_segment', digits=6):
 *   "123-00-004512" -> "4512"
 *   "123/00/004512" -> "4512"
 *   "004512"        -> "4512"
 *   "4512"          -> "4512"
 *   "12300004512"   -> "4512"
 */
export function normalizeMemberNumber(
	raw: string,
	config: MemberNormalizationConfig = DEFAULT_NORMALIZATION_CONFIG
): string | null {
	const trimmed = raw.trim();
	if (!trimmed) return null;

	const maxDigits = Math.max(1, Math.floor(config.digits));
	let digitsOnly: string;

	if (config.mode === 'last_segment' && /[-/.\s]/.test(trimmed)) {
		const segments = trimmed.split(/[-/.\s]+/).filter((part) => part.length > 0);
		const lastSegment = segments.at(-1) ?? '';
		digitsOnly = lastSegment.replace(/\D+/g, '');
		if (digitsOnly.length > maxDigits) {
			digitsOnly = digitsOnly.slice(-maxDigits);
		}
	} else {
		digitsOnly = trimmed.replace(/\D+/g, '');
		if (digitsOnly.length > maxDigits) {
			digitsOnly = digitsOnly.slice(-maxDigits);
		}
	}

	if (!digitsOnly) return null;

	// Strip leading zeros while keeping a single "0" if all digits are zero
	return digitsOnly.replace(/^0+(?=\d)/, '');
}

/**
 * Normalizes a German/European last name so variant spellings match identically:
 *   "Müller" / "Mueller" / "MÜLLER" -> "mueller"
 *   "Weiß" / "Weiss"                -> "weiss"
 *   "Meier-Schmidt" / "Meier Schmidt" -> "meierschmidt"
 *   "von der Heide"                 -> "vonderheide"
 */
export function normalizeLastName(raw: string): string | null {
	const trimmed = raw.normalize('NFC').trim();
	if (!trimmed) return null;

	const expanded = trimmed
		.toLocaleLowerCase('de-DE')
		.replace(/ä/g, 'ae')
		.replace(/ö/g, 'oe')
		.replace(/ü/g, 'ue')
		.replace(/ß/g, 'ss')
		.replace(/æ/g, 'ae')
		.replace(/œ/g, 'oe')
		.replace(/ø/g, 'o')
		.replace(/ł/g, 'l')
		.replace(/đ/g, 'd');

	const stripped = expanded
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/[^a-z]/g, '');

	return stripped.length > 0 ? stripped : null;
}

export function isWebCryptoAvailable(): boolean {
	return typeof globalThis.crypto?.subtle?.digest === 'function';
}

function bytesToHex(bytes: Uint8Array): string {
	let hex = '';
	for (let i = 0; i < bytes.length; i++) {
		hex += bytes[i].toString(16).padStart(2, '0');
	}
	return hex;
}

/**
 * Computes the client/shared SHA-256 pre-hash of normalized member credentials.
 * Uses the standard Web Crypto API (works identically in modern browsers and Node.js 22+).
 */
export async function computePreHash(
	normalizedNumber: string,
	normalizedLastName: string
): Promise<string> {
	if (!isWebCryptoAvailable()) {
		throw new Error('Web Crypto API ist nicht verfügbar (HTTPS erforderlich).');
	}

	const canonicalInput = `${PRE_HASH_DOMAIN}:${normalizedNumber}:${normalizedLastName}`;
	const data = new TextEncoder().encode(canonicalInput);
	const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
	return bytesToHex(new Uint8Array(digest));
}

export type PreHashResult =
	| {
			ok: true;
			preHash: string;
			normalizedNumber: string;
			normalizedLastName: string;
	  }
	| {
			ok: false;
			error: 'invalid_number' | 'invalid_lastname' | 'crypto_unavailable';
	  };

export async function buildPreHashFromRaw(
	rawNumber: string,
	rawLastName: string,
	config: MemberNormalizationConfig = DEFAULT_NORMALIZATION_CONFIG
): Promise<PreHashResult> {
	if (!isWebCryptoAvailable()) {
		return { ok: false, error: 'crypto_unavailable' };
	}

	const normalizedNumber = normalizeMemberNumber(rawNumber, config);
	if (!normalizedNumber) {
		return { ok: false, error: 'invalid_number' };
	}

	const normalizedLastName = normalizeLastName(rawLastName);
	if (!normalizedLastName) {
		return { ok: false, error: 'invalid_lastname' };
	}

	const preHash = await computePreHash(normalizedNumber, normalizedLastName);
	return {
		ok: true,
		preHash,
		normalizedNumber,
		normalizedLastName
	};
}

export function isValidPreHash(value: unknown): value is string {
	return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}
