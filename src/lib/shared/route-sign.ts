import { MAX_QR_PRINT_BATCH } from './qr.js';

/** Exact DIN A6 portrait page dimensions in millimeters. */
export const A6_WIDTH_MM = 105;
export const A6_HEIGHT_MM = 148;

/** Conversion factor from millimeters to PDF PostScript points (1 in = 25.4 mm = 72 pt). */
export const MM_TO_PT = 72 / 25.4;
export const PT_TO_MM = 25.4 / 72;

/** Top blank space reserved for climbing holds covering the upper edge of the laminated sign. */
export const DEFAULT_HOLD_CLEARANCE_MM = 38;
export const MIN_HOLD_CLEARANCE_MM = 25;
export const MAX_HOLD_CLEARANCE_MM = 50;

export const DEFAULT_ROUTE_SIGN_CAPTION = 'Grad bewerten & ansehen';
export const MAX_ROUTE_SIGN_SECTION_LENGTH = 48;
export const MAX_ROUTE_SIGN_CAPTION_LENGTH = 44;
export const MAX_ROUTE_SIGN_BATCH = MAX_QR_PRINT_BATCH;

export type RouteSignSelectionMode = 'range' | 'list';

export interface RouteSignColor {
	hex: string;
	rgb: readonly [number, number, number];
}

function makeColor(hex: string): RouteSignColor {
	const clean = hex.replace('#', '');
	const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
	const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
	const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
	return { hex, rgb: [r, g, b] as const };
}

/**
 * Shared color tokens for both the browser SVG preview and vector A6 PDF output.
 * Writing interiors stay pure white (#FFFFFF) for crisp Edding readability & erasability.
 */
export const ROUTE_SIGN_COLORS = {
	white: makeColor('#FFFFFF'),
	black: makeColor('#000000'),
	davGreen: makeColor('#3D9A38'),
	forest: makeColor('#1E5631'),
	inkPrimary: makeColor('#132219'),
	inkSecondary: makeColor('#354B3E'),
	fieldBorder: makeColor('#899C91'),
	dividerMuted: makeColor('#D2DDD6'),
	gradeHeaderFill: makeColor('#EDF5F0'),
	gradeHeaderRule: makeColor('#C7DBD0'),
	qrCardFill: makeColor('#F3F7F4'),
	qrCardBorder: makeColor('#B4C8BC'),
	qrInnerBorder: makeColor('#DCE6DF')
} as const;

export interface RectMm {
	x: number;
	y: number;
	w: number;
	h: number;
	rx?: number;
}

export interface PointMm {
	x: number;
	y: number;
}

export interface DavLogoCircle {
	cx: number;
	cy: number;
	r: number;
}

export interface DavLogoGeometry {
	viewBoxWidth: number;
	viewBoxHeight: number;
	edelweissPetalsPath: string;
	edelweissCoreCircle: DavLogoCircle;
	edelweissCenterDot: DavLogoCircle;
	edelweissPollenDots: readonly DavLogoCircle[];
	letterDOuterPath: string;
	letterDInnerPath: string;
	letterAOuterPath: string;
	letterAInnerPath: string;
	letterVPath: string;
}

function roundCoord(value: number): string {
	return Number(value.toFixed(2)).toString();
}

