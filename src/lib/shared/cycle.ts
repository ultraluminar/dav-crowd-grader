import { DEFAULT_TIME_ZONE } from './format.js';

export const MAX_CYCLE_LABEL_LENGTH = 80;

/**
 * Normalizes a cycle label by trimming outer whitespace and collapsing inner runs of spaces.
 */
export function normalizeCycleLabel(raw: string): string {
	return raw.trim().replace(/\s+/g, ' ');
}

function getLocalYearAndMonth(date: Date, timeZone: string): { year: number; month: number } {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone,
		year: 'numeric',
		month: '2-digit'
	}).formatToParts(date);

	const year = Number.parseInt(parts.find((p) => p.type === 'year')?.value ?? '', 10);
	const month = Number.parseInt(parts.find((p) => p.type === 'month')?.value ?? '', 10);

	if (!Number.isInteger(year) || !Number.isInteger(month)) {
		return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
	}
	return { year, month };
}

/**
 * Builds the automatic seasonal German label for a climbing wall reset cycle:
 * - Mar–May  -> "Umschrauben Frühjahr YYYY"
 * - Jun–Aug  -> "Umschrauben Sommer YYYY"
 * - Sep–Nov  -> "Umschrauben Herbst YYYY"
 * - Dec      -> "Umschrauben Winter YYYY/(YY+1)" (e.g. 2026/27)
 * - Jan–Feb  -> "Umschrauben Winter (YYYY-1)/YY" (e.g. 2026/27)
 */
export function buildDefaultCycleLabel(
	date: Date = new Date(),
	timeZone: string = DEFAULT_TIME_ZONE
): string {
	const { year, month } = getLocalYearAndMonth(date, timeZone);

	if (month >= 3 && month <= 5) {
		return `Umschrauben Frühjahr ${year}`;
	}
	if (month >= 6 && month <= 8) {
		return `Umschrauben Sommer ${year}`;
	}
	if (month >= 9 && month <= 11) {
		return `Umschrauben Herbst ${year}`;
	}
	if (month === 12) {
		const nextShort = String((year + 1) % 100).padStart(2, '0');
		return `Umschrauben Winter ${year}/${nextShort}`;
	}
	// January & February belong to the winter season that started in December of the previous year
	const currShort = String(year % 100).padStart(2, '0');
	return `Umschrauben Winter ${year - 1}/${currShort}`;
}

/**
 * Checks case-insensitively (after whitespace normalization) whether a cycle label already exists.
 */
export function isCycleLabelTaken(candidate: string, existingLabels: readonly string[]): boolean {
	const normalized = normalizeCycleLabel(candidate).toLocaleLowerCase('de-DE');
	if (!normalized) return false;
	return existingLabels.some(
		(existing) => normalizeCycleLabel(existing).toLocaleLowerCase('de-DE') === normalized
	);
}

/**
 * Suggests a unique variant by appending " (2)", " (3)", ... when the base label is already taken.
 */
export function suggestUniqueCycleLabel(
	baseLabel: string,
	existingLabels: readonly string[]
): string {
	const base = normalizeCycleLabel(baseLabel).slice(0, MAX_CYCLE_LABEL_LENGTH).trimEnd();
	if (!base || !isCycleLabelTaken(base, existingLabels)) {
		return base;
	}

	let suffix = 2;
	while (suffix < 1000) {
		const suffixText = ` (${suffix})`;
		const maxBaseLen = Math.max(1, MAX_CYCLE_LABEL_LENGTH - suffixText.length);
		const candidate = `${base.slice(0, maxBaseLen).trimEnd()}${suffixText}`;
		if (!isCycleLabelTaken(candidate, existingLabels)) {
			return candidate;
		}
		suffix++;
	}

	const fallbackSuffix = ` (${Date.now()})`;
	const maxBaseLen = Math.max(1, MAX_CYCLE_LABEL_LENGTH - fallbackSuffix.length);
	return `${base.slice(0, maxBaseLen).trimEnd()}${fallbackSuffix}`;
}
