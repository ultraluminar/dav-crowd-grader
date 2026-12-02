/**
 * Master UIAA climbing scale using classic third-grade steps (minus / base / plus).
 * Lower grades 1 and 2 have no minus/plus subdivisions in standard UIAA notation.
 */
export const MASTER_UIAA_GRADES = [
	'1',
	'2',
	'3-',
	'3',
	'3+',
	'4-',
	'4',
	'4+',
	'5-',
	'5',
	'5+',
	'6-',
	'6',
	'6+',
	'7-',
	'7',
	'7+',
	'8-',
	'8',
	'8+',
	'9-',
	'9',
	'9+',
	'10-',
	'10',
	'10+',
	'11-',
	'11',
	'11+',
	'12-',
	'12'
] as const;

export const DEFAULT_UIAA_MIN = '3';
export const DEFAULT_UIAA_MAX = '10+';

const FLOAT_EPSILON = 1e-9;
const TENDENCY_THRESHOLD = 0.2;

export interface GradeDistributionBucket {
	index: number;
	label: string;
	count: number;
	percentage: number;
	barWidthPercent: number;
}

export interface GradeStats {
	count: number;
	isPreliminary: boolean;
	minConfidenceVotes: number;
	medianLabel: string | null;
	medianTendency: string | null;
	medianNumeric: number | null;
	meanLabel: string | null;
	meanTendency: string | null;
	meanNumeric: number | null;
	distribution: GradeDistributionBucket[];
}

export function buildUiaaScale(
	minGrade: string = DEFAULT_UIAA_MIN,
	maxGrade: string = DEFAULT_UIAA_MAX
): readonly string[] {
	const minIndex = MASTER_UIAA_GRADES.indexOf(minGrade as (typeof MASTER_UIAA_GRADES)[number]);
	const maxIndex = MASTER_UIAA_GRADES.indexOf(maxGrade as (typeof MASTER_UIAA_GRADES)[number]);

	if (minIndex === -1) {
		throw new Error(`Ungültiger UIAA_MIN_GRADE: "${minGrade}"`);
	}
	if (maxIndex === -1) {
		throw new Error(`Ungültiger UIAA_MAX_GRADE: "${maxGrade}"`);
	}
	if (minIndex > maxIndex) {
		throw new Error(
			`UIAA_MIN_GRADE ("${minGrade}") darf nicht größer als UIAA_MAX_GRADE ("${maxGrade}") sein`
		);
	}

	return MASTER_UIAA_GRADES.slice(minIndex, maxIndex + 1);
}

export function isValidGradeIndex(gradeIndex: number, grades: readonly string[]): boolean {
	return Number.isInteger(gradeIndex) && gradeIndex >= 0 && gradeIndex < grades.length;
}

/**
 * Formats a continuous grade index uniformly for both Median and Mean:
 * - Exact integer -> single UIAA grade, no tendency
 * - Exact midpoint (k + 0.5) -> split grade "6+/7-", no tendency
 * - Otherwise -> nearest UIAA grade + directional tendency when >= 0.2 steps off center
 */
export function formatGradeStatistic(
	numeric: number,
	grades: readonly string[]
): { label: string; tendency: string | null } {
	const clamped = Math.min(grades.length - 1, Math.max(0, numeric));
	const nearestInt = Math.round(clamped);

	if (Math.abs(clamped - nearestInt) < FLOAT_EPSILON) {
		return { label: grades[nearestInt], tendency: null };
	}

	const lower = Math.floor(clamped);
	const frac = clamped - lower;
	if (Math.abs(frac - 0.5) < FLOAT_EPSILON && lower + 1 < grades.length) {
		return {
			label: `${grades[lower]}/${grades[lower + 1]}`,
			tendency: null
		};
	}

	const label = grades[nearestInt];
	const diff = clamped - nearestInt;
	let tendency: string | null = null;
	if (diff >= TENDENCY_THRESHOLD && nearestInt + 1 < grades.length) {
		tendency = `Tendenz ${grades[nearestInt + 1]}`;
	} else if (diff <= -TENDENCY_THRESHOLD && nearestInt - 1 >= 0) {
		tendency = `Tendenz ${grades[nearestInt - 1]}`;
	}

	return { label, tendency };
}