function buildEdelweissPetalsPath(cx: number, cy: number): string {
	const parts: string[] = [];
	const petalCount = 10;
	const baseR = 5.2;

	for (let i = 0; i < petalCount; i++) {
		const isMajor = i % 2 === 0;
		const angle = ((-90 + i * (360 / petalCount)) * Math.PI) / 180;
		const halfSpread = ((isMajor ? 14.2 : 12.6) * Math.PI) / 180;
		const tipR = isMajor ? 16.8 : 14.6;
		const midR = isMajor ? 11.4 : 9.8;
		const midSpread = ((isMajor ? 16.2 : 14.0) * Math.PI) / 180;

		const p0x = cx + Math.cos(angle - halfSpread) * baseR;
		const p0y = cy + Math.sin(angle - halfSpread) * baseR;

		const c1x = cx + Math.cos(angle - midSpread) * midR;
		const c1y = cy + Math.sin(angle - midSpread) * midR;

		const c2x = cx + Math.cos(angle - halfSpread * 0.35) * (tipR * 0.88);
		const c2y = cy + Math.sin(angle - halfSpread * 0.35) * (tipR * 0.88);

		const tipX = cx + Math.cos(angle) * tipR;
		const tipY = cy + Math.sin(angle) * tipR;

		const c3x = cx + Math.cos(angle + halfSpread * 0.35) * (tipR * 0.88);
		const c3y = cy + Math.sin(angle + halfSpread * 0.35) * (tipR * 0.88);

		const c4x = cx + Math.cos(angle + midSpread) * midR;
		const c4y = cy + Math.sin(angle + midSpread) * midR;

		const pEndX = cx + Math.cos(angle + halfSpread) * baseR;
		const pEndY = cy + Math.sin(angle + halfSpread) * baseR;

		parts.push(
			`M${roundCoord(p0x)} ${roundCoord(p0y)}` +
				`C${roundCoord(c1x)} ${roundCoord(c1y)} ${roundCoord(c2x)} ${roundCoord(c2y)} ${roundCoord(tipX)} ${roundCoord(tipY)}` +
				`C${roundCoord(c3x)} ${roundCoord(c3y)} ${roundCoord(c4x)} ${roundCoord(c4y)} ${roundCoord(pEndX)} ${roundCoord(pEndY)}Z`
		);
	}

	return parts.join('');
}

function buildEdelweissPollenDots(cx: number, cy: number): DavLogoCircle[] {
	const count = 7;
	const orbitR = 3.35;
	const dotR = 0.78;
	const dots: DavLogoCircle[] = [];
	for (let i = 0; i < count; i++) {
		const angle = ((-90 + (i * 360) / count) * Math.PI) / 180;
		dots.push({
			cx: Number((cx + Math.cos(angle) * orbitR).toFixed(2)),
			cy: Number((cy + Math.sin(angle) * orbitR).toFixed(2)),
			r: dotR
		});
	}
	return dots;
}

/**
 * Self-contained geometric vector definition of the DAV emblem box (122 × 40 units)
 * shared identically by browser SVG preview and PDF vector rendering.
 */
export const DAV_LOGO: DavLogoGeometry = {
	viewBoxWidth: 122,
	viewBoxHeight: 40,
	edelweissPetalsPath: buildEdelweissPetalsPath(20, 20),
	edelweissCoreCircle: { cx: 20, cy: 20, r: 5.05 },
	edelweissCenterDot: { cx: 20, cy: 20, r: 1.75 },
	edelweissPollenDots: buildEdelweissPollenDots(20, 20),
	letterDOuterPath: 'M43 7.5H52.2C60.2 7.5 64 12.2 64 20C64 27.8 60.2 32.5 52.2 32.5H43Z',
	letterDInnerPath: 'M48.4 12.2H52C56.6 12.2 58.6 15 58.6 20C58.6 25 56.6 27.8 52 27.8H48.4Z',
	letterAOuterPath: 'M74.6 7.5H80.4L89 32.5H83.2L81.3 27H73.7L71.8 32.5H66Z',
	letterAInnerPath: 'M77.5 13.4L74.35 22.6H80.65Z',
	letterVPath: 'M89.5 7.5H95.3L101 25L106.7 7.5H112.5L103.9 32.5H98.1Z'
};

