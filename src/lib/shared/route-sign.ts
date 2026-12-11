import { OFFICIAL_DAV_LOGO } from './dav-logo.js';
import { MAX_QR_PRINT_BATCH } from './qr.js';

/** Exact DIN A6 portrait page dimensions in millimeters. */
export const A6_WIDTH_MM = 105;
export const A6_HEIGHT_MM = 148;

/** Conversion factors between millimeters and PDF PostScript points (1 in = 25.4 mm = 72 pt). */
export const MM_TO_PT = 72 / 25.4;
export const PT_TO_MM = 25.4 / 72;

/** Top blank space reserved for climbing holds covering the upper edge of the laminated sign. */
export const DEFAULT_HOLD_CLEARANCE_MM = 30;
export const MIN_HOLD_CLEARANCE_MM = 15;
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
	davGreen: makeColor(OFFICIAL_DAV_LOGO.brandGreenHex),
	forest: makeColor('#1E5631'),
	inkPrimary: makeColor('#132219'),
	fieldBorder: makeColor('#7E9186'),
	dividerMuted: makeColor('#C7D3CC'),
	qrFooterFill: makeColor('#EEF5F0'),
	qrCardBorder: makeColor('#9BB4A5')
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

export interface RouteSignLayout {
	pageWidthMm: number;
	pageHeightMm: number;
	marginXMm: number;
	marginBottomMm: number;
	holdClearanceMm: number;
	contentWidthMm: number;
	gridGapMm: number;
	/** Top-left rect covering the cropped official DAV SVG (green emblem + "Deutscher Alpenverein"). */
	davLogoBox: RectMm;
	davSubtitlePos: PointMm;
	/** Base font size (pt) matching the exact cap-height of "Deutscher Alpenverein" in Fira Sans Condensed. */
	davSubtitleBaseFontPt: number;
	davSubtitleMaxWidthMm: number;
	/** Right-aligned anchor for the giant naked route number (no border or "SCHILD" label). */
	tagNumberRightX: number;
	tagNumberCenterY: number;
	tagNumberMaxWidthMm: number;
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
	schwierigkeitAccent: RectMm;
	schwierigkeitLabelPos: PointMm;
	/** Unified single QR scan card: pure white top around QR, horizontal rule, pale-green footer. */
	qrCard: RectMm;
	qrSplitY: number;
	qrDrawRect: RectMm;
	qrCaptionCenterX: number;
	qrCaptionSingleY: number;
	qrCaptionLine1Y: number;
	qrCaptionLine2Y: number;
}

export function clampHoldClearanceMm(raw: number): number {
	if (!Number.isFinite(raw)) return DEFAULT_HOLD_CLEARANCE_MM;
	return Math.min(MAX_HOLD_CLEARANCE_MM, Math.max(MIN_HOLD_CLEARANCE_MM, Math.round(raw)));
}

function roundCoord(value: number): string {
	return Number(value.toFixed(2)).toString();
}

/**
 * Single source of truth for all A6 route sign coordinates (in top-down millimeters).
 * Keeps tight margins (4.5 mm) and narrow grid gaps (1.8 mm) to maximize writable area
 * and wall-distance legibility across all hold clearances (15..50 mm).
 */
