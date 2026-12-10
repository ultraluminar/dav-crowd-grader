import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import { buildTagUrl, formatTagDisplayNumber, generateQrMatrix } from './qr.js';
import {
	A6_HEIGHT_MM,
	A6_WIDTH_MM,
	buildRoundedRectPath,
	buildTopRoundedRectPath,
	clampHoldClearanceMm,
	computeRouteSignLayout,
	DAV_LOGO,
	DEFAULT_HOLD_CLEARANCE_MM,
	DEFAULT_ROUTE_SIGN_CAPTION,
	formatTagSelectionSummary,
	getTagBadgeFontSizePt,
	MM_TO_PT,
	ROUTE_SIGN_COLORS,
	splitSignCaptionLines,
	type RouteSignColor
} from './route-sign.js';

export interface GenerateRouteSignsPdfOptions {
	tagIds: readonly number[];
	baseUrl: string;
	sectionSubtitle: string;
	caption?: string;
	holdClearanceMm?: number;
}

const WIN_ANSI_EXTRA = new Set<number>([
	0x20ac, // €
	0x201a, // ‚
	0x0192, // ƒ
	0x201e, // „
	0x2026, // …
	0x2020, // †
	0x2021, // ‡
	0x02c6, // ˆ
	0x2030, // ‰
	0x0160, // Š
	0x2039, // ‹
	0x0152, // Œ
	0x017d, // Ž
	0x2018, // ‘
	0x2019, // ’
	0x201c, // “
	0x201d, // ”
	0x2022, // •
	0x2013, // –
	0x2014, // —
	0x02dc, // ˜
	0x2122, // ™
	0x0161, // š
	0x203a, // ›
	0x0153, // œ
	0x017e, // ž
	0x0178 // Ÿ
]);

function isWinAnsiCodePoint(code: number): boolean {
	if (code >= 0x20 && code <= 0x7e) return true;
	if (code >= 0xa0 && code <= 0xff) return true;
	return WIN_ANSI_EXTRA.has(code);
}

/**
 * Ensures arbitrary text can be encoded safely with PDF StandardFonts (WinAnsiEncoding).
 * Preserves all German characters (äöüÄÖÜß–·„“”€) while gracefully folding unsupported
 * diacritics and dropping non-WinAnsi symbols such as emojis.
 */