export interface RouteSignLayout {
	pageWidthMm: number;
	pageHeightMm: number;
	marginXMm: number;
	marginBottomMm: number;
	holdClearanceMm: number;
	contentWidthMm: number;
	davBox: RectMm;
	davTitlePos: PointMm;
	davSubtitlePos: PointMm;
	davTextMaxWidthMm: number;
	tagBadge: RectMm;
	tagBadgeHeaderH: number;
	tagBadgeLabelPos: PointMm;
	tagBadgeNumberPos: PointMm;
	dividerY: number;
	dividerGreenEndX: number;
	dividerEndX: number;
	einstiegBox: RectMm;
	einstiegAccent: RectMm;
	einstiegLabelPos: PointMm;
	schrauberBox: RectMm;
	schrauberAccent: RectMm;
	schrauberLabelPos: PointMm;
	schwierigkeitBox: RectMm;
	schwierigkeitHeaderH: number;
	schwierigkeitLabelPos: PointMm;
	uiaaPill: RectMm;
	uiaaTextPos: PointMm;
	qrCard: RectMm;
	qrFrame: RectMm;
	qrInnerInsetMm: number;
	qrCaptionCenterX: number;
	qrCaptionSingleY: number;
	qrCaptionLine1Y: number;
	qrCaptionLine2Y: number;
}

export function clampHoldClearanceMm(raw: number): number {
	if (!Number.isFinite(raw)) return DEFAULT_HOLD_CLEARANCE_MM;
	return Math.min(MAX_HOLD_CLEARANCE_MM, Math.max(MIN_HOLD_CLEARANCE_MM, Math.round(raw)));
}

/**
 * Single source of truth for all A6 route sign coordinates (in top-down millimeters).
 * Keeps strict printer-safe margins (6.5 mm) and prevents overlap across the entire
 * configurable top hold-clearance range (25..50 mm).
 */
