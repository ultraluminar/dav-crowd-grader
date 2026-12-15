import { OFFICIAL_DAV_LOGO } from './dav-logo.js';
import { formatTagDisplayNumber } from './qr.js';
import {
	A6_HEIGHT_MM,
	A6_WIDTH_MM,
	clampHoldClearanceMm,
	computeRouteSignLayout,
	DEFAULT_HOLD_CLEARANCE_MM,
	MM_TO_PT,
	PT_TO_MM,
	type PointMm,
	type RectMm,
	type RouteSignColor,
	type RouteSignLayout
} from './route-sign.js';
import {
	EDDING_SAMPLE_EINSTIEG,
	EDDING_SAMPLE_SCHRAUBER,
	EDDING_SAMPLE_SCHWIERIGKEIT,
	type VectorHandwritingArtwork
} from './wall-poster-artwork.js';

/** Exact DIN A4 portrait page dimensions in millimeters. */
export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;

export const DEFAULT_POSTER_SAMPLE_TAG_ID = 42;
export const WALL_POSTER_PDF_FILENAME = 'anleitung-routenschilder-a4.pdf';

function makeColor(hex: string): RouteSignColor {
	const clean = hex.replace('#', '');
	const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
	const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
	const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
	return { hex, rgb: [r, g, b] as const };
}

/**
 * Shared color tokens for both the live browser SVG preview and vector DIN A4 PDF output.
 */
export const WALL_POSTER_COLORS = {
	white: makeColor('#FFFFFF'),
	black: makeColor('#000000'),
	davGreen: makeColor(OFFICIAL_DAV_LOGO.brandGreenHex),
	forest: makeColor('#1E5631'),
	inkPrimary: makeColor('#132219'),
	inkBody: makeColor('#2E4337'),
	inkMuted: makeColor('#5A7063'),
	panelBg: makeColor('#F4F8F5'),
	pillBg: makeColor('#E3F2E7'),
	qrFooterFill: makeColor('#EEF5F0'),
	borderLight: makeColor('#D4E1D9'),
	borderMid: makeColor('#9BB4A5'),
	fieldBorder: makeColor('#7E9186'),
	dividerMuted: makeColor('#C7D3CC'),
	shadowSoft: makeColor('#DCE5DF'),
	holdRed: makeColor('#C84435'),
	holdHighlight: makeColor('#D85A4B'),
	holdBoltDark: makeColor('#7C241B'),
	holdBoltSteel: makeColor('#B8C2BD'),
	eddingGreen: makeColor('#0E7354'),
	eddingInk: makeColor('#1C2D3D'),
	amberFill: makeColor('#FEF3C7'),
	amberBorder: makeColor('#D97706'),
	amberText: makeColor('#92400E')
} as const;

export interface RichTextSegment {
	text: string;
	bold: boolean;
}

/**
 * Splits a compact markdown-like string containing `**bold**` spans into styled segments
 * shared between the SVG preview and vector PDF paragraph renderer.
 */
export function parseRichSegments(text: string): RichTextSegment[] {
	const segments: RichTextSegment[] = [];
	const regex = /\*\*([^*]+)\*\*/g;
	let lastIndex = 0;
	for (const match of text.matchAll(regex)) {
		const idx = match.index ?? 0;
		if (idx > lastIndex) {
			segments.push({ text: text.slice(lastIndex, idx), bold: false });
		}
		segments.push({ text: match[1], bold: true });
		lastIndex = idx + match[0].length;
	}
	if (lastIndex < text.length) {
		segments.push({ text: text.slice(lastIndex), bold: false });
	}
	return segments;
}

function estimateCharWidthEm(char: string, bold: boolean): number {
	const boldFactor = bold ? 1.05 : 1.0;
	if (char === ' ') return 0.27;
	if ("iljtfr.,!:;()|·I'„“‚‘".includes(char)) return 0.3 * boldFactor;
	if ('mwMWGOQDHNUBRK&ÄÖÜ'.includes(char)) return 0.78 * boldFactor;
	if ('ACEFJL PSTVXYZ0123456789–—'.includes(char)) return 0.64 * boldFactor;
	return 0.56 * boldFactor;
}

