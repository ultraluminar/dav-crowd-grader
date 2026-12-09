import { version } from '../../../package.json';

/**
 * Formats a semver string from package.json into a clean display label (e.g. "1.2.0" -> "v1.2.0").
 * Strips any accidental leading "v" so "v1.2.0" never turns into "vv1.2.0".
 */
export function formatAppVersion(raw: string | null | undefined): string {
	const cleaned = (raw ?? '').trim().replace(/^v+/i, '');
	return cleaned.length > 0 ? `v${cleaned}` : 'v0.0.0';
}

export function getAppVersion(): string {
	return formatAppVersion(version);
}