export function computeRouteSignLayout(
	holdClearanceMm: number = DEFAULT_HOLD_CLEARANCE_MM
): RouteSignLayout {
	const top = clampHoldClearanceMm(holdClearanceMm);
	const marginX = 6.5;
	const marginBottom = 6.5;
	const contentW = A6_WIDTH_MM - marginX * 2; // 92 mm
	const bottomLimit = A6_HEIGHT_MM - marginBottom; // 141.5 mm
	const gap = 3.5;

	// Header row directly below the hold clearance zone
	const davBoxW = 37;
	const davBoxH = Number(((davBoxW * DAV_LOGO.viewBoxHeight) / DAV_LOGO.viewBoxWidth).toFixed(2)); // 12.13 mm
	const davBox: RectMm = { x: marginX, y: top, w: davBoxW, h: davBoxH };
	const davTitlePos: PointMm = { x: marginX, y: Number((top + davBoxH + 3.4).toFixed(2)) };
	const davSubtitlePos: PointMm = { x: marginX, y: Number((top + davBoxH + 6.8).toFixed(2)) };

	const badgeW = 32;
	const badgeH = 18.8;
	const badgeHeaderH = 5.2;
	const badgeX = marginX + contentW - badgeW; // 66.5 mm
	const tagBadge: RectMm = { x: badgeX, y: top, w: badgeW, h: badgeH, rx: 2.8 };
	const davTextMaxWidthMm = badgeX - marginX - 3.5; // 56.5 mm safe budget

	const headerBottom = top + Math.max(badgeH, davBoxH + 7.6);
	const dividerY = Number((headerBottom + 2.2).toFixed(2));
	const rowMidY = Number((dividerY + 3.0).toFixed(2));

	const remainingForRows = bottomLimit - rowMidY;
	// Split remaining vertical space between middle row (Einstieg/Schrauber) and bottom hero row (Schwierigkeit/QR)
	const rowMidH = Number(Math.max(20.5, Math.min(27, (remainingForRows - gap) * 0.32)).toFixed(2));
	const rowBotY = Number((rowMidY + rowMidH + gap).toFixed(2));
	const rowBotH = Number((bottomLimit - rowBotY).toFixed(2));

	// Middle row: Einstieg (left) + Schrauber (right)
	const einstiegW = 29.5;
	const schrauberX = marginX + einstiegW + gap;
	const schrauberW = Number((contentW - einstiegW - gap).toFixed(2)); // 59 mm

	const einstiegBox: RectMm = { x: marginX, y: rowMidY, w: einstiegW, h: rowMidH, rx: 2.6 };
	const schrauberBox: RectMm = { x: schrauberX, y: rowMidY, w: schrauberW, h: rowMidH, rx: 2.6 };

	// Bottom row: Schwierigkeit (UIAA) (left) + QR Scan Card (right)
	const schwierigkeitW = 45.5;
	const qrCardX = marginX + schwierigkeitW + gap; // 55.5 mm
	const qrCardW = Number((contentW - schwierigkeitW - gap).toFixed(2)); // 43 mm

	const schwierigkeitBox: RectMm = {
		x: marginX,
		y: rowBotY,
		w: schwierigkeitW,
		h: rowBotH,
		rx: 3.0
	};
	const schwierigkeitHeaderH = 7.2;

	const uiaaPillW = 11.4;
	const uiaaPillH = 4.2;
	const uiaaPill: RectMm = {
		x: Number((marginX + schwierigkeitW - uiaaPillW - 2.2).toFixed(2)),
		y: Number((rowBotY + (schwierigkeitHeaderH - uiaaPillH) / 2).toFixed(2)),
		w: uiaaPillW,
		h: uiaaPillH,
		rx: 1.4
	};

	const qrCard: RectMm = { x: qrCardX, y: rowBotY, w: qrCardW, h: rowBotH, rx: 3.0 };
	const qrPaddingTop = 2.6;
	const captionReservedH = 10.6;
	const maxQrFrameSize = Math.min(qrCardW - 5.2, rowBotH - qrPaddingTop - captionReservedH);
	const qrFrameSize = Number(Math.max(30, Math.min(38.2, maxQrFrameSize)).toFixed(2));
	const qrFrameX = Number((qrCardX + (qrCardW - qrFrameSize) / 2).toFixed(2));
	const qrFrameY = Number((rowBotY + qrPaddingTop).toFixed(2));
	const qrFrame: RectMm = {
		x: qrFrameX,
		y: qrFrameY,
		w: qrFrameSize,
		h: qrFrameSize,
		rx: 2.0
	};

	const captionAreaTop = qrFrameY + qrFrameSize;
	const captionAreaH = rowBotY + rowBotH - captionAreaTop;
	const qrCaptionCenterX = Number((qrCardX + qrCardW / 2).toFixed(2));

	return {
		pageWidthMm: A6_WIDTH_MM,
		pageHeightMm: A6_HEIGHT_MM,
		marginXMm: marginX,
		marginBottomMm: marginBottom,
		holdClearanceMm: top,
		contentWidthMm: contentW,
		davBox,
		davTitlePos,
		davSubtitlePos,
		davTextMaxWidthMm,
		tagBadge,
		tagBadgeHeaderH: badgeHeaderH,
		tagBadgeLabelPos: {
			x: Number((badgeX + badgeW / 2).toFixed(2)),
			y: Number((top + 3.3).toFixed(2))
		},
		tagBadgeNumberPos: {
			x: Number((badgeX + badgeW / 2).toFixed(2)),
			y: Number((top + badgeHeaderH + (badgeH - badgeHeaderH) / 2 + 2.15).toFixed(2))
		},
		dividerY,
		dividerGreenEndX: marginX + davBoxW,
		dividerEndX: marginX + contentW,
		einstiegBox,
		einstiegAccent: { x: marginX + 2.6, y: rowMidY + 2.4, w: 0.9, h: 2.9, rx: 0.45 },
		einstiegLabelPos: { x: marginX + 4.7, y: rowMidY + 4.63 },
		schrauberBox,
		schrauberAccent: { x: schrauberX + 2.6, y: rowMidY + 2.4, w: 0.9, h: 2.9, rx: 0.45 },
		schrauberLabelPos: { x: schrauberX + 4.7, y: rowMidY + 4.63 },
		schwierigkeitBox,
		schwierigkeitHeaderH,
		schwierigkeitLabelPos: { x: marginX + 2.8, y: Number((rowBotY + 4.4).toFixed(2)) },
		uiaaPill,
		uiaaTextPos: {
			x: Number((uiaaPill.x + uiaaPill.w / 2).toFixed(2)),
			y: Number((uiaaPill.y + uiaaPill.h / 2 + 0.67).toFixed(2))
		},
		qrCard,
		qrFrame,
		qrInnerInsetMm: 0.8,
		qrCaptionCenterX,
		qrCaptionSingleY: Number((captionAreaTop + captionAreaH * 0.56).toFixed(2)),
		qrCaptionLine1Y: Number((captionAreaTop + captionAreaH * 0.41).toFixed(2)),
		qrCaptionLine2Y: Number((captionAreaTop + captionAreaH * 0.76).toFixed(2))
	};
}

