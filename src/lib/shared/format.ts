export const DEFAULT_TIME_ZONE = 'Europe/Berlin';

/**
 * Formats a SQLite UTC timestamp ("YYYY-MM-DD HH:MM:SS") or ISO string for German UI display.
 * Uses an explicit time zone (default: Europe/Berlin) so SSR inside UTC Docker containers
 * matches German client browsers without hydration mismatches.
 */
export function formatGermanDate(
	sqliteUtc: string | null | undefined,
	includeTime = false,
	timeZone: string = DEFAULT_TIME_ZONE
): string {
	if (!sqliteUtc) return '–';
	const iso = sqliteUtc.includes('T') ? sqliteUtc : `${sqliteUtc.replace(' ', 'T')}Z`;
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return sqliteUtc;

	return new Intl.DateTimeFormat('de-DE', {
		timeZone,
		day: '2-digit',
		month: '2-digit',
		year: 'numeric',
		...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {})
	}).format(date);
}
