import fontkit from '@pdf-lib/fontkit';
import { LineCapStyle, PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import firaSansCondensedRegularDataUrl from '#lib/assets/fonts/FiraSansCondensed-Regular.ttf?inline';
import jetBrainsMonoExtraBoldDataUrl from '#lib/assets/fonts/JetBrainsMono-ExtraBold.ttf?inline';
import plusJakartaBoldDataUrl from '#lib/assets/fonts/PlusJakartaSans-Bold.ttf?inline';
import plusJakartaExtraBoldDataUrl from '#lib/assets/fonts/PlusJakartaSans-ExtraBold.ttf?inline';
import plusJakartaMediumDataUrl from '#lib/assets/fonts/PlusJakartaSans-Medium.ttf?inline';
import { OFFICIAL_DAV_LOGO } from './dav-logo.js';
import { buildTagUrl, formatTagDisplayNumber, generateQrMatrix } from './qr.js';
import {
	buildBottomRoundedRectPath,
	buildRoundedRectPath,
	buildTopRoundedRectPath,
	clampHoldClearanceMm,
	DEFAULT_HOLD_CLEARANCE_MM,
	DEFAULT_ROUTE_SIGN_CAPTION,
	getTagNumberBaselineY,
	getTagNumberFontSizePt,
	MM_TO_PT,
	PT_TO_MM,
	splitSignCaptionLines,
	type RouteSignColor
} from './route-sign.js';
import { sanitizePdfText } from './route-sign-pdf.js';
import {
	A4_HEIGHT_MM,
	A4_WIDTH_MM,
	buildWallPosterCopy,
	clampSampleTagId,
	computeWallPosterLayout,
	DEFAULT_POSTER_SAMPLE_TAG_ID,
	formatPosterDisplayUrl,
	parseRichSegments,
	WALL_POSTER_COLORS,
	WALL_POSTER_MEDIAN_SAMPLES
} from './wall-poster.js';

export interface GenerateWallPosterPdfOptions {
	baseUrl: string;
	sectionSubtitle: string;
	sampleTagId?: number;
	maxTagId?: number;
	caption?: string;
	holdClearanceMm?: number;
	memberIdDigits?: number;
	sessionTtlDays?: number;
	minConfidenceVotes?: number;
}

function decodeBase64DataUrl(dataUrl: string): Uint8Array {
	const commaIndex = dataUrl.indexOf(',');
	const base64 = commaIndex >= 0 ? dataUrl.slice(commaIndex + 1) : dataUrl;
	const binary = atob(base64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

let cachedPosterFonts: {
	davSection: Uint8Array;
	medium: Uint8Array;
	bold: Uint8Array;
	extraBold: Uint8Array;
	monoExtraBold: Uint8Array;
} | null = null;

function getPosterFontBytes() {
	if (!cachedPosterFonts) {
		cachedPosterFonts = {
			davSection: decodeBase64DataUrl(firaSansCondensedRegularDataUrl),
			medium: decodeBase64DataUrl(plusJakartaMediumDataUrl),
			bold: decodeBase64DataUrl(plusJakartaBoldDataUrl),
			extraBold: decodeBase64DataUrl(plusJakartaExtraBoldDataUrl),
			monoExtraBold: decodeBase64DataUrl(jetBrainsMonoExtraBoldDataUrl)
		};
	}
	return cachedPosterFonts;
}

function toPdfColor(color: RouteSignColor) {
	return rgb(color.rgb[0], color.rgb[1], color.rgb[2]);
}

function fitFontSizePt(
	font: PDFFont,
	text: string,
	preferredPt: number,
	minPt: number,
	maxWidthPt: number
): number {
	if (!text) return preferredPt;
	const width = font.widthOfTextAtSize(text, preferredPt);
	if (width <= maxWidthPt || width === 0) return preferredPt;
	return Math.max(minPt, preferredPt * (maxWidthPt / width));
}

function fitOrTruncateText(
	font: PDFFont,
	text: string,
	preferredPt: number,
	minPt: number,
	maxWidthPt: number
): { text: string; sizePt: number } {
	if (!text) return { text: '', sizePt: preferredPt };
	const sizePt = fitFontSizePt(font, text, preferredPt, minPt, maxWidthPt);
	if (font.widthOfTextAtSize(text, sizePt) <= maxWidthPt) {
		return { text, sizePt };
	}
	const ellipsis = '…';
	let end = text.length - 1;
	while (
		end > 1 &&
		font.widthOfTextAtSize(`${text.slice(0, end)}${ellipsis}`, sizePt) > maxWidthPt
	) {
		end--;
	}
	return { text: `${text.slice(0, Math.max(1, end))}${ellipsis}`, sizePt };
}

interface RichWordToken {
	text: string;
	isSpace: boolean;
	bold: boolean;
}

function drawRichParagraph(
	page: PDFPage,
	mmY: (yMm: number) => number,
	text: string,
	xMm: number,
	startYMm: number,
	maxWidthMm: number,
	sizePt: number,
	lineHeightMm: number,
	fontRegular: PDFFont,
	fontBold: PDFFont,
	colorRegular: ReturnType<typeof rgb>,
	colorBold: ReturnType<typeof rgb>
): { endYMm: number; lineCount: number } {
	const safe = sanitizePdfText(text);
	if (!safe) return { endYMm: startYMm, lineCount: 0 };

	const maxWidthPt = maxWidthMm * MM_TO_PT;
	const segments = parseRichSegments(safe);
	const tokens: RichWordToken[] = [];
	for (const seg of segments) {
		const parts = seg.text.split(/(\s+)/);
		for (const p of parts) {
			if (!p) continue;
			tokens.push({ text: p, isSpace: /^\s+$/.test(p), bold: seg.bold });
		}
	}

	const lines: RichWordToken[][] = [];
	let currentLine: RichWordToken[] = [];
	let currentWidth = 0;

	for (const tok of tokens) {
		const font = tok.bold ? fontBold : fontRegular;
		const w = font.widthOfTextAtSize(tok.text, sizePt);
		if (tok.isSpace && currentLine.length === 0) continue;
		if (!tok.isSpace && currentWidth + w > maxWidthPt && currentLine.length > 0) {
			while (currentLine.length > 0 && currentLine[currentLine.length - 1].isSpace) {
				currentLine.pop();
			}
			lines.push(currentLine);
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
		lines.push(currentLine);
	}

	let yMm = startYMm;
	for (const line of lines) {
		let curXPt = xMm * MM_TO_PT;
		for (const tok of line) {
			const font = tok.bold ? fontBold : fontRegular;
			page.drawText(tok.text, {
				x: curXPt,
				y: mmY(yMm),
				size: sizePt,
				font,
				color: tok.bold ? colorBold : colorRegular
			});
			curXPt += font.widthOfTextAtSize(tok.text, sizePt);
		}
		yMm += lineHeightMm;
	}
	return { endYMm: yMm, lineCount: lines.length };
}

function drawCenteredText(
	page: PDFPage,
	mmY: (yMm: number) => number,
	font: PDFFont,
	text: string,
	centerXMm: number,
	baselineYMm: number,
	sizePt: number,
	color: ReturnType<typeof rgb>,
	maxWidthMm?: number,
	minPt: number = 4.0
): void {
	const safe = sanitizePdfText(text);
	if (!safe) return;
	const fitted = maxWidthMm
		? fitFontSizePt(font, safe, sizePt, minPt, maxWidthMm * MM_TO_PT)
		: sizePt;
	const widthPt = font.widthOfTextAtSize(safe, fitted);
	page.drawText(safe, {
		x: centerXMm * MM_TO_PT - widthPt / 2,
		y: mmY(baselineYMm),
		size: fitted,
		font,
		color
	});
}

/**
 * Generates a print-ready DIN A4 portrait vector PDF (210 × 297 mm) explaining the climbing wall's
 * route signs, 3-step crowd-grading workflow, Median statistics, and Zero-PII privacy — with exact
 * 1:1 visual parity to WallPosterSvg.svelte and both scannable Error-Correction-H QR codes.
 */
export async function generateWallPosterPdf(
	options: GenerateWallPosterPdfOptions
): Promise<Uint8Array> {
	const cleanBaseUrl = options.baseUrl.trim().replace(/\/+$/, '');
	if (!cleanBaseUrl) {
		throw new Error('Basis-URL ist erforderlich.');
	}

	const pageWidthPt = A4_WIDTH_MM * MM_TO_PT;
	const pageHeightPt = A4_HEIGHT_MM * MM_TO_PT;
	const mmY = (yMm: number) => pageHeightPt - yMm * MM_TO_PT;

	const clearanceMm = clampHoldClearanceMm(options.holdClearanceMm ?? DEFAULT_HOLD_CLEARANCE_MM);
	const sampleTagId = clampSampleTagId(
		options.sampleTagId ?? DEFAULT_POSTER_SAMPLE_TAG_ID,
		options.maxTagId ?? Math.max(150, options.sampleTagId ?? DEFAULT_POSTER_SAMPLE_TAG_ID)
	);
	const displayNumber = formatTagDisplayNumber(sampleTagId);
	const sectionSubtitle = sanitizePdfText(options.sectionSubtitle).trim();
	const captionRaw = options.caption !== undefined ? options.caption : DEFAULT_ROUTE_SIGN_CAPTION;
	const captionLines = splitSignCaptionLines(sanitizePdfText(captionRaw));
	const displayHost = sanitizePdfText(formatPosterDisplayUrl(cleanBaseUrl));
	const routeTagUrl = buildTagUrl(cleanBaseUrl, sampleTagId);

	const layout = computeWallPosterLayout(clearanceMm);
	const copy = buildWallPosterCopy({
		sampleTagId,
		memberIdDigits: options.memberIdDigits,
		sessionTtlDays: options.sessionTtlDays,
		minConfidenceVotes: options.minConfidenceVotes
	});

	const pdfDoc = await PDFDocument.create();
	pdfDoc.registerFontkit(fontkit);
	pdfDoc.setTitle('Anleitung Routenschilder (DIN A4)');
	pdfDoc.setAuthor(
		sectionSubtitle ? `Deutscher Alpenverein ${sectionSubtitle}` : 'Deutscher Alpenverein'
	);
	pdfDoc.setSubject('Druckfertiger DIN A4 Aushang – Anleitung für Routenschilder & Crowd-Grader');
	pdfDoc.setCreator('DAV Crowd Grader');

	const fontBytes = getPosterFontBytes();
	// FiraSansCondensed-Regular.ttf is already Latin+German subsetted; disable fontkit subsetting
	// to avoid known glyph drops on Fira Sans tables, and skip embedding when subtitle is cleared.
	const fontDavSection = sectionSubtitle
		? await pdfDoc.embedFont(fontBytes.davSection, { subset: false })
		: null;
	const fontMedium = await pdfDoc.embedFont(fontBytes.medium, { subset: true });
	const fontBold = await pdfDoc.embedFont(fontBytes.bold, { subset: true });
	const fontExtraBold = await pdfDoc.embedFont(fontBytes.extraBold, { subset: true });
	const fontMonoExtraBold = await pdfDoc.embedFont(fontBytes.monoExtraBold, { subset: true });

	const c = {
		white: toPdfColor(WALL_POSTER_COLORS.white),
		black: toPdfColor(WALL_POSTER_COLORS.black),
		davGreen: toPdfColor(WALL_POSTER_COLORS.davGreen),
		forest: toPdfColor(WALL_POSTER_COLORS.forest),
		inkPrimary: toPdfColor(WALL_POSTER_COLORS.inkPrimary),
		inkBody: toPdfColor(WALL_POSTER_COLORS.inkBody),
		inkMuted: toPdfColor(WALL_POSTER_COLORS.inkMuted),
		panelBg: toPdfColor(WALL_POSTER_COLORS.panelBg),
		pillBg: toPdfColor(WALL_POSTER_COLORS.pillBg),
		qrFooterFill: toPdfColor(WALL_POSTER_COLORS.qrFooterFill),
		borderLight: toPdfColor(WALL_POSTER_COLORS.borderLight),
		borderMid: toPdfColor(WALL_POSTER_COLORS.borderMid),
		fieldBorder: toPdfColor(WALL_POSTER_COLORS.fieldBorder),
		dividerMuted: toPdfColor(WALL_POSTER_COLORS.dividerMuted),
		shadowSoft: toPdfColor(WALL_POSTER_COLORS.shadowSoft),
		holdRed: toPdfColor(WALL_POSTER_COLORS.holdRed),
		holdHighlight: toPdfColor(WALL_POSTER_COLORS.holdHighlight),
		holdBoltDark: toPdfColor(WALL_POSTER_COLORS.holdBoltDark),
		holdBoltSteel: toPdfColor(WALL_POSTER_COLORS.holdBoltSteel),
		eddingGreen: toPdfColor(WALL_POSTER_COLORS.eddingGreen),
		eddingInk: toPdfColor(WALL_POSTER_COLORS.eddingInk),
		amberFill: toPdfColor(WALL_POSTER_COLORS.amberFill),
		amberBorder: toPdfColor(WALL_POSTER_COLORS.amberBorder),
		amberText: toPdfColor(WALL_POSTER_COLORS.amberText)
	};

	const page = pdfDoc.addPage([pageWidthPt, pageHeightPt]);

	const drawRoundedRect = (
		x: number,
		y: number,
		w: number,
		h: number,
		r: number,
		opts: {
			fill?: ReturnType<typeof rgb>;
			stroke?: ReturnType<typeof rgb>;
			strokeWidthMm?: number;
			dashMm?: number[];
		} = {}
	) => {
		page.drawSvgPath(buildRoundedRectPath(x, y, w, h, r), {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			color: opts.fill,
			borderColor: opts.stroke,
			borderWidth: opts.strokeWidthMm,
			borderDashArray: opts.dashMm
		});
	};

	const drawPill = (
		text: string,
		xMm: number,
		yMm: number,
		hMm: number,
		sizePt: number,
		bgColor: ReturnType<typeof rgb>,
		textColor: ReturnType<typeof rgb>,
		padXMm: number = 2.4
	) => {
		const textWMm = fontBold.widthOfTextAtSize(text, sizePt) * PT_TO_MM;
		const wMm = textWMm + padXMm * 2;
		drawRoundedRect(xMm, yMm, wMm, hMm, hMm / 2, { fill: bgColor });
		const capMm = sizePt * PT_TO_MM * 0.7;
		page.drawText(text, {
			x: (xMm + padXMm) * MM_TO_PT,
			y: mmY(yMm + hMm / 2 + capMm / 2 - 0.12),
			size: sizePt,
			font: fontBold,
			color: textColor
		});
		return wMm;
	};

	const drawNumberBadge = (
		numStr: string,
		cxMm: number,
		cyMm: number,
		radiusMm: number,
		bgColor: ReturnType<typeof rgb>
	) => {
		page.drawCircle({
			x: cxMm * MM_TO_PT,
			y: mmY(cyMm),
			size: radiusMm * MM_TO_PT,
			color: bgColor
		});
		const sizePt = radiusMm * 2 * MM_TO_PT * 0.56;
		const capMm = sizePt * PT_TO_MM * 0.72;
		drawCenteredText(
			page,
			mmY,
			fontExtraBold,
			numStr,
			cxMm,
			cyMm + capMm / 2 - 0.08,
			sizePt,
			c.white
		);
	};

	// =========================================================================
	// BAND 1: HEADER
	// =========================================================================
	const headerDavScalePt = (layout.davLogoBox.w * MM_TO_PT) / OFFICIAL_DAV_LOGO.cropWidth;
	const headerDavOriginXPt =
		layout.davLogoBox.x * MM_TO_PT - OFFICIAL_DAV_LOGO.cropX * headerDavScalePt;
	const headerDavOriginYPt =
		pageHeightPt - layout.davLogoBox.y * MM_TO_PT + OFFICIAL_DAV_LOGO.cropY * headerDavScalePt;

	page.drawSvgPath(OFFICIAL_DAV_LOGO.emblemPath, {
		x: headerDavOriginXPt,
		y: headerDavOriginYPt,
		scale: headerDavScalePt,
		color: c.davGreen
	});
	page.drawSvgPath(OFFICIAL_DAV_LOGO.wordmarkPath, {
		x: headerDavOriginXPt,
		y: headerDavOriginYPt,
		scale: headerDavScalePt,
		color: c.black
	});

	if (sectionSubtitle && fontDavSection) {
		const headerSubPt = fitFontSizePt(
			fontDavSection,
			sectionSubtitle,
			layout.davSubtitleBaseFontPt,
			7.5,
			layout.davSubtitleMaxWidthMm * MM_TO_PT
		);
		page.drawText(sectionSubtitle, {
			x: layout.davSubtitlePos.x * MM_TO_PT,
			y: mmY(layout.davSubtitlePos.y),
			size: headerSubPt,
			font: fontDavSection,
			color: c.black
		});
	}

	page.drawText(copy.headlineLine1, {
		x: layout.headlineX * MM_TO_PT,
		y: mmY(layout.headlineLine1Y),
		size: layout.headlineFontPt,
		font: fontExtraBold,
		color: c.inkPrimary
	});
	page.drawText(copy.headlineLine2, {
		x: layout.headlineX * MM_TO_PT,
		y: mmY(layout.headlineLine2Y),
		size: layout.headlineFontPt,
		font: fontExtraBold,
		color: c.forest
	});

	// Signature two-tone DAV divider (green width matches DAV logo width)
	page.drawLine({
		start: { x: layout.marginXMm * MM_TO_PT, y: mmY(layout.dividerY) },
		end: { x: layout.dividerGreenEndX * MM_TO_PT, y: mmY(layout.dividerY) },
		thickness: 1.15 * MM_TO_PT,
		color: c.davGreen
	});
	page.drawLine({
		start: { x: layout.dividerGreenEndX * MM_TO_PT, y: mmY(layout.dividerY) },
		end: { x: layout.dividerEndX * MM_TO_PT, y: mmY(layout.dividerY) },
		thickness: 0.45 * MM_TO_PT,
		color: c.dividerMuted
	});

	drawRichParagraph(
		page,
		mmY,
		copy.leadLine,
		layout.marginXMm,
		layout.leadLineY,
		layout.contentWidthMm,
		10.8,
		4.6,
		fontMedium,
		fontBold,
		c.inkBody,
		c.inkPrimary
	);

	// =========================================================================
	// BAND 2: HERO ANATOMY — ANNOTATED MINIATURE A6 ROUTE SIGN
	// =========================================================================
	drawRoundedRect(
		layout.heroBox.x,
		layout.heroBox.y,
		layout.heroBox.w,
		layout.heroBox.h,
		layout.heroBox.rx ?? 4.0,
		{ fill: c.panelBg, stroke: c.borderLight, strokeWidthMm: 0.45 }
	);

	// Miniature A6 route sign drop shadow + white sheet
	const s = layout.signScale;
	const tx = (x: number) => layout.signOriginX + x * s;
	const ty = (y: number) => layout.signOriginY + y * s;
	const ts = (v: number) => v * s;
	const sl = layout.signLayout;

	drawRoundedRect(
		layout.signOriginX + 1.4,
		layout.signOriginY + 1.6,
		layout.signWidthMm,
		layout.signHeightMm,
		2.2,
		{ fill: c.shadowSoft }
	);
	drawRoundedRect(
		layout.signOriginX,
		layout.signOriginY,
		layout.signWidthMm,
		layout.signHeightMm,
		2.0,
		{ fill: c.white, stroke: c.borderMid, strokeWidthMm: 0.38 }
	);

	// Miniature sign: Official DAV Logo + Subtitle
	const miniDavScalePt = (ts(sl.davLogoBox.w) * MM_TO_PT) / OFFICIAL_DAV_LOGO.cropWidth;
	const miniDavOriginXPt =
		tx(sl.davLogoBox.x) * MM_TO_PT - OFFICIAL_DAV_LOGO.cropX * miniDavScalePt;
	const miniDavOriginYPt =
		pageHeightPt - ty(sl.davLogoBox.y) * MM_TO_PT + OFFICIAL_DAV_LOGO.cropY * miniDavScalePt;

	page.drawSvgPath(OFFICIAL_DAV_LOGO.emblemPath, {
		x: miniDavOriginXPt,
		y: miniDavOriginYPt,
		scale: miniDavScalePt,
		color: c.davGreen
	});
	page.drawSvgPath(OFFICIAL_DAV_LOGO.wordmarkPath, {
		x: miniDavOriginXPt,
		y: miniDavOriginYPt,
		scale: miniDavScalePt,
		color: c.black
	});
	if (sectionSubtitle && fontDavSection) {
		const miniSubPt = fitFontSizePt(
			fontDavSection,
			sectionSubtitle,
			sl.davSubtitleBaseFontPt * s,
			4.6,
			ts(sl.davSubtitleMaxWidthMm) * MM_TO_PT
		);
		page.drawText(sectionSubtitle, {
			x: tx(sl.davSubtitlePos.x) * MM_TO_PT,
			y: mmY(ty(sl.davSubtitlePos.y)),
			size: miniSubPt,
			font: fontDavSection,
			color: c.black
		});
	}

	// Miniature sign: Giant naked tag number
	const miniTagFontPt = fitFontSizePt(
		fontMonoExtraBold,
		displayNumber,
		getTagNumberFontSizePt(displayNumber) * s,
		14,
		ts(sl.tagNumberMaxWidthMm) * MM_TO_PT
	);
	const miniTagWidthPt = fontMonoExtraBold.widthOfTextAtSize(displayNumber, miniTagFontPt);
	const miniTagBaseY = getTagNumberBaselineY(ty(sl.tagNumberCenterY), miniTagFontPt);
	page.drawText(displayNumber, {
		x: tx(sl.tagNumberRightX) * MM_TO_PT - miniTagWidthPt,
		y: mmY(miniTagBaseY),
		size: miniTagFontPt,
		font: fontMonoExtraBold,
		color: c.inkPrimary
	});

	// Miniature sign: Two-tone divider
	page.drawLine({
		start: { x: tx(sl.marginXMm) * MM_TO_PT, y: mmY(ty(sl.dividerY)) },
		end: { x: tx(sl.dividerGreenEndX) * MM_TO_PT, y: mmY(ty(sl.dividerY)) },
		thickness: ts(0.85) * MM_TO_PT,
		color: c.davGreen
	});
	page.drawLine({
		start: { x: tx(sl.dividerGreenEndX) * MM_TO_PT, y: mmY(ty(sl.dividerY)) },
		end: { x: tx(sl.dividerEndX) * MM_TO_PT, y: mmY(ty(sl.dividerY)) },
		thickness: ts(0.4) * MM_TO_PT,
		color: c.dividerMuted
	});

	// Miniature sign: Einstieg & Schrauber boxes
	drawRoundedRect(
		tx(sl.einstiegBox.x),
		ty(sl.einstiegBox.y),
		ts(sl.einstiegBox.w),
		ts(sl.einstiegBox.h),
		ts(sl.einstiegBox.rx ?? 2.4),
		{ fill: c.white, stroke: c.fieldBorder, strokeWidthMm: ts(0.5) }
	);
	drawRoundedRect(
		tx(sl.einstiegAccent.x),
		ty(sl.einstiegAccent.y),
		ts(sl.einstiegAccent.w),
		ts(sl.einstiegAccent.h),
		ts(sl.einstiegAccent.rx ?? 0.62),
		{ fill: c.davGreen }
	);
	page.drawText('EINSTIEG', {
		x: tx(sl.einstiegLabelPos.x) * MM_TO_PT,
		y: mmY(ty(sl.einstiegLabelPos.y)),
		size: 8.8 * s,
		font: fontBold,
		color: c.inkPrimary
	});

	drawRoundedRect(
		tx(sl.schrauberBox.x),
		ty(sl.schrauberBox.y),
		ts(sl.schrauberBox.w),
		ts(sl.schrauberBox.h),
		ts(sl.schrauberBox.rx ?? 2.4),
		{ fill: c.white, stroke: c.fieldBorder, strokeWidthMm: ts(0.5) }
	);
	drawRoundedRect(
		tx(sl.schrauberAccent.x),
		ty(sl.schrauberAccent.y),
		ts(sl.schrauberAccent.w),
		ts(sl.schrauberAccent.h),
		ts(sl.schrauberAccent.rx ?? 0.62),
		{ fill: c.davGreen }
	);
	page.drawText('SCHRAUBER', {
		x: tx(sl.schrauberLabelPos.x) * MM_TO_PT,
		y: mmY(ty(sl.schrauberLabelPos.y)),
		size: 8.8 * s,
		font: fontBold,
		color: c.inkPrimary
	});

	// Miniature sign: Schwierigkeit (UIAA) box
	drawRoundedRect(
		tx(sl.schwierigkeitBox.x),
		ty(sl.schwierigkeitBox.y),
		ts(sl.schwierigkeitBox.w),
		ts(sl.schwierigkeitBox.h),
		ts(sl.schwierigkeitBox.rx ?? 2.6),
		{ fill: c.white, stroke: c.forest, strokeWidthMm: ts(0.5) }
	);
	drawRoundedRect(
		tx(sl.schwierigkeitAccent.x),
		ty(sl.schwierigkeitAccent.y),
		ts(sl.schwierigkeitAccent.w),
		ts(sl.schwierigkeitAccent.h),
		ts(sl.schwierigkeitAccent.rx ?? 0.62),
		{ fill: c.forest }
	);
	page.drawText('SCHWIERIGKEIT (UIAA)', {
		x: tx(sl.schwierigkeitLabelPos.x) * MM_TO_PT,
		y: mmY(ty(sl.schwierigkeitLabelPos.y)),
		size: 8.8 * s,
		font: fontBold,
		color: c.inkPrimary
	});

	// Miniature sign: Realistic large handwritten vector Edding samples ("4", "Lena", "6+")
	page.drawSvgPath(layout.eddingEinstieg.artwork.path, {
		x: layout.eddingEinstieg.x * MM_TO_PT,
		y: mmY(layout.eddingEinstieg.y),
		scale: layout.eddingEinstieg.scale * MM_TO_PT,
		color: c.eddingGreen
	});
	page.drawSvgPath(layout.eddingSchrauber.artwork.path, {
		x: layout.eddingSchrauber.x * MM_TO_PT,
		y: mmY(layout.eddingSchrauber.y),
		scale: layout.eddingSchrauber.scale * MM_TO_PT,
		color: c.eddingInk
	});
	page.drawSvgPath(layout.eddingSchwierigkeit.artwork.path, {
		x: layout.eddingSchwierigkeit.x * MM_TO_PT,
		y: mmY(layout.eddingSchwierigkeit.y),
		scale: layout.eddingSchwierigkeit.scale * MM_TO_PT,
		color: c.eddingInk
	});

	// Miniature sign: Unified QR Card (Error Correction H -> buildTagUrl(baseUrl, sampleTagId))
	page.drawSvgPath(
		buildTopRoundedRectPath(
			tx(sl.qrCard.x),
			ty(sl.qrCard.y),
			ts(sl.qrCard.w),
			ts(sl.qrSplitY - sl.qrCard.y),
			ts(sl.qrCard.rx ?? 2.6)
		),
		{ x: 0, y: pageHeightPt, scale: MM_TO_PT, color: c.white }
	);
	page.drawSvgPath(
		buildBottomRoundedRectPath(
			tx(sl.qrCard.x),
			ty(sl.qrSplitY),
			ts(sl.qrCard.w),
			ts(sl.qrCard.y + sl.qrCard.h - sl.qrSplitY),
			ts(sl.qrCard.rx ?? 2.6)
		),
		{ x: 0, y: pageHeightPt, scale: MM_TO_PT, color: c.qrFooterFill }
	);
	page.drawLine({
		start: { x: tx(sl.qrCard.x) * MM_TO_PT, y: mmY(ty(sl.qrSplitY)) },
		end: { x: tx(sl.qrCard.x + sl.qrCard.w) * MM_TO_PT, y: mmY(ty(sl.qrSplitY)) },
		thickness: ts(0.45) * MM_TO_PT,
		color: c.borderMid
	});
	drawRoundedRect(
		tx(sl.qrCard.x),
		ty(sl.qrCard.y),
		ts(sl.qrCard.w),
		ts(sl.qrCard.h),
		ts(sl.qrCard.rx ?? 2.6),
		{ stroke: c.borderMid, strokeWidthMm: ts(0.5) }
	);

	const routeQrMatrix = generateQrMatrix(routeTagUrl, 3);
	const miniQrSizePt = ts(sl.qrDrawRect.w) * MM_TO_PT;
	const miniQrModPt = miniQrSizePt / routeQrMatrix.viewBoxSize;
	const miniQrOriginXPt = tx(sl.qrDrawRect.x) * MM_TO_PT;
	const miniQrOriginTopYPt = mmY(ty(sl.qrDrawRect.y));

	for (const run of routeQrMatrix.runs) {
		page.drawRectangle({
			x: miniQrOriginXPt + (run.col + routeQrMatrix.quietZone) * miniQrModPt,
			y: miniQrOriginTopYPt - (run.row + routeQrMatrix.quietZone + 1) * miniQrModPt,
			width: run.length * miniQrModPt,
			height: miniQrModPt,
			color: c.black
		});
	}

	const miniCaptionMaxWMm = ts(sl.qrCard.w - 3.6);
	if (captionLines.length === 1) {
		drawCenteredText(
			page,
			mmY,
			fontBold,
			captionLines[0],
			tx(sl.qrCaptionCenterX),
			ty(sl.qrCaptionSingleY),
			8.4 * s,
			c.inkPrimary,
			miniCaptionMaxWMm
		);
	} else if (captionLines.length >= 2) {
		drawCenteredText(
			page,
			mmY,
			fontBold,
			captionLines[0],
			tx(sl.qrCaptionCenterX),
			ty(sl.qrCaptionLine1Y),
			8.4 * s,
			c.inkPrimary,
			miniCaptionMaxWMm
		);
		drawCenteredText(
			page,
			mmY,
			fontBold,
			captionLines[1],
			tx(sl.qrCaptionCenterX),
			ty(sl.qrCaptionLine2Y),
			8.4 * s,
			c.inkPrimary,
			miniCaptionMaxWMm
		);
	}

	// Stylized asymmetric climbing hold overlapping the top hold clearance zone
	const hold = layout.climbingHold;
	page.drawSvgPath(hold.bodyPath, {
		x: hold.shadowOffsetX * MM_TO_PT,
		y: pageHeightPt - hold.shadowOffsetY * MM_TO_PT,
		scale: MM_TO_PT,
		color: c.shadowSoft,
		opacity: 0.9
	});
	page.drawSvgPath(hold.bodyPath, {
		x: 0,
		y: pageHeightPt,
		scale: MM_TO_PT,
		color: c.holdRed
	});
	page.drawSvgPath(hold.ridgePath, {
		x: 0,
		y: pageHeightPt,
		scale: MM_TO_PT,
		borderColor: c.holdHighlight,
		borderWidth: 1.35,
		borderLineCap: LineCapStyle.Round
	});
	page.drawCircle({
		x: hold.mainBolt.x * MM_TO_PT,
		y: mmY(hold.mainBolt.y),
		size: hold.mainBoltOuterR * MM_TO_PT,
		color: c.holdBoltDark
	});
	page.drawCircle({
		x: hold.mainBolt.x * MM_TO_PT,
		y: mmY(hold.mainBolt.y),
		size: hold.mainBoltMidR * MM_TO_PT,
		color: c.holdBoltSteel
	});
	page.drawCircle({
		x: hold.mainBolt.x * MM_TO_PT,
		y: mmY(hold.mainBolt.y),
		size: hold.mainBoltInnerR * MM_TO_PT,
		color: c.holdBoltDark
	});
	page.drawCircle({
		x: hold.screw.x * MM_TO_PT,
		y: mmY(hold.screw.y),
		size: hold.screwOuterR * MM_TO_PT,
		color: c.holdBoltSteel
	});
	page.drawCircle({
		x: hold.screw.x * MM_TO_PT,
		y: mmY(hold.screw.y),
		size: hold.screwInnerR * MM_TO_PT,
		color: c.holdBoltDark
	});

	// Orthogonal pointer connectors from miniature sign to the 4 callout badges
	const badgeR = layout.calloutBadgeRadiusMm;
	const pointerThickness = 0.7 * MM_TO_PT;
	const drawPointerElbow = (
		startX: number,
		startY: number,
		midX: number,
		endX: number,
		endY: number,
		color: ReturnType<typeof rgb>
	) => {
		page.drawLine({
			start: { x: startX * MM_TO_PT, y: mmY(startY) },
			end: { x: midX * MM_TO_PT, y: mmY(startY) },
			thickness: pointerThickness,
			color,
			lineCap: LineCapStyle.Round
		});
		page.drawLine({
			start: { x: midX * MM_TO_PT, y: mmY(startY) },
			end: { x: midX * MM_TO_PT, y: mmY(endY) },
			thickness: pointerThickness,
			color,
			lineCap: LineCapStyle.Round
		});
		page.drawLine({
			start: { x: midX * MM_TO_PT, y: mmY(endY) },
			end: { x: endX * MM_TO_PT, y: mmY(endY) },
			thickness: pointerThickness,
			color,
			lineCap: LineCapStyle.Round
		});
		page.drawCircle({
			x: startX * MM_TO_PT,
			y: mmY(startY),
			size: 1.5 * MM_TO_PT,
			color
		});
	};

	drawPointerElbow(
		layout.tagNumberAnchor.x,
		layout.tagNumberAnchor.y,
		layout.pointerMidXs[0],
		layout.calloutX + badgeR,
		layout.calloutYTops[0] + badgeR,
		c.davGreen
	);
	drawPointerElbow(
		layout.middleRowAnchor.x,
		layout.middleRowAnchor.y,
		layout.pointerMidXs[1],
		layout.calloutX + badgeR,
		layout.calloutYTops[1] + badgeR,
		c.davGreen
	);
	drawPointerElbow(
		layout.qrCardAnchor.x,
		layout.qrCardAnchor.y,
		layout.pointerMidXs[2],
		layout.calloutX + badgeR,
		layout.calloutYTops[2] + badgeR,
		c.davGreen
	);

	// Pointer 4 routed cleanly beneath the sign (zero crossing over QR code!)
	{
		const sx = layout.schwierigkeitBottomAnchor.x;
		const sy = layout.schwierigkeitBottomAnchor.y;
		const dropY = layout.schwierigkeitDropY;
		const turnX = layout.pointerMidXs[3];
		const ey = layout.calloutYTops[3] + badgeR;
		page.drawLine({
			start: { x: sx * MM_TO_PT, y: mmY(sy) },
			end: { x: sx * MM_TO_PT, y: mmY(dropY) },
			thickness: pointerThickness,
			color: c.forest,
			lineCap: LineCapStyle.Round
		});
		page.drawLine({
			start: { x: sx * MM_TO_PT, y: mmY(dropY) },
			end: { x: turnX * MM_TO_PT, y: mmY(dropY) },
			thickness: pointerThickness,
			color: c.forest,
			lineCap: LineCapStyle.Round
		});
		page.drawLine({
			start: { x: turnX * MM_TO_PT, y: mmY(dropY) },
			end: { x: turnX * MM_TO_PT, y: mmY(ey) },
			thickness: pointerThickness,
			color: c.forest,
			lineCap: LineCapStyle.Round
		});
		page.drawLine({
			start: { x: turnX * MM_TO_PT, y: mmY(ey) },
			end: { x: (layout.calloutX + badgeR) * MM_TO_PT, y: mmY(ey) },
			thickness: pointerThickness,
			color: c.forest,
			lineCap: LineCapStyle.Round
		});
		page.drawCircle({
			x: sx * MM_TO_PT,
			y: mmY(sy),
			size: 1.5 * MM_TO_PT,
			color: c.forest
		});
	}

	// Render the 4 numbered callouts
	copy.callouts.forEach((callout, idx) => {
		const yTop = layout.calloutYTops[idx];
		const badgeColor = callout.accent === 'forest' ? c.forest : c.davGreen;
		drawNumberBadge(callout.num, layout.calloutX + badgeR, yTop + badgeR, badgeR, badgeColor);
		page.drawText(sanitizePdfText(callout.title), {
			x: layout.calloutTextX * MM_TO_PT,
			y: mmY(yTop + 5.2),
			size: 13.0,
			font: fontExtraBold,
			color: c.inkPrimary
		});
		drawRichParagraph(
			page,
			mmY,
			callout.body,
			layout.calloutTextX,
			yTop + 10.9,
			layout.calloutTextWidthMm,
			10.5,
			4.7,
			fontMedium,
			fontBold,
			c.inkBody,
			c.inkPrimary
		);
	});

	// =========================================================================
	// BAND 3: "IN 3 SCHRITTEN MITBEWERTEN"
	// =========================================================================
	drawRoundedRect(layout.marginXMm, layout.stepsTitleY - 4.2, 1.8, 5.2, 0.9, { fill: c.davGreen });
	page.drawText(copy.stepsHeading, {
		x: (layout.marginXMm + 4.0) * MM_TO_PT,
		y: mmY(layout.stepsTitleY),
		size: 14.0,
		font: fontExtraBold,
		color: c.inkPrimary
	});

	const stepsPillSize = 8.0;
	const stepsPillW = fontBold.widthOfTextAtSize(copy.stepsPill, stepsPillSize) * PT_TO_MM + 5.2;
	drawPill(
		copy.stepsPill,
		layout.marginXMm + layout.contentWidthMm - stepsPillW,
		layout.stepsTitleY - 4.4,
		5.4,
		stepsPillSize,
		c.pillBg,
		c.forest,
		2.6
	);

	copy.steps.forEach((step, idx) => {
		const cx = layout.marginXMm + idx * (layout.cardWidthMm + layout.cardGapMm);
		drawRoundedRect(cx, layout.cardsY, layout.cardWidthMm, layout.cardsHeightMm, 3.2, {
			fill: c.white,
			stroke: c.borderLight,
			strokeWidthMm: 0.48
		});
		drawNumberBadge(step.num, cx + 6.8, layout.cardsY + 7.4, 3.2, c.forest);
		page.drawText(step.title, {
			x: (cx + 11.8) * MM_TO_PT,
			y: mmY(layout.cardsY + 8.7),
			size: 10.9,
			font: fontExtraBold,
			color: c.inkPrimary
		});
		drawPill(step.badge, cx + 3.8, layout.cardsY + 12.6, 5.0, 7.8, c.pillBg, c.forest, 2.4);
		drawRichParagraph(
			page,
			mmY,
			step.body,
			cx + 3.8,
			layout.cardsY + 22.8,
			layout.cardWidthMm - 7.6,
			9.2,
			4.3,
			fontMedium,
			fontBold,
			c.inkBody,
			c.inkPrimary
		);
	});

	// =========================================================================
	// BAND 4: BOTTOM STRIP — MEDIAN + PRIVACY & START QR
	// =========================================================================
	const mc = layout.medianCardBox;
	drawRoundedRect(mc.x, mc.y, mc.w, mc.h, mc.rx ?? 3.4, {
		fill: c.white,
		stroke: c.borderLight,
		strokeWidthMm: 0.48
	});
	drawRoundedRect(mc.x + 4.0, mc.y + 4.4, 1.5, 4.6, 0.75, { fill: c.forest });
	page.drawText(copy.medianHeading, {
		x: (mc.x + 7.2) * MM_TO_PT,
		y: mmY(mc.y + 8.1),
		size: 11.4,
		font: fontExtraBold,
		color: c.inkPrimary
	});

	drawRichParagraph(
		page,
		mmY,
		copy.medianIntro,
		mc.x + 4.0,
		mc.y + 13.5,
		mc.w - 8.0,
		8.6,
		3.8,
		fontMedium,
		fontBold,
		c.inkBody,
		c.inkPrimary
	);

	// Median visual graphic box
	const mg = layout.medianGraphicBox;
	drawRoundedRect(mg.x, mg.y, mg.w, mg.h, mg.rx ?? 2.4, {
		fill: c.panelBg,
		stroke: c.borderLight,
		strokeWidthMm: 0.32
	});

	page.drawText('leichter', {
		x: (mg.x + 3.0) * MM_TO_PT,
		y: mmY(mg.y + 4.1),
		size: 7.2,
		font: fontMedium,
		color: c.inkMuted
	});
	drawCenteredText(
		page,
		mmY,
		fontBold,
		'5 Bewertungen sortiert',
		mg.x + mg.w / 2,
		mg.y + 4.1,
		7.4,
		c.inkBody
	);
	const harderTxt = 'schwerer';
	const harderW = fontMedium.widthOfTextAtSize(harderTxt, 7.2) * PT_TO_MM;
	page.drawText(harderTxt, {
		x: (mg.x + mg.w - 3.0 - harderW) * MM_TO_PT,
		y: mmY(mg.y + 4.1),
		size: 7.2,
		font: fontMedium,
		color: c.inkMuted
	});

	page.drawLine({
		start: { x: (mg.x + 10) * MM_TO_PT, y: mmY(layout.medianTileCenterY) },
		end: { x: (mg.x + mg.w - 10) * MM_TO_PT, y: mmY(layout.medianTileCenterY) },
		thickness: 0.45 * MM_TO_PT,
		color: c.borderMid,
		dashArray: [2.0 * MM_TO_PT, 2.0 * MM_TO_PT]
	});

	WALL_POSTER_MEDIAN_SAMPLES.forEach((sample, i) => {
		const gx = layout.medianTilesStartX + i * (layout.medianTileWidthMm + layout.medianTileGapMm);
		const isMed = sample.kind === 'median';
		const isOut = sample.kind === 'outlier';
		const tileH = isMed ? 11.8 : 9.8;
		const gy = layout.medianTileCenterY - tileH / 2;

		drawRoundedRect(gx, gy, layout.medianTileWidthMm, tileH, 2.2, {
			fill: isMed ? c.forest : isOut ? c.amberFill : c.white,
			stroke: isMed ? undefined : isOut ? c.amberBorder : c.borderMid,
			strokeWidthMm: isMed ? undefined : 0.45,
			dashMm: isOut ? [2.0, 1.4] : undefined
		});

		const sz = isMed ? 12.0 : 10.4;
		const capMm = sz * PT_TO_MM * 0.72;
		drawCenteredText(
			page,
			mmY,
			fontMonoExtraBold,
			sample.label,
			gx + layout.medianTileWidthMm / 2,
			layout.medianTileCenterY + capMm / 2 - 0.1,
			sz,
			isMed ? c.white : isOut ? c.amberText : c.inkPrimary
		);

		if (isMed) {
			const medPillW = 24.4;
			drawRoundedRect(
				gx + layout.medianTileWidthMm / 2 - medPillW / 2,
				mg.y + 19.9,
				medPillW,
				4.8,
				2.4,
				{ fill: c.davGreen }
			);
			drawCenteredText(
				page,
				mmY,
				fontBold,
				'Mitte = Median',
				gx + layout.medianTileWidthMm / 2,
				mg.y + 23.15,
				7.2,
				c.white
			);
		} else if (isOut) {
			const outLabel = 'Ausreißer stört nicht';
			const outW = fontBold.widthOfTextAtSize(outLabel, 6.9) * PT_TO_MM;
			page.drawText(outLabel, {
				x: (mg.x + mg.w - 3.0 - outW) * MM_TO_PT,
				y: mmY(mg.y + 23.1),
				size: 6.9,
				font: fontBold,
				color: c.amberText
			});
		}
	});

	// Explicit two-line footer: each sentence on its own crisp line!
	drawRichParagraph(
		page,
		mmY,
		copy.medianFooterLine1,
		mc.x + 4.0,
		mc.y + 47.4,
		mc.w - 8.0,
		8.3,
		3.8,
		fontMedium,
		fontBold,
		c.inkBody,
		c.inkPrimary
	);
	if (copy.medianFooterLine2) {
		drawRichParagraph(
			page,
			mmY,
			copy.medianFooterLine2,
			mc.x + 4.0,
			mc.y + 51.3,
			mc.w - 8.0,
			8.3,
			3.8,
			fontMedium,
			fontBold,
			c.inkBody,
			c.inkPrimary
		);
	}

	// ---- Right Card: Datenschutz & Direkt-Start ----
	const pc = layout.privacyCardBox;
	drawRoundedRect(pc.x, pc.y, pc.w, pc.h, pc.rx ?? 3.4, {
		fill: c.qrFooterFill,
		stroke: c.borderMid,
		strokeWidthMm: 0.48
	});
	drawRoundedRect(pc.x + 4.0, pc.y + 4.4, 1.5, 4.6, 0.75, { fill: c.davGreen });
	page.drawText(copy.privacyHeading, {
		x: (pc.x + 7.2) * MM_TO_PT,
		y: mmY(pc.y + 8.1),
		size: 11.0,
		font: fontExtraBold,
		color: c.inkPrimary
	});

	const b1Y = pc.y + 15.2;
	page.drawCircle({
		x: (layout.privacyTextX + 1.2) * MM_TO_PT,
		y: mmY(b1Y - 0.9),
		size: 1.15 * MM_TO_PT,
		color: c.davGreen
	});
	const b1Res = drawRichParagraph(
		page,
		mmY,
		copy.privacyBullet1,
		layout.privacyTextX + 3.8,
		b1Y,
		layout.privacyTextWidthMm - 3.8,
		8.1,
		3.65,
		fontMedium,
		fontBold,
		c.inkBody,
		c.inkPrimary
	);

	const b2Y = b1Res.endYMm + 2.4;
	page.drawCircle({
		x: (layout.privacyTextX + 1.2) * MM_TO_PT,
		y: mmY(b2Y - 0.9),
		size: 1.15 * MM_TO_PT,
		color: c.davGreen
	});
	drawRichParagraph(
		page,
		mmY,
		copy.privacyBullet2,
		layout.privacyTextX + 3.8,
		b2Y,
		layout.privacyTextWidthMm - 3.8,
		8.1,
		3.65,
		fontMedium,
		fontBold,
		c.inkBody,
		c.inkPrimary
	);

	// Right Startseite QR card (Error Correction H -> cleanBaseUrl)
	const sq = layout.startQrCardBox;
	drawRoundedRect(sq.x, sq.y, sq.w, sq.h, sq.rx ?? 2.4, {
		fill: c.white,
		stroke: c.borderMid,
		strokeWidthMm: 0.4
	});

	const homeQrMatrix = generateQrMatrix(cleanBaseUrl, 2);
	const homeQrSizePt = layout.startQrDrawRect.w * MM_TO_PT;
	const homeQrModPt = homeQrSizePt / homeQrMatrix.viewBoxSize;
	const homeQrOriginXPt = layout.startQrDrawRect.x * MM_TO_PT;
	const homeQrOriginTopYPt = mmY(layout.startQrDrawRect.y);

	for (const run of homeQrMatrix.runs) {
		page.drawRectangle({
			x: homeQrOriginXPt + (run.col + homeQrMatrix.quietZone) * homeQrModPt,
			y: homeQrOriginTopYPt - (run.row + homeQrMatrix.quietZone + 1) * homeQrModPt,
			width: run.length * homeQrModPt,
			height: homeQrModPt,
			color: c.black
		});
	}

	page.drawLine({
		start: { x: sq.x * MM_TO_PT, y: mmY(layout.startQrSplitY) },
		end: { x: (sq.x + sq.w) * MM_TO_PT, y: mmY(layout.startQrSplitY) },
		thickness: 0.35 * MM_TO_PT,
		color: c.borderLight
	});

	drawCenteredText(
		page,
		mmY,
		fontBold,
		copy.startQrLabel,
		sq.x + sq.w / 2,
		sq.y + 31.2,
		7.5,
		c.inkPrimary,
		sq.w - 2.4
	);
	const fittedHost = fitOrTruncateText(
		fontMonoExtraBold,
		displayHost,
		5.7,
		3.8,
		(sq.w - 2.4) * MM_TO_PT
	);
	const fittedHostWidthPt = fontMonoExtraBold.widthOfTextAtSize(fittedHost.text, fittedHost.sizePt);
	page.drawText(fittedHost.text, {
		x: (sq.x + sq.w / 2) * MM_TO_PT - fittedHostWidthPt / 2,
		y: mmY(sq.y + 35.6),
		size: fittedHost.sizePt,
		font: fontMonoExtraBold,
		color: c.forest
	});

	return pdfDoc.save();
}