/**
 * Builds a cubic-Bezier rounded rectangle SVG path (supported identically in SVG and pdf-lib).
 */
export function buildRoundedRectPath(
	x: number,
	y: number,
	w: number,
	h: number,
	r: number
): string {
	const radius = Math.max(0, Math.min(r, w / 2, h / 2));
	if (radius === 0) {
		return `M${roundCoord(x)} ${roundCoord(y)}H${roundCoord(x + w)}V${roundCoord(y + h)}H${roundCoord(x)}Z`;
	}
	const k = radius * 0.5522847498;
	const x0 = x;
	const y0 = y;
	const x1 = x + w;
	const y1 = y + h;

	return (
		`M${roundCoord(x0 + radius)} ${roundCoord(y0)}` +
		`H${roundCoord(x1 - radius)}` +
		`C${roundCoord(x1 - radius + k)} ${roundCoord(y0)} ${roundCoord(x1)} ${roundCoord(y0 + radius - k)} ${roundCoord(x1)} ${roundCoord(y0 + radius)}` +
		`V${roundCoord(y1 - radius)}` +
		`C${roundCoord(x1)} ${roundCoord(y1 - radius + k)} ${roundCoord(x1 - radius + k)} ${roundCoord(y1)} ${roundCoord(x1 - radius)} ${roundCoord(y1)}` +
		`H${roundCoord(x0 + radius)}` +
		`C${roundCoord(x0 + radius - k)} ${roundCoord(y1)} ${roundCoord(x0)} ${roundCoord(y1 - radius + k)} ${roundCoord(x0)} ${roundCoord(y1 - radius)}` +
		`V${roundCoord(y0 + radius)}` +
		`C${roundCoord(x0)} ${roundCoord(y0 + radius - k)} ${roundCoord(x0 + radius - k)} ${roundCoord(y0)} ${roundCoord(x0 + radius)} ${roundCoord(y0)}Z`
	);
}

/**
 * Builds a rectangle rounded only on its top two corners (for card header bands).
 */
export function buildTopRoundedRectPath(
	x: number,
	y: number,
	w: number,
	h: number,
	r: number
): string {
	const radius = Math.max(0, Math.min(r, w / 2, h));
	const k = radius * 0.5522847498;
	const x0 = x;
	const y0 = y;
	const x1 = x + w;
	const y1 = y + h;

	return (
		`M${roundCoord(x0 + radius)} ${roundCoord(y0)}` +
		`H${roundCoord(x1 - radius)}` +
		`C${roundCoord(x1 - radius + k)} ${roundCoord(y0)} ${roundCoord(x1)} ${roundCoord(y0 + radius - k)} ${roundCoord(x1)} ${roundCoord(y0 + radius)}` +
		`V${roundCoord(y1)}` +
		`H${roundCoord(x0)}` +
		`V${roundCoord(y0 + radius)}` +
		`C${roundCoord(x0)} ${roundCoord(y0 + radius - k)} ${roundCoord(x0 + radius - k)} ${roundCoord(y0)} ${roundCoord(x0 + radius)} ${roundCoord(y0)}Z`
	);
}

/**
 * Derives the section subtitle displayed under "Deutscher Alpenverein" in the DAV logo lockup
 * by stripping redundant leading "DAV" / "Deutscher Alpenverein" prefixes from SECTION_NAME.
 *
 * Examples:
 *   "DAV Sektion Worms" -> "Sektion Worms"
 *   "Deutscher Alpenverein Sektion Musterstadt" -> "Sektion Musterstadt"
 *   "Sektion Augsburg" -> "Sektion Augsburg"
 */
