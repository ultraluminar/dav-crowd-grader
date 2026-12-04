import * as privateEnv from '$app/env/private';
import * as publicEnv from '$app/env/public';
import { buildUiaaScale, DEFAULT_UIAA_MAX, DEFAULT_UIAA_MIN } from '#lib/shared/uiaa.js';
import type { MemberIdMode } from '#lib/shared/member-hash.js';
import { hashAdminPassword, isValidAdminPasswordHash } from './crypto.js';

export interface AppConfig {
	nodeEnv: string;
	isProduction: boolean;
	publicBaseUrl: string;
	publicOrigin: string;
	isHttps: boolean;
	sectionName: string;
	sectionNumber: string;
	memberPepper: string;
	votePepper: string;
	adminPasswordHash: string;
	databasePath: string;
	maxTagId: number;
	uiaaMinGrade: string;
	uiaaMaxGrade: string;
	grades: readonly string[];
	minConfidenceVotes: number;
	memberIdMode: MemberIdMode;
	memberIdDigits: number;
	sessionTtlDays: number;
	adminSessionTtlMinutes: number;
	trustProxy: boolean;
	xffDepth: number;
	imprintUrl: string | null;
	privacyUrl: string | null;
}

const DEV_MEMBER_PEPPER = 'dev-only-member-pepper-not-for-production-0000000000000000000000';
const DEV_VOTE_PEPPER = 'dev-only-vote-pepper-not-for-production-111111111111111111111111';
let devAdminHashCache: string | null = null;
let devNoticeLogged = false;

function parsePositiveInt(
	raw: string | undefined,
	fallback: number,
	name: string,
	min = 1,
	max = 100_000
): number {
	if (!raw || raw.trim() === '') return fallback;
	const trimmed = raw.trim();
	if (!/^\d+$/.test(trimmed)) {
		throw new Error(`Ungültiger Wert für ${name}: "${raw}" (erwartet Ganzzahl ${min}..${max})`);
	}
	const parsed = Number.parseInt(trimmed, 10);
	if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
		throw new Error(`Ungültiger Wert für ${name}: "${raw}" (erwartet Ganzzahl ${min}..${max})`);
	}
	return parsed;
}

function parseOptionalLink(raw: string | undefined, name: string): string | null {
	if (!raw || raw.trim() === '') return null;
	const trimmed = raw.trim();
	// Allow single-slash relative paths, but reject protocol-relative URLs like "//evil.example"
	if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
		return trimmed;
	}
	try {
		const url = new URL(trimmed);
		if (url.protocol === 'https:' || url.protocol === 'http:') {
			return url.toString();
		}
	} catch {
		// fall through
	}
	throw new Error(
		`Ungültige URL für ${name}: "${raw}" (erlaubt: https://, http:// oder relativer Pfad)`
	);
}

function parseSectionNumber(raw: string | undefined): string {
	if (!raw || raw.trim() === '') return '123';
	const trimmed = raw.trim();
	if (!/^\d{3}$/.test(trimmed)) {
		throw new Error(
			`Ungültiger Wert für SECTION_NUMBER: "${raw}" (erwartet genau 3 Ziffern, z. B. 123)`
		);
	}
	return trimmed;
}

function isPlaceholderSecret(value: string | undefined): boolean {
	if (!value) return true;
	const trimmed = value.trim();
	return trimmed.length < 32 || trimmed.startsWith('replace-with-');
}