export function computeGradeStats(
	gradeIndices: readonly number[],
	grades: readonly string[],
	minConfidenceVotes: number = 3
): GradeStats {
	const valid = gradeIndices.filter((idx) => isValidGradeIndex(idx, grades)).sort((a, b) => a - b);

	const count = valid.length;
	if (count === 0) {
		return {
			count: 0,
			isPreliminary: false,
			minConfidenceVotes,
			medianLabel: null,
			medianTendency: null,
			medianNumeric: null,
			meanLabel: null,
			meanTendency: null,
			meanNumeric: null,
			distribution: []
		};
	}

	// Median calculation
	const mid = Math.floor(count / 2);
	const medianNumeric = count % 2 === 1 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;
	const medianFormatted = formatGradeStatistic(medianNumeric, grades);

	// Arithmetic mean calculation
	const sum = valid.reduce((acc, idx) => acc + idx, 0);
	const meanNumeric = sum / count;
	const meanFormatted = formatGradeStatistic(meanNumeric, grades);

	// Histogram distribution (min voted - 1 .. max voted + 1 for clear visual context)
	const counts = new Map<number, number>();
	for (const idx of valid) {
		counts.set(idx, (counts.get(idx) ?? 0) + 1);
	}

	const minVoted = valid[0];
	const maxVoted = valid[count - 1];
	const rangeStart = Math.max(0, minVoted - 1);
	const rangeEnd = Math.min(grades.length - 1, maxVoted + 1);

	let maxBucketCount = 1;
	for (const c of counts.values()) {
		if (c > maxBucketCount) maxBucketCount = c;
	}

	const distribution: GradeDistributionBucket[] = [];
	for (let idx = rangeStart; idx <= rangeEnd; idx++) {
		const bucketCount = counts.get(idx) ?? 0;
		distribution.push({
			index: idx,
			label: grades[idx],
			count: bucketCount,
			percentage: Math.round((bucketCount / count) * 100),
			barWidthPercent: bucketCount === 0 ? 0 : Math.round((bucketCount / maxBucketCount) * 100)
		});
	}

	return {
		count,
		isPreliminary: count < minConfidenceVotes,
		minConfidenceVotes,
		medianLabel: medianFormatted.label,
		medianTendency: medianFormatted.tendency,
		medianNumeric,
		meanLabel: meanFormatted.label,
		meanTendency: meanFormatted.tendency,
		meanNumeric,
		distribution
	};
}

export interface WallDistributionBucket {
	/** Continuous numeric position on the UIAA scale (integer or k + 0.5 for split medians) */
	sortKey: number;
	label: string;
	count: number;
	percentage: number;
	barWidthPercent: number;
	isSplitMidpoint: boolean;
}

export interface WallGradeDistribution {
	totalVotes: number;
	ratedTagCount: number;
	byRouteMedian: WallDistributionBucket[];
	byRawVotes: WallDistributionBucket[];
}

function finalizeWallBuckets(
	entries: Array<{ sortKey: number; label: string; count: number; isSplitMidpoint: boolean }>,
	total: number
): WallDistributionBucket[] {
	if (total === 0 || entries.length === 0) return [];
	let maxCount = 1;
	for (const entry of entries) {
		if (entry.count > maxCount) maxCount = entry.count;
	}

	return entries.map((entry) => ({
		...entry,
		percentage: Math.round((entry.count / total) * 100),
		barWidthPercent: entry.count === 0 ? 0 : Math.round((entry.count / maxCount) * 100)
	}));
}

