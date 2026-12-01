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
			medianNumeric: null,
			meanLabel: null,
			meanTendency: null,
			meanNumeric: null,
			distribution: []
		};
	}

	// Median calculation
	let medianNumeric: number;
	let medianLabel: string;
	const mid = Math.floor(count / 2);

	if (count % 2 === 1) {
		medianNumeric = valid[mid];
		medianLabel = grades[medianNumeric];
	} else {
		const lower = valid[mid - 1];
		const upper = valid[mid];
		medianNumeric = (lower + upper) / 2;
		if (Number.isInteger(medianNumeric)) {
			medianLabel = grades[medianNumeric];
		} else {
			medianLabel = `${grades[Math.floor(medianNumeric)]} / ${grades[Math.ceil(medianNumeric)]}`;
		}
	}

	// Arithmetic mean calculation
	const sum = valid.reduce((acc, idx) => acc + idx, 0);
	const meanNumeric = sum / count;
	const roundedMean = Math.min(grades.length - 1, Math.max(0, Math.round(meanNumeric)));
	const meanLabel = grades[roundedMean];

	const meanDiff = meanNumeric - roundedMean;
	let meanTendency: string | null = null;
	if (meanDiff >= 0.2 && roundedMean + 1 < grades.length) {
		meanTendency = `Tendenz ${grades[roundedMean + 1]}`;
	} else if (meanDiff <= -0.2 && roundedMean - 1 >= 0) {
		meanTendency = `Tendenz ${grades[roundedMean - 1]}`;
	}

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
		medianLabel,
		medianNumeric,
		meanLabel,
		meanTendency,
		meanNumeric,
		distribution
	};
}
