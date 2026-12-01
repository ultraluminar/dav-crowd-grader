import { describe, expect, it } from 'vitest';
import {
	buildDefaultCycleLabel,
	isCycleLabelTaken,
	MAX_CYCLE_LABEL_LENGTH,
	normalizeCycleLabel,
	suggestUniqueCycleLabel
} from './cycle.js';

describe('seasonal cycle naming & uniqueness helpers', () => {
	it('maps all meteorological seasons cleanly in Europe/Berlin timezone', () => {
		expect(buildDefaultCycleLabel(new Date('2026-03-15T12:00:00Z'))).toBe(
			'Umschrauben Frühjahr 2026'
		);
		expect(buildDefaultCycleLabel(new Date('2026-05-31T21:30:00Z'))).toBe(
			'Umschrauben Frühjahr 2026'
		);
		// 22:30 UTC on May 31 is 00:30 CEST on June 1 in Berlin -> Sommer!
		expect(buildDefaultCycleLabel(new Date('2026-05-31T22:30:00Z'))).toBe(
			'Umschrauben Sommer 2026'
		);
		expect(buildDefaultCycleLabel(new Date('2026-08-20T10:00:00Z'))).toBe(
			'Umschrauben Sommer 2026'
		);
		expect(buildDefaultCycleLabel(new Date('2026-10-12T10:00:00Z'))).toBe(
			'Umschrauben Herbst 2026'
		);
		expect(buildDefaultCycleLabel(new Date('2026-12-01T10:00:00Z'))).toBe(
			'Umschrauben Winter 2026/27'
		);
		expect(buildDefaultCycleLabel(new Date('2027-01-15T10:00:00Z'))).toBe(
			'Umschrauben Winter 2026/27'
		);
		expect(buildDefaultCycleLabel(new Date('2027-02-28T10:00:00Z'))).toBe(
			'Umschrauben Winter 2026/27'
		);
	});

	it('detects collisions case-insensitively and after whitespace normalization', () => {
		const existing = ['Umschrauben Herbst 2026', 'Umschrauben Winter 2026/27'];
		expect(normalizeCycleLabel('  Umschrauben   Herbst  2026 ')).toBe('Umschrauben Herbst 2026');
		expect(isCycleLabelTaken('umschrauben herbst 2026', existing)).toBe(true);
		expect(isCycleLabelTaken('  Umschrauben   WINTER 2026/27 ', existing)).toBe(true);
		expect(isCycleLabelTaken('Umschrauben Frühjahr 2027', existing)).toBe(false);
	});

	it('suggests incremental unique labels within MAX_CYCLE_LABEL_LENGTH when collisions occur', () => {
		const existing = ['Umschrauben Winter 2026/27', 'Umschrauben Winter 2026/27 (2)'];
		expect(suggestUniqueCycleLabel('Umschrauben Winter 2026/27', existing)).toBe(
			'Umschrauben Winter 2026/27 (3)'
		);
		expect(suggestUniqueCycleLabel('Umschrauben Frühjahr 2027', existing)).toBe(
			'Umschrauben Frühjahr 2027'
		);

		const maxLenLabel = 'A'.repeat(MAX_CYCLE_LABEL_LENGTH);
		const suggestion = suggestUniqueCycleLabel(maxLenLabel, [maxLenLabel]);
		expect(suggestion.length).toBeLessThanOrEqual(MAX_CYCLE_LABEL_LENGTH);
		expect(suggestion.endsWith(' (2)')).toBe(true);
		expect(isCycleLabelTaken(suggestion, [maxLenLabel])).toBe(false);
	});
});