/**
 * Computes both wall-level grade distributions for a climbing cycle:
 * 1. `byRouteMedian`: counts rated routes by their median grade (inserting split midpoints like 6+/7- in order).
 * 2. `byRawVotes`: counts all individual submitted votes across the wall.
 */
export function computeWallGradeDistribution(
	votesPerTag: readonly (readonly number[])[],
	grades: readonly string[]
): WallGradeDistribution {
	const rawVoteCounts = new Map<number, number>();
	const routeMedianCounts = new Map<number, { label: string; count: number; isSplit: boolean }>();

	let totalVotes = 0;
	let ratedTagCount = 0;
	let minRawIdx = Infinity;
	let maxRawIdx = -Infinity;
	let minMedianIdx = Infinity;
	let maxMedianIdx = -Infinity;

	for (const rawList of votesPerTag) {
		const valid = rawList.filter((idx) => isValidGradeIndex(idx, grades)).sort((a, b) => a - b);
		if (valid.length === 0) continue;

		ratedTagCount++;
		totalVotes += valid.length;

		for (const idx of valid) {
			rawVoteCounts.set(idx, (rawVoteCounts.get(idx) ?? 0) + 1);
			if (idx < minRawIdx) minRawIdx = idx;
			if (idx > maxRawIdx) maxRawIdx = idx;
		}

		const mid = Math.floor(valid.length / 2);
		const medianNumeric = valid.length % 2 === 1 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;
		const formatted = formatGradeStatistic(medianNumeric, grades);
		const isSplit = !Number.isInteger(medianNumeric);

		const floorIdx = Math.floor(medianNumeric);
		const ceilIdx = Math.ceil(medianNumeric);
		if (floorIdx < minMedianIdx) minMedianIdx = floorIdx;
		if (ceilIdx > maxMedianIdx) maxMedianIdx = ceilIdx;

		const existing = routeMedianCounts.get(medianNumeric);
		if (existing) {
			existing.count += 1;
		} else {
			routeMedianCounts.set(medianNumeric, {
				label: formatted.label,
				count: 1,
				isSplit
			});
		}
	}

	if (ratedTagCount === 0) {
		return {
			totalVotes: 0,
			ratedTagCount: 0,
			byRouteMedian: [],
			byRawVotes: []
		};
	}

	// Build raw-votes histogram across minRawIdx..maxRawIdx
	const rawEntries: Array<{
		sortKey: number;
		label: string;
		count: number;
		isSplitMidpoint: boolean;
	}> = [];
	for (let idx = minRawIdx; idx <= maxRawIdx; idx++) {
		rawEntries.push({
			sortKey: idx,
			label: grades[idx],
			count: rawVoteCounts.get(idx) ?? 0,
			isSplitMidpoint: false
		});
	}

	// Build route-median histogram across minMedianIdx..maxMedianIdx,
	// inserting any actually occurring split midpoints (k + 0.5) right between k and k + 1.
	const routeEntries: Array<{
		sortKey: number;
		label: string;
		count: number;
		isSplitMidpoint: boolean;
	}> = [];
	for (let idx = minMedianIdx; idx <= maxMedianIdx; idx++) {
		const exactBucket = routeMedianCounts.get(idx);
		routeEntries.push({
			sortKey: idx,
			label: grades[idx],
			count: exactBucket?.count ?? 0,
			isSplitMidpoint: false
		});

		const splitKey = idx + 0.5;
		const splitBucket = routeMedianCounts.get(splitKey);
		if (splitBucket) {
			routeEntries.push({
				sortKey: splitKey,
				label: splitBucket.label,
				count: splitBucket.count,
				isSplitMidpoint: true
			});
		}
	}

	return {
		totalVotes,
		ratedTagCount,
		byRouteMedian: finalizeWallBuckets(routeEntries, ratedTagCount),
		byRawVotes: finalizeWallBuckets(rawEntries, totalVotes)
	};
}
