/**
 * Formats a SQLite UTC timestamp ("YYYY-MM-DD HH:MM:SS") or ISO string for German UI display.
 */
export function formatGermanDate(
	sqliteUtc: string | null | undefined,
	includeTime = false
): string {
	if (!sqliteUtc) return '–';
	const iso = sqliteUtc.includes('T') ? sqliteUtc : `${sqliteUtc.replace(' ', 'T')}Z`;
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return sqliteUtc;

	return new Intl.DateTimeFormat('de-DE', {
		day: '2-digit',
		month: '2-digit',
		year: 'numeric',
		...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {})
	}).format(date);
}