export function toPdfWinAnsiSafe(text: string): string {
	let out = '';
	for (const char of text) {
		const code = char.codePointAt(0);
		if (code === undefined) continue;
		if (isWinAnsiCodePoint(code)) {
			out += char;
			continue;
		}
		const folded = char.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
		for (const fChar of folded) {
			const fCode = fChar.codePointAt(0);
			if (fCode !== undefined && isWinAnsiCodePoint(fCode)) {
				out += fChar;
			}
		}
	}
	return out;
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

function drawCenteredText(
	page: PDFPage,
	font: PDFFont,
	text: string,
	centerXPt: number,
	baselineYPt: number,
	sizePt: number,
	color: ReturnType<typeof rgb>,
	maxWidthPt?: number,
	minPt: number = 4.8
): void {
	const safe = toPdfWinAnsiSafe(text);
	if (!safe) return;
	const fittedSize = maxWidthPt ? fitFontSizePt(font, safe, sizePt, minPt, maxWidthPt) : sizePt;
	const textWidth = font.widthOfTextAtSize(safe, fittedSize);
	page.drawText(safe, {
		x: centerXPt - textWidth / 2,
		y: baselineYPt,
		size: fittedSize,
		font,
		color
	});
}

/**
 * Generates a print-ready DIN A6 portrait vector PDF (105 × 148 mm, 1 route sign per page)
 * with authentic DAV vector emblem, generous top hold clearance, pure-white Edding fields
 * (Einstieg, Schrauber, Schwierigkeit UIAA), and crisp Error-Correction-H vector QR codes.
 */
export async function generateRouteSignsPdf(
	options: GenerateRouteSignsPdfOptions
): Promise<Uint8Array> {
	if (options.tagIds.length === 0) {
		throw new Error('Mindestens eine Schild-Nummer erforderlich.');
	}

	const pageWidthPt = A6_WIDTH_MM * MM_TO_PT;
	const pageHeightPt = A6_HEIGHT_MM * MM_TO_PT;
	const clearanceMm = clampHoldClearanceMm(options.holdClearanceMm ?? DEFAULT_HOLD_CLEARANCE_MM);
	const layout = computeRouteSignLayout(clearanceMm);

	const sectionSubtitle = toPdfWinAnsiSafe(options.sectionSubtitle.trim());
	const captionRaw = options.caption !== undefined ? options.caption : DEFAULT_ROUTE_SIGN_CAPTION;
	const captionLines = splitSignCaptionLines(toPdfWinAnsiSafe(captionRaw));

	const pdfDoc = await PDFDocument.create();
	pdfDoc.setTitle(`DAV Routenschilder A6 (${formatTagSelectionSummary(options.tagIds)})`);
	pdfDoc.setAuthor(
		sectionSubtitle ? `Deutscher Alpenverein ${sectionSubtitle}` : 'Deutscher Alpenverein'
	);
	pdfDoc.setSubject('Druckfertige DIN A6 Routenschilder mit QR-Code (Fehlerkorrektur H)');
	pdfDoc.setCreator('DAV Crowd Grader');

	const fontSans = await pdfDoc.embedFont(StandardFonts.Helvetica);
	const fontSansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
	const fontMonoBold = await pdfDoc.embedFont(StandardFonts.CourierBold);

	const cWhite = toPdfColor(ROUTE_SIGN_COLORS.white);
	const cBlack = toPdfColor(ROUTE_SIGN_COLORS.black);
	const cDavGreen = toPdfColor(ROUTE_SIGN_COLORS.davGreen);
	const cForest = toPdfColor(ROUTE_SIGN_COLORS.forest);
	const cInkPrimary = toPdfColor(ROUTE_SIGN_COLORS.inkPrimary);
	const cInkSecondary = toPdfColor(ROUTE_SIGN_COLORS.inkSecondary);
	const cFieldBorder = toPdfColor(ROUTE_SIGN_COLORS.fieldBorder);
	const cDividerMuted = toPdfColor(ROUTE_SIGN_COLORS.dividerMuted);
	const cGradeHeaderFill = toPdfColor(ROUTE_SIGN_COLORS.gradeHeaderFill);
	const cGradeHeaderRule = toPdfColor(ROUTE_SIGN_COLORS.gradeHeaderRule);
	const cQrCardFill = toPdfColor(ROUTE_SIGN_COLORS.qrCardFill);
	const cQrCardBorder = toPdfColor(ROUTE_SIGN_COLORS.qrCardBorder);
	const cQrInnerBorder = toPdfColor(ROUTE_SIGN_COLORS.qrInnerBorder);

	// Precompute shared SVG paths in top-down mm coordinates
	const tagBadgePath = buildRoundedRectPath(
		layout.tagBadge.x,
		layout.tagBadge.y,
		layout.tagBadge.w,
		layout.tagBadge.h,
		layout.tagBadge.rx ?? 2.8
	);
	const tagBadgeHeaderPath = buildTopRoundedRectPath(
		layout.tagBadge.x,
		layout.tagBadge.y,
		layout.tagBadge.w,
		layout.tagBadgeHeaderH,
		layout.tagBadge.rx ?? 2.8
	);
	const einstiegPath = buildRoundedRectPath(
		layout.einstiegBox.x,
		layout.einstiegBox.y,
		layout.einstiegBox.w,
		layout.einstiegBox.h,
		layout.einstiegBox.rx ?? 2.6
	);
	const schrauberPath = buildRoundedRectPath(
		layout.schrauberBox.x,
		layout.schrauberBox.y,
		layout.schrauberBox.w,
		layout.schrauberBox.h,
		layout.schrauberBox.rx ?? 2.6
	);
	const schwierigkeitPath = buildRoundedRectPath(
		layout.schwierigkeitBox.x,
		layout.schwierigkeitBox.y,
		layout.schwierigkeitBox.w,
		layout.schwierigkeitBox.h,
		layout.schwierigkeitBox.rx ?? 3.0
	);
	const schwierigkeitHeaderPath = buildTopRoundedRectPath(
		layout.schwierigkeitBox.x,
		layout.schwierigkeitBox.y,
		layout.schwierigkeitBox.w,
		layout.schwierigkeitHeaderH,
		layout.schwierigkeitBox.rx ?? 3.0
	);
	const uiaaPillPath = buildRoundedRectPath(
		layout.uiaaPill.x,
		layout.uiaaPill.y,
		layout.uiaaPill.w,
		layout.uiaaPill.h,
		layout.uiaaPill.rx ?? 1.4
	);
	const qrCardPath = buildRoundedRectPath(
		layout.qrCard.x,
		layout.qrCard.y,
		layout.qrCard.w,
		layout.qrCard.h,
		layout.qrCard.rx ?? 3.0
	);
	const qrFramePath = buildRoundedRectPath(
		layout.qrFrame.x,
		layout.qrFrame.y,
		layout.qrFrame.w,
		layout.qrFrame.h,
		layout.qrFrame.rx ?? 2.0
	);

	const logoScale = (layout.davBox.w * MM_TO_PT) / DAV_LOGO.viewBoxWidth;
	const logoOriginX = layout.davBox.x * MM_TO_PT;
	const logoOriginY = pageHeightPt - layout.davBox.y * MM_TO_PT;
	const subtitleFontPt = fitFontSizePt(
		fontSans,
		sectionSubtitle,
		7.8,
		5.4,
		layout.davTextMaxWidthMm * MM_TO_PT
	);

	const mmY = (yMm: number) => pageHeightPt - yMm * MM_TO_PT;

	for (const tagId of options.tagIds) {
		const page = pdfDoc.addPage([pageWidthPt, pageHeightPt]);
		const displayNumber = formatTagDisplayNumber(tagId);
		const url = buildTagUrl(options.baseUrl, tagId);
		const qrMatrix = generateQrMatrix(url, 3);

		// 1. DAV Logo Box (green rectangle + white vector Edelweiss + white vector DAV)
		page.drawRectangle({
			x: layout.davBox.x * MM_TO_PT,
			y: pageHeightPt - (layout.davBox.y + layout.davBox.h) * MM_TO_PT,
			width: layout.davBox.w * MM_TO_PT,
			height: layout.davBox.h * MM_TO_PT,
			color: cDavGreen
		});

		page.drawSvgPath(DAV_LOGO.edelweissPetalsPath, {
			x: logoOriginX,
			y: logoOriginY,
			scale: logoScale,
			color: cWhite
		});
		page.drawCircle({
			x: logoOriginX + DAV_LOGO.edelweissCoreCircle.cx * logoScale,
			y: logoOriginY - DAV_LOGO.edelweissCoreCircle.cy * logoScale,
			size: DAV_LOGO.edelweissCoreCircle.r * logoScale,
			color: cDavGreen
		});
		page.drawCircle({
			x: logoOriginX + DAV_LOGO.edelweissCenterDot.cx * logoScale,
			y: logoOriginY - DAV_LOGO.edelweissCenterDot.cy * logoScale,
			size: DAV_LOGO.edelweissCenterDot.r * logoScale,
			color: cWhite
		});
		for (const dot of DAV_LOGO.edelweissPollenDots) {
			page.drawCircle({
				x: logoOriginX + dot.cx * logoScale,
				y: logoOriginY - dot.cy * logoScale,
				size: dot.r * logoScale,
				color: cWhite
			});
		}

		page.drawSvgPath(DAV_LOGO.letterDOuterPath, {
			x: logoOriginX,
			y: logoOriginY,
			scale: logoScale,
			color: cWhite
		});
		page.drawSvgPath(DAV_LOGO.letterDInnerPath, {
			x: logoOriginX,
			y: logoOriginY,
			scale: logoScale,
			color: cDavGreen
		});
		page.drawSvgPath(DAV_LOGO.letterAOuterPath, {
			x: logoOriginX,
			y: logoOriginY,
			scale: logoScale,
			color: cWhite
		});
		page.drawSvgPath(DAV_LOGO.letterAInnerPath, {
			x: logoOriginX,
			y: logoOriginY,
			scale: logoScale,
			color: cDavGreen
		});
		page.drawSvgPath(DAV_LOGO.letterVPath, {
			x: logoOriginX,
			y: logoOriginY,
			scale: logoScale,
			color: cWhite
		});

		// DAV text lines underneath logo box
		page.drawText('Deutscher Alpenverein', {
			x: layout.davTitlePos.x * MM_TO_PT,
			y: mmY(layout.davTitlePos.y),
			size: 8.0,
			font: fontSansBold,
			color: cInkPrimary
		});
		if (sectionSubtitle) {
			page.drawText(sectionSubtitle, {
				x: layout.davSubtitlePos.x * MM_TO_PT,
				y: mmY(layout.davSubtitlePos.y),
				size: subtitleFontPt,
				font: fontSans,
				color: cInkSecondary
			});
		}

		// 2. Right Header Tag Badge ("SCHILD" + "#42")
		page.drawSvgPath(tagBadgePath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			color: cWhite
		});
		page.drawSvgPath(tagBadgeHeaderPath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			color: cForest
		});
		page.drawSvgPath(tagBadgePath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			borderColor: cForest,
			borderWidth: 0.65
		});

		drawCenteredText(
			page,
			fontSansBold,
			'SCHILD',
			layout.tagBadgeLabelPos.x * MM_TO_PT,
			mmY(layout.tagBadgeLabelPos.y),
			5.4,
			cWhite
		);
		drawCenteredText(
			page,
			fontMonoBold,
			displayNumber,
			layout.tagBadgeNumberPos.x * MM_TO_PT,
			mmY(layout.tagBadgeNumberPos.y),
			getTagBadgeFontSizePt(displayNumber),
			cInkPrimary,
			(layout.tagBadge.w - 3.6) * MM_TO_PT,
			11
		);

		// 3. Two-tone accent divider
		page.drawLine({
			start: { x: layout.marginXMm * MM_TO_PT, y: mmY(layout.dividerY) },
			end: { x: layout.dividerGreenEndX * MM_TO_PT, y: mmY(layout.dividerY) },
			thickness: 0.75 * MM_TO_PT,
			color: cDavGreen
		});
		page.drawLine({
			start: { x: layout.dividerGreenEndX * MM_TO_PT, y: mmY(layout.dividerY) },
			end: { x: layout.dividerEndX * MM_TO_PT, y: mmY(layout.dividerY) },
			thickness: 0.35 * MM_TO_PT,
			color: cDividerMuted
		});

		// 4. Middle Row: Einstieg & Schrauber (pure white Edding writing boxes)
		page.drawSvgPath(einstiegPath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			color: cWhite,
			borderColor: cFieldBorder,
			borderWidth: 0.45
		});
		page.drawRectangle({
			x: layout.einstiegAccent.x * MM_TO_PT,
			y: pageHeightPt - (layout.einstiegAccent.y + layout.einstiegAccent.h) * MM_TO_PT,
			width: layout.einstiegAccent.w * MM_TO_PT,
			height: layout.einstiegAccent.h * MM_TO_PT,
			color: cDavGreen
		});
		page.drawText('EINSTIEG', {
			x: layout.einstiegLabelPos.x * MM_TO_PT,
			y: mmY(layout.einstiegLabelPos.y),
			size: 6.2,
			font: fontSansBold,
			color: cInkSecondary
		});

		page.drawSvgPath(schrauberPath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			color: cWhite,
			borderColor: cFieldBorder,
			borderWidth: 0.45
		});
		page.drawRectangle({
			x: layout.schrauberAccent.x * MM_TO_PT,
			y: pageHeightPt - (layout.schrauberAccent.y + layout.schrauberAccent.h) * MM_TO_PT,
			width: layout.schrauberAccent.w * MM_TO_PT,
			height: layout.schrauberAccent.h * MM_TO_PT,
			color: cDavGreen
		});
		page.drawText('SCHRAUBER', {
			x: layout.schrauberLabelPos.x * MM_TO_PT,
			y: mmY(layout.schrauberLabelPos.y),
			size: 6.2,
			font: fontSansBold,
			color: cInkSecondary
		});

		// 5. Bottom Left: Hero Writable Field "Schwierigkeit (UIAA)"
		page.drawSvgPath(schwierigkeitPath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			color: cWhite
		});
		page.drawSvgPath(schwierigkeitHeaderPath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			color: cGradeHeaderFill
		});
		page.drawLine({
			start: {
				x: layout.schwierigkeitBox.x * MM_TO_PT,
				y: mmY(layout.schwierigkeitBox.y + layout.schwierigkeitHeaderH)
			},
			end: {
				x: (layout.schwierigkeitBox.x + layout.schwierigkeitBox.w) * MM_TO_PT,
				y: mmY(layout.schwierigkeitBox.y + layout.schwierigkeitHeaderH)
			},
			thickness: 0.3 * MM_TO_PT,
			color: cGradeHeaderRule
		});
		page.drawSvgPath(schwierigkeitPath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			borderColor: cForest,
			borderWidth: 0.65
		});
		page.drawText('SCHWIERIGKEIT', {
			x: layout.schwierigkeitLabelPos.x * MM_TO_PT,
			y: mmY(layout.schwierigkeitLabelPos.y),
			size: 6.3,
			font: fontSansBold,
			color: cInkPrimary
		});
		page.drawSvgPath(uiaaPillPath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			color: cForest
		});
		drawCenteredText(
			page,
			fontSansBold,
			'UIAA',
			layout.uiaaTextPos.x * MM_TO_PT,
			mmY(layout.uiaaTextPos.y),
			5.3,
			cWhite
		);

		// 6. Bottom Right: QR Scan Panel with vector Error-Correction-H QR code
		page.drawSvgPath(qrCardPath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			color: cQrCardFill,
			borderColor: cQrCardBorder,
			borderWidth: 0.45
		});
		page.drawSvgPath(qrFramePath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			color: cWhite,
			borderColor: cQrInnerBorder,
			borderWidth: 0.3
		});

		const qrDrawSizePt = (layout.qrFrame.w - layout.qrInnerInsetMm * 2) * MM_TO_PT;
		const modulePt = qrDrawSizePt / qrMatrix.viewBoxSize;
		const qrOriginXPt = (layout.qrFrame.x + layout.qrInnerInsetMm) * MM_TO_PT;
		const qrOriginTopYPt = mmY(layout.qrFrame.y + layout.qrInnerInsetMm);

		for (const run of qrMatrix.runs) {
			page.drawRectangle({
				x: qrOriginXPt + (run.col + qrMatrix.quietZone) * modulePt,
				y: qrOriginTopYPt - (run.row + qrMatrix.quietZone + 1) * modulePt,
				width: run.length * modulePt,
				height: modulePt,
				color: cBlack
			});
		}

		const maxCaptionWidthPt = (layout.qrCard.w - 4.4) * MM_TO_PT;
		if (captionLines.length === 1) {
			drawCenteredText(
				page,
				fontSansBold,
				captionLines[0],
				layout.qrCaptionCenterX * MM_TO_PT,
				mmY(layout.qrCaptionSingleY),
				6.5,
				cInkPrimary,
				maxCaptionWidthPt
			);
		} else if (captionLines.length >= 2) {
			drawCenteredText(
				page,
				fontSansBold,
				captionLines[0],
				layout.qrCaptionCenterX * MM_TO_PT,
				mmY(layout.qrCaptionLine1Y),
				6.4,
				cInkPrimary,
				maxCaptionWidthPt
			);
			drawCenteredText(
				page,
				fontSans,
				captionLines[1],
				layout.qrCaptionCenterX * MM_TO_PT,
				mmY(layout.qrCaptionLine2Y),
				5.8,
				cInkSecondary,
				maxCaptionWidthPt
			);
		}
	}

	return pdfDoc.save();
}