export function computeRouteSignLayout(
	holdClearanceMm: number = DEFAULT_HOLD_CLEARANCE_MM
): RouteSignLayout {
	const top = clampHoldClearanceMm(holdClearanceMm);
	const marginX = 4.5;
	const marginBottom = 4.5;
	const contentW = A6_WIDTH_MM - marginX * 2; // 96 mm
	const bottomLimit = A6_HEIGHT_MM - marginBottom; // 143.5 mm
	const gap = 1.8;

	// 1. Header row: Compact official DAV SVG logo + matched section subtitle (left) | Giant naked tag number (right)
	const davLogoW = 35.0;
	const davScale = davLogoW / OFFICIAL_DAV_LOGO.cropWidth;
	const davFullH = Number((OFFICIAL_DAV_LOGO.fullHeight * davScale).toFixed(2)); // ~15.72 mm

	// Match "Sektion ..." cap-height, baseline rhythm (1.466× cap-height, measured from official DAV Sektion Worms logo),
	// and condensed humanist proportions (Fira Sans Condensed Regular, capHeight/unitsPerEm = 0.688) to "Deutscher Alpenverein".
	const wordmarkCapHeightMm = OFFICIAL_DAV_LOGO.wordmarkCapHeight * davScale; // ~2.634 mm
	const wordmarkBaselineMm = top + OFFICIAL_DAV_LOGO.wordmarkBaselineOffset * davScale; // top + ~14.894 mm
	const davSubtitleBaseFontPt = Number(((wordmarkCapHeightMm * MM_TO_PT) / 0.688).toFixed(2)); // ~10.85 pt
	const davSubtitleBaselineY = Number(
		(wordmarkBaselineMm + wordmarkCapHeightMm * 1.466).toFixed(2)
	); // top + ~18.76 mm

	// Compensate for the left side-bearing of "D" in "Deutscher Alpenverein" (~0.078 em) so the
	// subtitle shares the exact same typographic text-frame origin as official DAV section logos
	// (e.g. "S" in "Sektion Worms" sits optically aligned at ~-0.082× cap-height relative to "D").
	const davSubtitleOpticalOffsetMm = davSubtitleBaseFontPt * PT_TO_MM * 0.078;
	const davLogoBox: RectMm = { x: marginX, y: top, w: davLogoW, h: davFullH };
	const davSubtitlePos: PointMm = {
		x: Number((marginX - davSubtitleOpticalOffsetMm).toFixed(2)),
		y: davSubtitleBaselineY
	};

	// Reserve clean descender room (~1.3 mm below subtitle baseline, e.g. "Sektion Augsburg")
	const headerContentH = Number((davSubtitleBaselineY - top + 1.35).toFixed(2)); // ~20.11 mm
	const tagNumberRightX = Number((marginX + contentW).toFixed(2)); // 100.5 mm
	const tagNumberMaxWidthMm = Number((contentW - davLogoW - 4.0).toFixed(2)); // 57 mm
	const tagNumberCenterY = Number((top + headerContentH * 0.49).toFixed(2));

	// Safe horizontal width for section subtitle so long names never collide with the giant tag number
	const davSubtitleMaxWidthMm = Number((contentW - 39.0).toFixed(2)); // 57 mm

	const headerBottom = top + headerContentH;
	const dividerY = Number((headerBottom + 1.2).toFixed(2));
	const rowMidY = Number((dividerY + 1.9).toFixed(2));

	const remainingForRows = bottomLimit - rowMidY;
	const rowMidH = Number(
		Math.max(20.0, Math.min(30.0, (remainingForRows - gap) * 0.33)).toFixed(2)
	);
	const rowBotY = Number((rowMidY + rowMidH + gap).toFixed(2));
	const rowBotH = Number((bottomLimit - rowBotY).toFixed(2));

	// 2. Middle row: Einstieg (left) + Schrauber (right)
	const einstiegW = 30.5;
	const schrauberX = Number((marginX + einstiegW + gap).toFixed(2));
	const schrauberW = Number((contentW - einstiegW - gap).toFixed(2)); // 63.7 mm

	const einstiegBox: RectMm = { x: marginX, y: rowMidY, w: einstiegW, h: rowMidH, rx: 2.4 };
	const schrauberBox: RectMm = { x: schrauberX, y: rowMidY, w: schrauberW, h: rowMidH, rx: 2.4 };

	const labelInsetX = 2.4;
	const labelAccentY = 2.2;
	const accentW = 1.25;
	const accentH = 4.0;
	const accentRx = 0.62;
	const labelTextOffsetX = labelInsetX + accentW + 1.4;
	const labelBaselineOffsetY = labelAccentY + accentH * 0.78;

	// 3. Bottom row: Hero Schwierigkeit (left) + unified single-container QR Scan Card (right)
	const qrCardW = 39.8;
	const schwierigkeitW = Number((contentW - qrCardW - gap).toFixed(2)); // 54.4 mm
	const qrCardX = Number((marginX + schwierigkeitW + gap).toFixed(2)); // 60.7 mm

	const schwierigkeitBox: RectMm = {
		x: marginX,
		y: rowBotY,
		w: schwierigkeitW,
		h: rowBotH,
		rx: 2.6
	};

	const qrCard: RectMm = { x: qrCardX, y: rowBotY, w: qrCardW, h: rowBotH, rx: 2.6 };
	const captionZoneH = Number(Math.max(11.6, Math.min(14.6, rowBotH * 0.255)).toFixed(2));
	const qrZoneH = Number((rowBotH - captionZoneH).toFixed(2));
	const qrSplitY = Number((rowBotY + qrZoneH).toFixed(2));

	// Place QR code directly in the white top half of qrCard (no nested double box!)
	const qrInset = 1.1;
	const qrDrawSize = Number(
		Math.max(26, Math.min(qrCardW - qrInset * 2, qrZoneH - qrInset * 2)).toFixed(2)
	);
	const qrDrawRect: RectMm = {
		x: Number((qrCardX + (qrCardW - qrDrawSize) / 2).toFixed(2)),
		y: Number((rowBotY + (qrZoneH - qrDrawSize) / 2).toFixed(2)),
		w: qrDrawSize,
		h: qrDrawSize
	};

	const qrCaptionCenterX = Number((qrCardX + qrCardW / 2).toFixed(2));

	return {
		pageWidthMm: A6_WIDTH_MM,
		pageHeightMm: A6_HEIGHT_MM,
		marginXMm: marginX,
		marginBottomMm: marginBottom,
		holdClearanceMm: top,
		contentWidthMm: contentW,
		gridGapMm: gap,
		davLogoBox,
		davSubtitlePos,
		davSubtitleBaseFontPt,
		davSubtitleMaxWidthMm,
		tagNumberRightX,
		tagNumberCenterY,
		tagNumberMaxWidthMm,
		dividerY,
		dividerGreenEndX: Number((marginX + davLogoW).toFixed(2)),
		dividerEndX: Number((marginX + contentW).toFixed(2)),
		einstiegBox,
		einstiegAccent: {
			x: Number((marginX + labelInsetX).toFixed(2)),
			y: Number((rowMidY + labelAccentY).toFixed(2)),
			w: accentW,
			h: accentH,
			rx: accentRx
		},
		einstiegLabelPos: {
			x: Number((marginX + labelTextOffsetX).toFixed(2)),
			y: Number((rowMidY + labelBaselineOffsetY).toFixed(2))
		},
		schrauberBox,
		schrauberAccent: {
			x: Number((schrauberX + labelInsetX).toFixed(2)),
			y: Number((rowMidY + labelAccentY).toFixed(2)),
			w: accentW,
			h: accentH,
			rx: accentRx
		},
		schrauberLabelPos: {
			x: Number((schrauberX + labelTextOffsetX).toFixed(2)),
			y: Number((rowMidY + labelBaselineOffsetY).toFixed(2))
		},
		schwierigkeitBox,
		schwierigkeitAccent: {
			x: Number((marginX + labelInsetX).toFixed(2)),
			y: Number((rowBotY + labelAccentY).toFixed(2)),
			w: accentW,
			h: accentH,
			rx: accentRx
		},
		schwierigkeitLabelPos: {
			x: Number((marginX + labelTextOffsetX).toFixed(2)),
			y: Number((rowBotY + labelBaselineOffsetY).toFixed(2))
		},
		qrCard,
		qrSplitY,
		qrDrawRect,
		qrCaptionCenterX,
		qrCaptionSingleY: Number((qrSplitY + captionZoneH * 0.59).toFixed(2)),
		qrCaptionLine1Y: Number((qrSplitY + captionZoneH * 0.42).toFixed(2)),
		qrCaptionLine2Y: Number((qrSplitY + captionZoneH * 0.74).toFixed(2))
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
 * Builds a rectangle rounded only on its top two corners (for top halves of split cards).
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
 * Builds a rectangle rounded only on its bottom two corners (for bottom halves of split cards).
 */
export function buildBottomRoundedRectPath(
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
		`M${roundCoord(x0)} ${roundCoord(y0)}` +
		`H${roundCoord(x1)}` +
		`V${roundCoord(y1 - radius)}` +
		`C${roundCoord(x1)} ${roundCoord(y1 - radius + k)} ${roundCoord(x1 - radius + k)} ${roundCoord(y1)} ${roundCoord(x1 - radius)} ${roundCoord(y1)}` +
		`H${roundCoord(x0 + radius)}` +
		`C${roundCoord(x0 + radius - k)} ${roundCoord(y1)} ${roundCoord(x0)} ${roundCoord(y1 - radius + k)} ${roundCoord(x0)} ${roundCoord(y1 - radius)}` +
		`V${roundCoord(y0)}Z`
	);
}

/**
 * Derives the section subtitle displayed under "Deutscher Alpenverein" in the DAV logo lockup
 * by stripping redundant leading "DAV" / "Deutscher Alpenverein" prefixes from SECTION_NAME.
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
	if (normalized.length <= 16) return [normalized];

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
 * "4, 17, 42", "#4 10 - 14 42", or "1-5; 9", deduplicating while preserving order.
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
 * Large, high-distance-legibility JetBrains Mono ExtraBold size (in pt) for the naked header tag number.
 */
export function getTagNumberFontSizePt(displayNumber: string): number {
	if (displayNumber.length <= 3) return 52;
	if (displayNumber.length === 4) return 44;
	return 35;
}

/**
 * Computes the optical baseline Y (in mm) so the naked tag number's cap-height sits centered
 * at `centerY` identically in both SVG preview and embedded-font PDF.
 */
export function getTagNumberBaselineY(centerY: number, fontSizePt: number): number {
	const capHeightMm = fontSizePt * PT_TO_MM * 0.72;
	return Number((centerY + capHeightMm / 2).toFixed(2));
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
	avgCharFactor: number = 0.21
): number {
	const estimatedWidthMm = text.length * basePt * avgCharFactor;
	if (estimatedWidthMm <= maxWidthMm || text.length === 0) {
		return basePt;
	}
	const scaled = basePt * (maxWidthMm / estimatedWidthMm);
	return Number(Math.max(minPt, scaled).toFixed(2));
}

/**
 * Computes a fitted font size (in pt) for the Fira Sans Condensed section subtitle under the official DAV logo,
 * preserving the exact cap-height of "Deutscher Alpenverein" unless an unusually long name exceeds maxWidthMm.
 */
export function getFittedSubtitleFontSizePt(
	text: string,
	maxWidthMm: number,
	basePt: number = 10.85
): number {
	return getFittedTextFontSizePt(text, maxWidthMm, basePt, 7.0, 0.16);
}