export function estimateTextWidthMm(text: string, fontSizePt: number, bold: boolean): number {
	let emSum = 0;
	for (const ch of text) {
		emSum += estimateCharWidthEm(ch, bold);
	}
	return emSum * fontSizePt * PT_TO_MM * 1.06;
}

/**
 * Wraps a rich `**bold**` paragraph into lines of styled segments for pure-SVG `<text><tspan>`
 * rendering, closely tracking Plus Jakarta Sans metrics without relying on `<foreignObject>`.
 */
export function wrapRichLines(
	text: string,
	maxWidthMm: number,
	fontSizePt: number
): RichTextSegment[][] {
	const segments = parseRichSegments(text);
	const tokens: Array<{ text: string; isSpace: boolean; bold: boolean }> = [];
	for (const seg of segments) {
		for (const part of seg.text.split(/(\s+)/)) {
			if (!part) continue;
			tokens.push({ text: part, isSpace: /^\s+$/.test(part), bold: seg.bold });
		}
	}

	const rawLines: Array<Array<{ text: string; isSpace: boolean; bold: boolean }>> = [];
	let currentLine: Array<{ text: string; isSpace: boolean; bold: boolean }> = [];
	let currentWidth = 0;

	for (const tok of tokens) {
		const w = estimateTextWidthMm(tok.text, fontSizePt, tok.bold);
		if (tok.isSpace && currentLine.length === 0) continue;
		if (!tok.isSpace && currentWidth + w > maxWidthMm && currentLine.length > 0) {
			while (currentLine.length > 0 && currentLine[currentLine.length - 1].isSpace) {
				currentLine.pop();
			}
			rawLines.push(currentLine);
			currentLine = [tok];
			currentWidth = w;
		} else {
			currentLine.push(tok);
			currentWidth += w;
		}
	}
	if (currentLine.length > 0) {
		while (currentLine.length > 0 && currentLine[currentLine.length - 1].isSpace) {
			currentLine.pop();
		}
		rawLines.push(currentLine);
	}

	// Merge adjacent tokens with identical weight so SVG generates minimal <tspan> elements
	return rawLines.map((line) => {
		const merged: RichTextSegment[] = [];
		for (const tok of line) {
			const prev = merged[merged.length - 1];
			if (prev && prev.bold === tok.bold) {
				prev.text += tok.text;
			} else {
				merged.push({ text: tok.text, bold: tok.bold });
			}
		}
		return merged;
	});
}

/**
 * Formats a public base URL for compact display beneath the start-page QR code
 * (strips protocol and trailing slash, preserving host + optional subpath).
 */