export function deriveRouteSignSectionSubtitle(sectionName: string): string {
	const trimmed = sectionName.trim();
	if (!trimmed) return 'Sektion';

	const stripped = trimmed
		.replace(/^(?:deutscher\s+alpenverein|dav)(?:\s*[-–·,:]\s*|\s+)/i, '')
		.trim();

	if (!stripped || /^dav$/i.test(stripped)) {
		return 'Sektion';
	}
	return stripped.slice(0, MAX_ROUTE_SIGN_SECTION_LENGTH);
}

/**
 * Splits a scan caption neatly into 1 or 2 balanced lines for the QR card footer.
 */
export function splitSignCaptionLines(caption: string): string[] {
	const normalized = caption.trim().replace(/\s+/g, ' ');
	if (!normalized) return [];
	if (normalized.length <= 18) return [normalized];

	const words = normalized.split(' ');
	if (words.length === 1) {
		return [normalized];
	}

	let bestIndex = 1;
	let bestDiff = Number.POSITIVE_INFINITY;
	for (let i = 1; i < words.length; i++) {
		const left = words.slice(0, i).join(' ');
		const right = words.slice(i).join(' ');
		const diff = Math.abs(left.length - right.length);
		if (diff < bestDiff) {
			bestDiff = diff;
			bestIndex = i;
		}
	}

	return [words.slice(0, bestIndex).join(' '), words.slice(bestIndex).join(' ')];
}

export interface TagSelectionResult {
	tagIds: number[];
	invalidTokens: string[];
	outOfRangeTokens: string[];
	duplicateCount: number;
	truncatedCount: number;
}

/**
 * Parses a flexible list of single tag IDs and/or inclusive ranges such as
 * "4, 17, 42", "#4 10-14 42", or "1-5; 9", deduplicating while preserving order.
 */
