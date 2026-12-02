import { describe, expect, it } from 'vitest';
import {
	buildUiaaScale,
	computeGradeStats,
	computeWallGradeDistribution,
	formatGradeStatistic,
	isValidGradeIndex
} from './uiaa.js';

describe('UIAA scale & statistics', () => {
	it('builds the default 23-step UIAA scale from 3 to 10+', () => {
		const grades = buildUiaaScale();
		expect(grades).toHaveLength(23);
		expect(grades[0]).toBe('3');
		expect(grades[1]).toBe('3+');
		expect(grades[2]).toBe('4-');
		expect(grades[9]).toBe('6');
		expect(grades[10]).toBe('6+');
		expect(grades[22]).toBe('10+');
	});

	it('supports custom scale bounds and rejects invalid bounds', () => {
		expect(buildUiaaScale('4', '5+')).toEqual(['4', '4+', '5-', '5', '5+']);
		expect(() => buildUiaaScale('invalid', '10+')).toThrow();
		expect(() => buildUiaaScale('8', '6')).toThrow();
	});

	it('validates grade indices cleanly', () => {
		const grades = buildUiaaScale('3', '5');
		expect(isValidGradeIndex(0, grades)).toBe(true);
		expect(isValidGradeIndex(grades.length - 1, grades)).toBe(true);
		expect(isValidGradeIndex(-1, grades)).toBe(false);
		expect(isValidGradeIndex(grades.length, grades)).toBe(false);
		expect(isValidGradeIndex(1.5, grades)).toBe(false);
	});

	it('returns empty stats for 0 votes', () => {
		const grades = buildUiaaScale();
		const stats = computeGradeStats([], grades, 3);
		expect(stats.count).toBe(0);
		expect(stats.isPreliminary).toBe(false);
		expect(stats.medianLabel).toBeNull();
		expect(stats.medianTendency).toBeNull();
		expect(stats.meanLabel).toBeNull();
		expect(stats.meanTendency).toBeNull();
		expect(stats.distribution).toEqual([]);
	});

	it('displays exact midpoint 6+/7- for BOTH median and mean with no tendency when votes sit halfway', () => {
		const grades = buildUiaaScale();
		// index 10 = 6+, index 11 = 7- -> midpoint = 10.5
		const stats = computeGradeStats([10, 11], grades, 3);
		expect(stats.count).toBe(2);
		expect(stats.isPreliminary).toBe(true);
		expect(stats.medianLabel).toBe('6+/7-');
		expect(stats.medianTendency).toBeNull();
		expect(stats.medianNumeric).toBe(10.5);
		expect(stats.meanLabel).toBe('6+/7-');
		expect(stats.meanTendency).toBeNull();
		expect(stats.meanNumeric).toBe(10.5);
	});

	it('computes exact median for odd and even counts including midpoint splits', () => {
		const grades = buildUiaaScale();

		// Odd: [9 (6), 10 (6+), 14 (8-)] -> median = 6+, mean = 11.0 (exact 7-, no tendency!)
		const oddStats = computeGradeStats([14, 9, 10], grades, 3);
		expect(oddStats.isPreliminary).toBe(false);
		expect(oddStats.medianLabel).toBe('6+');
		expect(oddStats.medianTendency).toBeNull();
		expect(oddStats.meanLabel).toBe('7-');
		expect(oddStats.meanTendency).toBeNull();

		// Even landing on integer: [9 (6), 11 (7-)] -> midpoint 10 = 6+, no tendency
		const evenExact = computeGradeStats([9, 11], grades, 2);
		expect(evenExact.medianLabel).toBe('6+');
		expect(evenExact.meanLabel).toBe('6+');
		expect(evenExact.meanTendency).toBeNull();

		// Even landing on identical values: [10 (6+), 10 (6+)] -> 6+
		const evenSame = computeGradeStats([10, 10], grades, 2);
		expect(evenSame.medianLabel).toBe('6+');
		expect(evenSame.meanTendency).toBeNull();

		// Even landing between adjacent grades: [9 (6), 10 (6+)] -> "6/6+"
		const evenSplit = computeGradeStats([9, 10], grades, 2);
		expect(evenSplit.medianLabel).toBe('6/6+');
		expect(evenSplit.meanLabel).toBe('6/6+');
		expect(evenSplit.meanTendency).toBeNull();
	});

	it('calculates tendency only when off-center and omits it on exact values or exact midpoints', () => {
		const grades = buildUiaaScale();
		// [10, 10, 11] -> mean = 10.333 -> 6+, Tendenz 7-
		const leanUp = computeGradeStats([10, 10, 11], grades, 3);
		expect(leanUp.meanLabel).toBe('6+');
		expect(leanUp.meanTendency).toBe('Tendenz 7-');

		// [10, 11, 11] -> mean = 10.667 -> 7-, Tendenz 6+
		const leanDown = computeGradeStats([10, 11, 11], grades, 3);
		expect(leanDown.meanLabel).toBe('7-');
		expect(leanDown.meanTendency).toBe('Tendenz 6+');

		// Exact integer & exact midpoint via helper
		expect(formatGradeStatistic(10, grades)).toEqual({ label: '6+', tendency: null });
		expect(formatGradeStatistic(10.5, grades)).toEqual({ label: '6+/7-', tendency: null });
		expect(formatGradeStatistic(10.1, grades)).toEqual({ label: '6+', tendency: null });
		expect(formatGradeStatistic(10.3, grades)).toEqual({ label: '6+', tendency: 'Tendenz 7-' });
	});

	it('builds distribution histogram with +-1 neighbor padding and relative bar widths', () => {
		const grades = buildUiaaScale();
		const stats = computeGradeStats([9, 10, 10, 10, 11], grades, 3);
		// Voted indices: 9..11 -> padded 8..12 (6-..7)
		expect(stats.distribution.map((b) => b.label)).toEqual(['6-', '6', '6+', '7-', '7']);
		expect(stats.distribution.find((b) => b.label === '6+')?.barWidthPercent).toBe(100);
		expect(stats.distribution.find((b) => b.label === '6')?.barWidthPercent).toBe(33);
		expect(stats.distribution.find((b) => b.label === '6-')?.barWidthPercent).toBe(0);
	});

	it('computes wall grade distribution by route median (incl. split midpoints) and by raw votes', () => {
		const grades = buildUiaaScale();
		// Route A: [9, 10, 10] -> median 6+ (10)
		// Route B: [10, 11]    -> median 6+/7- (10.5)
		// Route C: [11, 11, 12] -> median 7- (11)
		// Route D: [11]         -> median 7- (11)
		const wall = computeWallGradeDistribution([[9, 10, 10], [10, 11], [11, 11, 12], [11]], grades);

		expect(wall.ratedTagCount).toBe(4);
		expect(wall.totalVotes).toBe(9);

		expect(wall.byRouteMedian.map((b) => [b.label, b.count])).toEqual([
			['6+', 1],
			['6+/7-', 1],
			['7-', 2]
		]);
		expect(wall.byRouteMedian.find((b) => b.label === '6+/7-')?.isSplitMidpoint).toBe(true);
		expect(wall.byRouteMedian.find((b) => b.label === '7-')?.barWidthPercent).toBe(100);

		expect(wall.byRawVotes.map((b) => [b.label, b.count])).toEqual([
			['6', 1],
			['6+', 3],
			['7-', 4],
			['7', 1]
		]);

		const empty = computeWallGradeDistribution([], grades);
		expect(empty.ratedTagCount).toBe(0);
		expect(empty.byRouteMedian).toEqual([]);
		expect(empty.byRawVotes).toEqual([]);
	});
});