export function formatPosterDisplayUrl(baseUrl: string): string {
	const trimmed = baseUrl.trim().replace(/\/+$/, '');
	if (!trimmed) return '';
	try {
		const parsed = new URL(trimmed);
		const pathname = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
		return `${parsed.host}${pathname}`;
	} catch {
		return trimmed.replace(/^https?:\/\//i, '');
	}
}

/**
 * Fits a monospace display URL inside a fixed millimeter box: scales down to `minPt` first,
 * then safely truncates with an ellipsis (`…`) if still too wide (JetBrains Mono advance = 0.6 em).
 */
export function fitMonoDisplayText(
	text: string,
	maxWidthMm: number,
	preferredPt: number,
	minPt: number
): { text: string; fontSizePt: number } {
	if (!text) return { text: '', fontSizePt: preferredPt };
	const charFactorMmPerPt = 0.6 * PT_TO_MM;
	const preferredWidthMm = text.length * preferredPt * charFactorMmPerPt;
	if (preferredWidthMm <= maxWidthMm) {
		return { text, fontSizePt: preferredPt };
	}
	const scaledPt = maxWidthMm / (text.length * charFactorMmPerPt);
	if (scaledPt >= minPt) {
		return { text, fontSizePt: Number(scaledPt.toFixed(2)) };
	}
	const maxChars = Math.max(2, Math.floor(maxWidthMm / (minPt * charFactorMmPerPt)));
	if (text.length <= maxChars) {
		return { text, fontSizePt: minPt };
	}
	return {
		text: `${text.slice(0, maxChars - 1)}…`,
		fontSizePt: minPt
	};
}

/**
 * Builds a realistic example member-number suffix matching the section's configured digit count.
 */
export function buildExampleMemberSuffix(memberIdDigits: number): string {
	const digits = Math.min(16, Math.max(1, Math.floor(memberIdDigits || 6)));
	const base = '137264';
	if (digits <= base.length) {
		return base.slice(base.length - digits);
	}
	return base.padStart(digits, '0');
}

export function formatSessionTtlLabel(sessionTtlDays: number): string {
	const safeDays = Math.max(1, Math.round(sessionTtlDays || 180));
	return safeDays === 1 ? '1 Tag' : `${safeDays} Tage`;
}

export function clampSampleTagId(raw: number, maxTagId: number): number {
	const safeMax = Math.max(1, Math.floor(maxTagId || 150));
	if (!Number.isFinite(raw)) {
		return Math.min(DEFAULT_POSTER_SAMPLE_TAG_ID, safeMax);
	}
	return Math.min(safeMax, Math.max(1, Math.floor(raw)));
}

export interface WallPosterCopyParams {
	sampleTagId: number;
	memberIdDigits?: number;
	sessionTtlDays?: number;
	minConfidenceVotes?: number;
}

export interface WallPosterCalloutCopy {
	num: string;
	title: string;
	body: string;
	accent: 'davGreen' | 'forest';
}

export interface WallPosterStepCopy {
	num: string;
	title: string;
	badge: string;
	body: string;
}

export interface WallPosterCopy {
	headlineLine1: string;
	headlineLine2: string;
	leadLine: string;
	callouts: readonly WallPosterCalloutCopy[];
	stepsHeading: string;
	stepsPill: string;
	steps: readonly WallPosterStepCopy[];
	medianHeading: string;
	medianIntro: string;
	medianFooterLine1: string;
	medianFooterLine2: string | null;
	privacyHeading: string;
	privacyBullet1: string;
	privacyBullet2: string;
	startQrLabel: string;
}

export function buildWallPosterCopy(params: WallPosterCopyParams): WallPosterCopy {
	const displayNumber = formatTagDisplayNumber(Math.max(1, Math.floor(params.sampleTagId || 42)));
	const exampleSuffix = buildExampleMemberSuffix(params.memberIdDigits ?? 6);
	const sessionTtlLabel = formatSessionTtlLabel(params.sessionTtlDays ?? 180);
	const minVotes = Math.max(1, Math.floor(params.minConfidenceVotes ?? 3));

	return {
		headlineLine1: 'So funktionieren',
		headlineLine2: 'unsere Routenschilder',
		leadLine:
			'Schwierigkeiten direkt an der Wand abrufen & gemeinsam bewerten – **ohne App**, direkt im Browser.',
		callouts: [
			{
				num: '1',
				title: `Schild-Nummer (${displayNumber})`,
				body: 'Feste individuelle Nummer jeder Route. Auch ohne Kamera direkt auf der Website eintippbar.',
				accent: 'davGreen'
			},
			{
				num: '2',
				title: 'Einstieg & Schrauber',
				body: 'Handschriftlich direkt auf dem Schild eingetragen.',
				accent: 'davGreen'
			},
			{
				num: '3',
				title: 'QR-Code scannen',
				body: 'Handykamera draufhalten – aktuelle **Gemeinschaftsbewertung** ansehen & selbst bewerten.',
				accent: 'davGreen'
			},
			{
				num: '4',
				title: 'Schwierigkeit (UIAA)',
				body: 'Richtwert handschriftlich an der Wand. Die aktuelle **Gemeinschaftsbewertung** siehst du per QR-Code.',
				accent: 'forest'
			}
		],
		stepsHeading: 'In 3 Schritten mitbewerten',
		stepsPill: 'Direkt im Browser · Kein Download',
		steps: [
			{
				num: '1',
				title: 'Scannen & ansehen',
				badge: 'Ohne Anmeldung',
				body: 'QR-Code mit der Handykamera scannen oder Nummer auf der Website eingeben. **Alle Bewertungen** sind sofort sichtbar.'
			},
			{
				num: '2',
				title: 'Einmalig anmelden',
				badge: 'Für Sektionsmitglieder',
				body: `Mit den letzten Ziffern der **DAV-Mitgliedsnummer** (z. B. ${exampleSuffix}) & **Nachnamen** anmelden. Bleibt **${sessionTtlLabel}** aktiv.`
			},
			{
				num: '3',
				title: 'Grad tippen – fertig!',
				badge: 'Jederzeit änderbar',
				body: 'Gefühlten UIAA-Grad wählen & speichern. Pro Route zählt **eine Stimme**. Beim Umschrauben startet alles bei 0.'
			}
		],
		medianHeading: 'Warum der Median?',
		medianIntro: 'Alle Stimmen sortiert – der **Median** ist der Wert **genau in der Mitte**:',
		medianFooterLine1: 'Einzelne Extremwertungen verzerren den Wert nicht.',
		medianFooterLine2:
			minVotes > 1 ? `Unter **${minVotes} Stimmen** erscheint der Hinweis **„Vorläufig“**.` : null,
		privacyHeading: 'Datenschutz & Direkt-Start',
		privacyBullet1:
			'**Zero-PII:** Nummer & Name werden auf dem Handy verschlüsselt – keine Daten im Klartext auf dem Server.',
		privacyBullet2:
			'**Alle Routen:** Startseite scannen, Nummer eingeben oder als Lesezeichen speichern.',
		startQrLabel: 'Startseite öffnen'
	};
}

export const WALL_POSTER_MEDIAN_SAMPLES = [
	{ label: '6', kind: 'normal' },
	{ label: '6+', kind: 'normal' },
	{ label: '7-', kind: 'median' },
	{ label: '7', kind: 'normal' },
	{ label: '9+', kind: 'outlier' }
] as const;

export interface ArtworkPlacement {
	x: number;
	y: number;
	scale: number;
	artwork: VectorHandwritingArtwork;
}

export interface ClimbingHoldGeometry {
	bodyPath: string;
	ridgePath: string;
	mainBolt: PointMm;
	mainBoltOuterR: number;
	mainBoltMidR: number;
	mainBoltInnerR: number;
	screw: PointMm;
	screwOuterR: number;
	screwInnerR: number;
	shadowOffsetX: number;
	shadowOffsetY: number;
}

export interface WallPosterLayout {
	pageWidthMm: number;
	pageHeightMm: number;
	marginXMm: number;
	contentWidthMm: number;
	// Header
	headerTopMm: number;
	davLogoBox: RectMm;
	davSubtitlePos: PointMm;
	davSubtitleBaseFontPt: number;
	davSubtitleMaxWidthMm: number;
	headlineX: number;
	headlineLine1Y: number;
	headlineLine2Y: number;
	headlineFontPt: number;
	dividerY: number;
	dividerGreenEndX: number;
	dividerEndX: number;
	leadLineY: number;
	// Hero panel & miniature A6 route sign
	heroBox: RectMm;
	signOriginX: number;
	signOriginY: number;
	signScale: number;
	signWidthMm: number;
	signHeightMm: number;
	signLayout: RouteSignLayout;
	eddingEinstieg: ArtworkPlacement;
	eddingSchrauber: ArtworkPlacement;
	eddingSchwierigkeit: ArtworkPlacement;
	climbingHold: ClimbingHoldGeometry;
	// Hero callouts & anchors
	calloutX: number;
	calloutWidthMm: number;
	calloutBadgeRadiusMm: number;
	calloutTextX: number;
	calloutTextWidthMm: number;
	calloutYTops: readonly [number, number, number, number];
	/** Staggered vertical elbow X positions (one per callout) guaranteeing planar, zero-overlap routing across 15..50 mm hold clearance. */
	pointerMidXs: readonly [number, number, number, number];
	tagNumberAnchor: PointMm;
	middleRowAnchor: PointMm;
	qrCardAnchor: PointMm;
	schwierigkeitBottomAnchor: PointMm;
	schwierigkeitDropY: number;
	// 3-step section
	stepsTitleY: number;
	cardsY: number;
	cardsHeightMm: number;
	cardGapMm: number;
	cardWidthMm: number;
	// Bottom two-column strip
	bottomY: number;
	bottomHeightMm: number;
	bottomGapMm: number;
	medianCardBox: RectMm;
	medianGraphicBox: RectMm;
	medianTileCenterY: number;
	medianTileWidthMm: number;
	medianTileGapMm: number;
	medianTilesStartX: number;
	privacyCardBox: RectMm;
	startQrCardBox: RectMm;
	startQrDrawRect: RectMm;
	startQrSplitY: number;
	privacyTextX: number;
	privacyTextWidthMm: number;
}

function roundCoord(v: number): string {
	return Number(v.toFixed(2)).toString();
}

function fitArtworkInBox(
	artwork: VectorHandwritingArtwork,
	boxX: number,
	boxY: number,
	boxW: number,
	boxH: number,
	maxWFraction: number,
	maxHFraction: number
): ArtworkPlacement {
	const availW = boxW * maxWFraction;
	const availH = boxH * maxHFraction;
	const scale = Math.min(availW / artwork.width, availH / artwork.height);
	const drawnW = artwork.width * scale;
	const drawnH = artwork.height * scale;
	return {
		x: Number((boxX + (boxW - drawnW) / 2).toFixed(2)),
		y: Number((boxY + (boxH - drawnH) / 2).toFixed(2)),
		scale,
		artwork
	};
}

function buildClimbingHoldGeometry(
	signOriginX: number,
	signOriginY: number,
	signWidthMm: number,
	signScale: number,
	holdClearanceMm: number
): ClimbingHoldGeometry {
	// Keep the stylized red climbing hold gracefully proportional to the configured hold clearance
	// so it never overlaps the DAV logo even when clearance is reduced to 15 mm.
	const clearanceScaledMm = holdClearanceMm * signScale;
	const holdScale = Math.min(1.0, Math.max(0.55, (clearanceScaledMm - 1.2) / 18.2));
	const holdW = 46 * holdScale;
	const hx = signOriginX + (signWidthMm - holdW) * 0.44;
	const hy = signOriginY - 4.2 * holdScale;
	const px = (dx: number) => roundCoord(hx + dx * holdScale);
	const py = (dy: number) => roundCoord(hy + dy * holdScale);

	const bodyPath =
		`M ${px(4.5)} ${py(1.8)} ` +
		`C ${px(14.5)} ${py(-1.2)} ${px(31.5)} ${py(-1.0)} ${px(40.5)} ${py(2.6)} ` +
		`C ${px(45.8)} ${py(4.8)} ${px(46.2)} ${py(10.6)} ${px(41.2)} ${py(14.2)} ` +
		`C ${px(35.5)} ${py(18.2)} ${px(27.0)} ${py(21.6)} ${px(18.8)} ${py(21.8)} ` +
		`C ${px(11.2)} ${py(22.0)} ${px(4.0)} ${py(16.8)} ${px(0.8)} ${py(11.2)} ` +
		`C ${px(-1.4)} ${py(7.2)} ${px(0.6)} ${py(3.0)} ${px(4.5)} ${py(1.8)} Z`;

	const ridgePath =
		`M ${px(7.8)} ${py(14.8)} ` +
		`C ${px(15.0)} ${py(18.8)} ${px(27.5)} ${py(17.8)} ${px(37.5)} ${py(11.8)}`;

	return {
		bodyPath,
		ridgePath,
		mainBolt: {
			x: Number((hx + 21.5 * holdScale).toFixed(2)),
			y: Number((hy + 8.4 * holdScale).toFixed(2))
		},
		mainBoltOuterR: Number((3.1 * holdScale).toFixed(2)),
		mainBoltMidR: Number((2.05 * holdScale).toFixed(2)),
		mainBoltInnerR: Number((1.0 * holdScale).toFixed(2)),
		screw: {
			x: Number((hx + 33.2 * holdScale).toFixed(2)),
			y: Number((hy + 10.2 * holdScale).toFixed(2))
		},
		screwOuterR: Number((1.35 * holdScale).toFixed(2)),
		screwInnerR: Number((0.65 * holdScale).toFixed(2)),
		shadowOffsetX: Number((0.8 * holdScale).toFixed(2)),
		shadowOffsetY: Number((1.4 * holdScale).toFixed(2))
	};
}

/**
 * Single source of truth for all DIN A4 wall poster coordinates (in top-down millimeters).
 * Shared identically between WallPosterSvg.svelte and wall-poster-pdf.ts.
 */
export function computeWallPosterLayout(
	holdClearanceMm: number = DEFAULT_HOLD_CLEARANCE_MM
): WallPosterLayout {
	const safeClearance = clampHoldClearanceMm(holdClearanceMm);
	const marginX = 12;
	const contentW = A4_WIDTH_MM - marginX * 2; // 186 mm

	// Band 1: Header
	const headerTop = 11;
	const davLogoW = 43.0;
	const davScale = davLogoW / OFFICIAL_DAV_LOGO.cropWidth;
	const davFullH = Number((OFFICIAL_DAV_LOGO.fullHeight * davScale).toFixed(2));
	const wordmarkCapHeightMm = OFFICIAL_DAV_LOGO.wordmarkCapHeight * davScale;
	const wordmarkBaselineMm = headerTop + OFFICIAL_DAV_LOGO.wordmarkBaselineOffset * davScale;
	const davSubtitleBaseFontPt = Number(((wordmarkCapHeightMm * MM_TO_PT) / 0.688).toFixed(2));
	const davSubtitleBaselineY = Number(
		(wordmarkBaselineMm + wordmarkCapHeightMm * 1.466).toFixed(2)
	);
	const davSubtitleOpticalOffsetMm = davSubtitleBaseFontPt * PT_TO_MM * 0.078;

	const davLogoBox: RectMm = { x: marginX, y: headerTop, w: davLogoW, h: davFullH };
	const davSubtitlePos: PointMm = {
		x: Number((marginX - davSubtitleOpticalOffsetMm).toFixed(2)),
		y: davSubtitleBaselineY
	};
	const davSubtitleMaxWidthMm = 47.0;

	const headlineX = marginX + davLogoW + 7.5; // 62.5 mm
	const headlineFontPt = 28.0;
	const headlineLine1Y = headerTop + 11.4;
	const headlineLine2Y = headerTop + 22.5;

	const dividerY = 38.0;
	const leadLineY = 43.6;

	// Band 2: Hero anatomy panel + miniature A6 route sign
	const heroY = 48.5;
	const heroH = 117.5;
	const heroBox: RectMm = { x: marginX, y: heroY, w: contentW, h: heroH, rx: 4.0 };

	const signScale = 0.68;
	const signOriginX = marginX + 6.0; // 18 mm
	const signOriginY = heroY + 7.2; // 55.7 mm
	const signWidthMm = Number((A6_WIDTH_MM * signScale).toFixed(2)); // 71.4 mm
	const signHeightMm = Number((A6_HEIGHT_MM * signScale).toFixed(2)); // 100.64 mm
	const signLayout = computeRouteSignLayout(safeClearance);

	const tx = (x: number) => signOriginX + x * signScale;
	const ty = (y: number) => signOriginY + y * signScale;
	const ts = (v: number) => v * signScale;

	// Position realistic large Caveat-Bold vector Edding samples inside the writable white boxes
	// (strictly below the printed field label header strip!)
	const labelStripMm = 7.4;
	const eddingEinstieg = fitArtworkInBox(
		EDDING_SAMPLE_EINSTIEG,
		tx(signLayout.einstiegBox.x + 1.5),
		ty(signLayout.einstiegBox.y + labelStripMm),
		ts(signLayout.einstiegBox.w - 3.0),
		ts(signLayout.einstiegBox.h - labelStripMm - 1.5),
		0.76,
		0.84
	);
	const eddingSchrauber = fitArtworkInBox(
		EDDING_SAMPLE_SCHRAUBER,
		tx(signLayout.schrauberBox.x + 2.5),
		ty(signLayout.schrauberBox.y + labelStripMm),
		ts(signLayout.schrauberBox.w - 5.0),
		ts(signLayout.schrauberBox.h - labelStripMm - 1.5),
		0.78,
		0.86
	);
	const eddingSchwierigkeit = fitArtworkInBox(
		EDDING_SAMPLE_SCHWIERIGKEIT,
		tx(signLayout.schwierigkeitBox.x + 3.0),
		ty(signLayout.schwierigkeitBox.y + labelStripMm + 1.5),
		ts(signLayout.schwierigkeitBox.w - 6.0),
		ts(signLayout.schwierigkeitBox.h - labelStripMm - 3.5),
		0.82,
		0.72
	);

	const climbingHold = buildClimbingHoldGeometry(
		signOriginX,
		signOriginY,
		signWidthMm,
		signScale,
		safeClearance
	);

	const calloutX = 104.0;
	const calloutWidthMm = Number((marginX + contentW - calloutX - 4.0).toFixed(2)); // 90 mm
	const calloutBadgeRadiusMm = 3.7;
	const calloutTextX = Number((calloutX + calloutBadgeRadiusMm * 2 + 2.8).toFixed(2));
	const calloutTextWidthMm = Number((calloutWidthMm - (calloutBadgeRadiusMm * 2 + 2.8)).toFixed(2));
	const calloutYTops = [59.5, 86.5, 109.0, 135.8] as const;
	const pointerBaseMidX = (signOriginX + signWidthMm + calloutX) / 2;
	const pointerMidXs = [
		Number((pointerBaseMidX - 2.3).toFixed(2)),
		Number(pointerBaseMidX.toFixed(2)),
		Number((pointerBaseMidX + 2.3).toFixed(2)),
		Number((pointerBaseMidX + 2.3).toFixed(2))
	] as const;

	const tagNumberAnchor: PointMm = {
		x: Number((tx(signLayout.tagNumberRightX) + 0.8).toFixed(2)),
		y: Number(ty(signLayout.tagNumberCenterY).toFixed(2))
	};
	const middleRowAnchor: PointMm = {
		x: Number(tx(signLayout.schrauberBox.x + signLayout.schrauberBox.w).toFixed(2)),
		y: Number(ty(signLayout.schrauberBox.y + signLayout.schrauberBox.h * 0.5).toFixed(2))
	};
	const qrCardAnchor: PointMm = {
		x: Number(tx(signLayout.qrCard.x + signLayout.qrCard.w).toFixed(2)),
		y: Number(ty(signLayout.qrCard.y + signLayout.qrCard.h * 0.42).toFixed(2))
	};
	const schwierigkeitBottomAnchor: PointMm = {
		x: Number(tx(signLayout.schwierigkeitBox.x + signLayout.schwierigkeitBox.w * 0.5).toFixed(2)),
		y: Number(ty(signLayout.schwierigkeitBox.y + signLayout.schwierigkeitBox.h).toFixed(2))
	};
	const schwierigkeitDropY = Number((signOriginY + signHeightMm + 4.4).toFixed(2));

	// Band 3: 3-step cards
	const stepsTitleY = 176.2;
	const cardsY = 180.0;
	const cardsHeightMm = 45.5;
	const cardGapMm = 4.0;
	const cardWidthMm = Number(((contentW - cardGapMm * 2) / 3).toFixed(2));

	// Band 4: Bottom strip
	const bottomY = 230.0;
	const bottomHeightMm = 56.0;
	const bottomGapMm = 4.0;
	const medianCardW = 104.0;
	const privacyCardW = contentW - medianCardW - bottomGapMm; // 78 mm

	const medianCardBox: RectMm = {
		x: marginX,
		y: bottomY,
		w: medianCardW,
		h: bottomHeightMm,
		rx: 3.4
	};
	const medianGraphicBox: RectMm = {
		x: marginX + 4.0,
		y: bottomY + 16.4,
		w: medianCardW - 8.0,
		h: 26.6,
		rx: 2.4
	};
	const medianTileCenterY = Number((medianGraphicBox.y + 12.2).toFixed(2));
	const medianTileWidthMm = 15.2;
	const medianTileGapMm = 3.2;
	const totalTilesW = medianTileWidthMm * 5 + medianTileGapMm * 4;
	const medianTilesStartX = Number(
		(medianGraphicBox.x + (medianGraphicBox.w - totalTilesW) / 2).toFixed(2)
	);

	const privacyX = marginX + medianCardW + bottomGapMm;
	const privacyCardBox: RectMm = {
		x: privacyX,
		y: bottomY,
		w: privacyCardW,
		h: bottomHeightMm,
		rx: 3.4
	};
	const startQrW = 26.8;
	const startQrH = 38.6;
	const startQrX = Number((privacyX + privacyCardW - startQrW - 3.6).toFixed(2));
	const startQrY = Number((bottomY + 13.0).toFixed(2));
	const startQrCardBox: RectMm = {
		x: startQrX,
		y: startQrY,
		w: startQrW,
		h: startQrH,
		rx: 2.4
	};
	const startQrDrawSize = 23.4;
	const startQrDrawRect: RectMm = {
		x: Number((startQrX + (startQrW - startQrDrawSize) / 2).toFixed(2)),
		y: Number((startQrY + 1.7).toFixed(2)),
		w: startQrDrawSize,
		h: startQrDrawSize
	};
	const startQrSplitY = Number((startQrY + 26.8).toFixed(2));
	const privacyTextX = privacyX + 4.0;
	const privacyTextWidthMm = Number((startQrX - privacyTextX - 2.8).toFixed(2));

	return {
		pageWidthMm: A4_WIDTH_MM,
		pageHeightMm: A4_HEIGHT_MM,
		marginXMm: marginX,
		contentWidthMm: contentW,
		headerTopMm: headerTop,
		davLogoBox,
		davSubtitlePos,
		davSubtitleBaseFontPt,
		davSubtitleMaxWidthMm,
		headlineX,
		headlineLine1Y,
		headlineLine2Y,
		headlineFontPt,
		dividerY,
		dividerGreenEndX: Number((marginX + davLogoW).toFixed(2)),
		dividerEndX: Number((marginX + contentW).toFixed(2)),
		leadLineY,
		heroBox,
		signOriginX,
		signOriginY,
		signScale,
		signWidthMm,
		signHeightMm,
		signLayout,
		eddingEinstieg,
		eddingSchrauber,
		eddingSchwierigkeit,
		climbingHold,
		calloutX,
		calloutWidthMm,
		calloutBadgeRadiusMm,
		calloutTextX,
		calloutTextWidthMm,
		calloutYTops,
		pointerMidXs,
		tagNumberAnchor,
		middleRowAnchor,
		qrCardAnchor,
		schwierigkeitBottomAnchor,
		schwierigkeitDropY,
		stepsTitleY,
		cardsY,
		cardsHeightMm,
		cardGapMm,
		cardWidthMm,
		bottomY,
		bottomHeightMm,
		bottomGapMm,
		medianCardBox,
		medianGraphicBox,
		medianTileCenterY,
		medianTileWidthMm,
		medianTileGapMm,
		medianTilesStartX,
		privacyCardBox,
		startQrCardBox,
		startQrDrawRect,
		startQrSplitY,
		privacyTextX,
		privacyTextWidthMm
	};
}