export function loadConfig(source: Record<string, string | undefined>): AppConfig {
	const nodeEnv = source.NODE_ENV ?? 'development';
	const isProduction = nodeEnv === 'production';

	const publicBaseUrlRaw = (source.PUBLIC_BASE_URL ?? 'http://localhost:5173')
		.trim()
		.replace(/\/+$/, '');
	let parsedUrl: URL;
	try {
		parsedUrl = new URL(publicBaseUrlRaw);
	} catch {
		throw new Error(`Ungültige PUBLIC_BASE_URL: "${publicBaseUrlRaw}"`);
	}

	let memberPepper = source.MEMBER_PEPPER?.trim() ?? '';
	let votePepper = source.VOTE_PEPPER?.trim() ?? '';
	let adminPasswordHash = source.ADMIN_PASSWORD_HASH?.trim() ?? '';

	if (isProduction) {
		if (isPlaceholderSecret(memberPepper)) {
			throw new Error(
				'MEMBER_PEPPER muss im Produktivbetrieb gesetzt und mindestens 32 Zeichen lang sein.'
			);
		}
		if (isPlaceholderSecret(votePepper)) {
			throw new Error(
				'VOTE_PEPPER muss im Produktivbetrieb gesetzt und mindestens 32 Zeichen lang sein.'
			);
		}
		if (memberPepper === votePepper) {
			throw new Error(
				'MEMBER_PEPPER und VOTE_PEPPER müssen sich im Produktivbetrieb unterscheiden.'
			);
		}
		if (!isValidAdminPasswordHash(adminPasswordHash)) {
			throw new Error(
				'ADMIN_PASSWORD_HASH muss im Produktivbetrieb ein vollständiger scrypt-Hash (scrypt$N$r$p$salt$hex) sein (npm run hash-password).'
			);
		}
	} else {
		if (isPlaceholderSecret(memberPepper)) {
			memberPepper = DEV_MEMBER_PEPPER;
		}
		if (isPlaceholderSecret(votePepper)) {
			votePepper = DEV_VOTE_PEPPER;
		}
		if (adminPasswordHash) {
			if (!isValidAdminPasswordHash(adminPasswordHash)) {
				throw new Error(
					'ADMIN_PASSWORD_HASH hat kein gültiges scrypt-Format (scrypt$N$r$p$salt$hex). Hinweis: $-Zeichen in der Shell escapen oder in einfache Anführungszeichen setzen.'
				);
			}
		} else {
			if (!devAdminHashCache) {
				devAdminHashCache = hashAdminPassword('dav-dev-admin');
			}
			adminPasswordHash = devAdminHashCache;
			if (!devNoticeLogged && nodeEnv !== 'test') {
				devNoticeLogged = true;
				console.warn(
					'[dav-crowd-grader] Entwicklungsmodus aktiv: Standard-Admin-Passwort ist "dav-dev-admin". Bitte für Produktivbetrieb .env konfigurieren!'
				);
			}
		}
	}

	const uiaaMinGrade = (source.UIAA_MIN_GRADE ?? DEFAULT_UIAA_MIN).trim();
	const uiaaMaxGrade = (source.UIAA_MAX_GRADE ?? DEFAULT_UIAA_MAX).trim();
	const grades = buildUiaaScale(uiaaMinGrade, uiaaMaxGrade);

	const memberIdModeRaw = (source.MEMBER_ID_MODE ?? 'last_segment').trim();
	if (memberIdModeRaw !== 'last_segment' && memberIdModeRaw !== 'last_digits') {
		throw new Error(
			`Ungültiger MEMBER_ID_MODE: "${memberIdModeRaw}" (erlaubt: "last_segment" oder "last_digits")`
		);
	}

	return {
		nodeEnv,
		isProduction,
		publicBaseUrl: publicBaseUrlRaw,
		publicOrigin: parsedUrl.origin,
		isHttps: parsedUrl.protocol === 'https:',
		sectionName: (source.SECTION_NAME ?? 'DAV Sektion').trim() || 'DAV Sektion',
		sectionNumber: parseSectionNumber(source.SECTION_NUMBER),
		memberPepper,
		votePepper,
		adminPasswordHash,
		databasePath: (source.DATABASE_PATH ?? './data/crowd-grader.sqlite').trim(),
		maxTagId: parsePositiveInt(source.MAX_TAG_ID, 150, 'MAX_TAG_ID', 1, 10_000),
		uiaaMinGrade,
		uiaaMaxGrade,
		grades,
		minConfidenceVotes: parsePositiveInt(
			source.MIN_CONFIDENCE_VOTES,
			3,
			'MIN_CONFIDENCE_VOTES',
			1,
			50
		),
		memberIdMode: memberIdModeRaw,
		memberIdDigits: parsePositiveInt(source.MEMBER_ID_DIGITS, 6, 'MEMBER_ID_DIGITS', 1, 16),
		sessionTtlDays: parsePositiveInt(source.SESSION_TTL_DAYS, 180, 'SESSION_TTL_DAYS', 1, 730),
		adminSessionTtlMinutes: parsePositiveInt(
			source.ADMIN_SESSION_TTL_MINUTES,
			120,
			'ADMIN_SESSION_TTL_MINUTES',
			5,
			1440
		),
		trustProxy: (source.TRUST_PROXY ?? 'false').trim().toLowerCase() === 'true',
		xffDepth: parsePositiveInt(source.XFF_DEPTH, 1, 'XFF_DEPTH', 1, 10),
		imprintUrl: parseOptionalLink(source.IMPRINT_URL, 'IMPRINT_URL'),
		privacyUrl: parseOptionalLink(source.PRIVACY_URL, 'PRIVACY_URL')
	};
}

let cachedConfig: AppConfig | null = null;

export function getConfig(): AppConfig {
	if (!cachedConfig) {
		const merged: Record<string, string | undefined> = {
			...process.env,
			...(publicEnv as Record<string, string | undefined>),
			...(privateEnv as Record<string, string | undefined>)
		};
		cachedConfig = loadConfig(merged);
	}
	return cachedConfig;
}

export function resetConfigCacheForTests(): void {
	cachedConfig = null;
}
