import { describe, expect, it } from 'vitest';
import { formatGermanDate } from './format.js';

describe('formatGermanDate (Europe/Berlin SSR consistency)', () => {
	it('converts UTC timestamps deterministically to Europe/Berlin across winter (CET) and summer (CEST)', () => {
		// Winter (UTC+1): 23:30 UTC on Dec 1 is 00:30 on Dec 2 in Berlin!
		expect(formatGermanDate('2026-12-01 23:30:00', false)).toBe('02.12.2026');
		expect(formatGermanDate('2026-12-01 23:30:00', true)).toBe('02.12.2026, 00:30');

		// Summer (UTC+2): 10:15 UTC on Jul 15 is 12:15 in Berlin
		expect(formatGermanDate('2026-07-15 10:15:00', true)).toBe('15.07.2026, 12:15');
	});

	it('handles empty or invalid values gracefully', () => {
		expect(formatGermanDate(null)).toBe('–');
		expect(formatGermanDate(undefined)).toBe('–');
		expect(formatGermanDate('not-a-date')).toBe('not-a-date');
	});
});