export function parseTagSelectionInput(
	raw: string,
	maxTagId: number,
	maxBatch: number = MAX_ROUTE_SIGN_BATCH
): TagSelectionResult {
	const seen = new Set<number>();
	const tagIds: number[] = [];
	const invalidTokens: string[] = [];
	const outOfRangeTokens: string[] = [];
	let duplicateCount = 0;
	let truncatedCount = 0;

	const normalized = raw.replace(/(?<=\d)[ \t]*([-–])[ \t]*(?=#?\d)/g, '$1');
	const tokens = normalized
		.split(/[\s,;]+/)
		.map((t) => t.trim())
		.filter((t) => t.length > 0);

	const pushTag = (id: number) => {
		if (seen.has(id)) {
			duplicateCount++;
			return;
		}
		seen.add(id);
		if (tagIds.length >= maxBatch) {
			truncatedCount++;
			return;
		}
		tagIds.push(id);
	};

	for (const token of tokens) {
		// Range token: e.g. "10-15", "#10–#15"
		const rangeMatch = /^#?(\d+)\s*[-–]\s*#?(\d+)$/.exec(token);
		if (rangeMatch) {
			const start = Number.parseInt(rangeMatch[1], 10);
			const end = Number.parseInt(rangeMatch[2], 10);
			if (start < 1 || end < 1 || start > maxTagId || end > maxTagId || start > end) {
				outOfRangeTokens.push(token);
				continue;
			}
			for (let id = start; id <= end; id++) {
				pushTag(id);
			}
			continue;
		}

		// Single tag token: e.g. "42" or "#04"
		const singleMatch = /^#?(\d+)$/.exec(token);
		if (singleMatch) {
			const id = Number.parseInt(singleMatch[1], 10);
			if (id < 1 || id > maxTagId) {
				outOfRangeTokens.push(token);
				continue;
			}
			pushTag(id);
			continue;
		}

		invalidTokens.push(token);
	}

	return {
		tagIds,
		invalidTokens,
		outOfRangeTokens,
		duplicateCount,
		truncatedCount
	};
}

/**
 * Builds a contiguous inclusive list of tag IDs [from..to] clamped to [1..maxTagId] and maxBatch.
 */
export function buildTagRange(
	from: number,
	to: number,
	maxTagId: number,
	maxBatch: number = MAX_ROUTE_SIGN_BATCH
): number[] {
	if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
	const safeFrom = Math.floor(from);
	const safeTo = Math.floor(to);
	if (safeFrom < 1 || safeFrom > maxTagId || safeTo < safeFrom || safeTo > maxTagId) {
		return [];
	}
	const effectiveTo = Math.min(safeTo, safeFrom + maxBatch - 1);
	const result: number[] = [];
	for (let id = safeFrom; id <= effectiveTo; id++) {
		result.push(id);
	}
	return result;
}

/**
 * Formats a concise human-readable summary of selected tag IDs for titles & filenames.
 */
export function formatTagSelectionSummary(tagIds: readonly number[]): string {
	if (tagIds.length === 0) return 'leer';
	if (tagIds.length === 1) return `#${tagIds[0]}`;

	let isContiguous = true;
	for (let i = 1; i < tagIds.length; i++) {
		if (tagIds[i] !== tagIds[i - 1] + 1) {
			isContiguous = false;
			break;
		}
	}

	if (isContiguous) {
		return `#${tagIds[0]}–#${tagIds[tagIds.length - 1]}`;
	}
	if (tagIds.length <= 4) {
		return tagIds.map((id) => `#${id}`).join(', ');
	}
	return `${tagIds
		.slice(0, 3)
		.map((id) => `#${id}`)
		.join(', ')} … (${tagIds.length})`;
}

/**
 * Generates a clean ASCII filename for the downloaded A6 vector PDF.
 */
export function buildRouteSignsPdfFilename(tagIds: readonly number[]): string {
	if (tagIds.length === 0) return 'routenschilder-a6.pdf';
	if (tagIds.length === 1) return `routenschild-a6-${tagIds[0]}.pdf`;

	let isContiguous = true;
	for (let i = 1; i < tagIds.length; i++) {
		if (tagIds[i] !== tagIds[i - 1] + 1) {
			isContiguous = false;
			break;
		}
	}

	if (isContiguous) {
		return `routenschilder-a6-${tagIds[0]}-${tagIds[tagIds.length - 1]}.pdf`;
	}
	if (tagIds.length <= 5) {
		return `routenschilder-a6-${tagIds.join('-')}.pdf`;
	}
	return `routenschilder-a6-${tagIds.length}-stueck.pdf`;
}

/**
 * Computes the font size (in pt) for the tag number inside the header badge so
 * 2-digit ("#42"), 3-digit ("#150"), and 4-digit ("#1200") IDs all fit cleanly.
 */
export function getTagBadgeFontSizePt(displayNumber: string): number {
	if (displayNumber.length <= 3) return 18.5;
	if (displayNumber.length === 4) return 16.5;
	return 13.8;
}

/**
 * Computes a fitted font size (in pt) for single-line sans-serif text inside a given mm width
 * so long section names or captions never overflow their container in SVG preview.
 */
export function getFittedTextFontSizePt(
	text: string,
	maxWidthMm: number,
	basePt: number,
	minPt: number,
	avgCharFactor: number = 0.195
): number {
	const estimatedWidthMm = text.length * basePt * avgCharFactor;
	if (estimatedWidthMm <= maxWidthMm || text.length === 0) {
		return basePt;
	}
	const scaled = basePt * (maxWidthMm / estimatedWidthMm);
	return Number(Math.max(minPt, scaled).toFixed(2));
}

/**
 * Computes a fitted font size (in pt) for the section subtitle under the DAV logo
 * so long section names never collide with the right-hand tag badge.
 */
export function getFittedSubtitleFontSizePt(text: string, maxWidthMm: number): number {
	return getFittedTextFontSizePt(text, maxWidthMm, 7.8, 5.4, 0.195);
}
