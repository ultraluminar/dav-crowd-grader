import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import firaSansCondensedRegularDataUrl from '#lib/assets/fonts/FiraSansCondensed-Regular.ttf?inline';
import jetBrainsMonoExtraBoldDataUrl from '#lib/assets/fonts/JetBrainsMono-ExtraBold.ttf?inline';
import plusJakartaBoldDataUrl from '#lib/assets/fonts/PlusJakartaSans-Bold.ttf?inline';
import { OFFICIAL_DAV_LOGO } from './dav-logo.js';
import { buildTagUrl, formatTagDisplayNumber, generateQrMatrix } from './qr.js';
import {
	A6_HEIGHT_MM,
	A6_WIDTH_MM,
	buildBottomRoundedRectPath,
	buildRoundedRectPath,
	buildTopRoundedRectPath,
	clampHoldClearanceMm,
	computeRouteSignLayout,
	DEFAULT_HOLD_CLEARANCE_MM,
	DEFAULT_ROUTE_SIGN_CAPTION,
	formatTagSelectionSummary,
	getTagNumberBaselineY,
	getTagNumberFontSizePt,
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

let cachedFontBytes: {
	davSectionSans: Uint8Array;
	sansBold: Uint8Array;
	monoExtraBold: Uint8Array;
} | null = null;

function getEmbeddedFontBytes() {
	if (!cachedFontBytes) {
		cachedFontBytes = {
			davSectionSans: decodeBase64DataUrl(firaSansCondensedRegularDataUrl),
			sansBold: decodeBase64DataUrl(plusJakartaBoldDataUrl),
			monoExtraBold: decodeBase64DataUrl(jetBrainsMonoExtraBoldDataUrl)
		};
	}
	return cachedFontBytes;
}

/**
 * Strips characters outside the BMP / control chars (e.g. emojis) that our Latin TrueType fonts
 * do not carry glyphs for, while keeping all German & European Latin characters intact.
 */
export function sanitizePdfText(text: string): string {
	let out = '';
	for (const char of text) {
		const code = char.codePointAt(0);
		if (code === undefined) continue;
		// Basic Latin, Latin-1 Supplement, Latin Extended-A/B, General Punctuation, Currency Symbols
		if (
			(code >= 0x20 && code <= 0x7e) ||
			(code >= 0xa0 && code <= 0x024f) ||
			(code >= 0x2010 && code <= 0x203a) ||
			code === 0x20ac
		) {
			out += char;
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
	minPt: number = 5.8
): void {
	const safe = sanitizePdfText(text);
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
 * visually identical to the live browser SVG preview: official DAV vector logo, embedded
 * Plus Jakarta Sans & JetBrains Mono TrueType fonts, giant naked route number, rounded pill
 * field accents, pure-white Edding writing areas, and unified Error-Correction-H QR scan card.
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

	const sectionSubtitle = sanitizePdfText(options.sectionSubtitle).trim();
	const captionRaw = options.caption !== undefined ? options.caption : DEFAULT_ROUTE_SIGN_CAPTION;
	const captionLines = splitSignCaptionLines(sanitizePdfText(captionRaw));

	const pdfDoc = await PDFDocument.create();
	pdfDoc.registerFontkit(fontkit);
	pdfDoc.setTitle(`DAV Routenschilder A6 (${formatTagSelectionSummary(options.tagIds)})`);
	pdfDoc.setAuthor(
		sectionSubtitle ? `Deutscher Alpenverein ${sectionSubtitle}` : 'Deutscher Alpenverein'
	);
	pdfDoc.setSubject('Druckfertige DIN A6 Routenschilder mit QR-Code (Fehlerkorrektur H)');
	pdfDoc.setCreator('DAV Crowd Grader');

	const fontBytes = getEmbeddedFontBytes();
	// FiraSansCondensed-Regular.ttf is already Latin+German subsetted (~65 KB); disable pdf-lib's
	// fontkit subsetter here to avoid known glyph-drop bugs on Fira Sans tables, and skip embedding
	// when no section subtitle is rendered.
	const fontDavSection = sectionSubtitle
		? await pdfDoc.embedFont(fontBytes.davSectionSans, { subset: false })
		: null;
	const fontSansBold = await pdfDoc.embedFont(fontBytes.sansBold, { subset: true });
	const fontMonoExtraBold = await pdfDoc.embedFont(fontBytes.monoExtraBold, { subset: true });

	const cWhite = toPdfColor(ROUTE_SIGN_COLORS.white);
	const cBlack = toPdfColor(ROUTE_SIGN_COLORS.black);
	const cDavGreen = toPdfColor(ROUTE_SIGN_COLORS.davGreen);
	const cForest = toPdfColor(ROUTE_SIGN_COLORS.forest);
	const cInkPrimary = toPdfColor(ROUTE_SIGN_COLORS.inkPrimary);
	const cFieldBorder = toPdfColor(ROUTE_SIGN_COLORS.fieldBorder);
	const cDividerMuted = toPdfColor(ROUTE_SIGN_COLORS.dividerMuted);
	const cQrFooterFill = toPdfColor(ROUTE_SIGN_COLORS.qrFooterFill);
	const cQrCardBorder = toPdfColor(ROUTE_SIGN_COLORS.qrCardBorder);

	// Shared SVG paths in top-down mm coordinates (1:1 parity with RouteSignSvg.svelte)
	const einstiegPath = buildRoundedRectPath(
		layout.einstiegBox.x,
		layout.einstiegBox.y,
		layout.einstiegBox.w,
		layout.einstiegBox.h,
		layout.einstiegBox.rx ?? 2.4
	);
	const einstiegAccentPath = buildRoundedRectPath(
		layout.einstiegAccent.x,
		layout.einstiegAccent.y,
		layout.einstiegAccent.w,
		layout.einstiegAccent.h,
		layout.einstiegAccent.rx ?? 0.62
	);
	const schrauberPath = buildRoundedRectPath(
		layout.schrauberBox.x,
		layout.schrauberBox.y,
		layout.schrauberBox.w,
		layout.schrauberBox.h,
		layout.schrauberBox.rx ?? 2.4
	);
	const schrauberAccentPath = buildRoundedRectPath(
		layout.schrauberAccent.x,
		layout.schrauberAccent.y,
		layout.schrauberAccent.w,
		layout.schrauberAccent.h,
		layout.schrauberAccent.rx ?? 0.62
	);
	const schwierigkeitPath = buildRoundedRectPath(
		layout.schwierigkeitBox.x,
		layout.schwierigkeitBox.y,
		layout.schwierigkeitBox.w,
		layout.schwierigkeitBox.h,
		layout.schwierigkeitBox.rx ?? 2.6
	);
	const schwierigkeitAccentPath = buildRoundedRectPath(
		layout.schwierigkeitAccent.x,
		layout.schwierigkeitAccent.y,
		layout.schwierigkeitAccent.w,
		layout.schwierigkeitAccent.h,
		layout.schwierigkeitAccent.rx ?? 0.62
	);
	const qrCardPath = buildRoundedRectPath(
		layout.qrCard.x,
		layout.qrCard.y,
		layout.qrCard.w,
		layout.qrCard.h,
		layout.qrCard.rx ?? 2.6
	);
	const qrTopWhitePath = buildTopRoundedRectPath(
		layout.qrCard.x,
		layout.qrCard.y,
		layout.qrCard.w,
		layout.qrSplitY - layout.qrCard.y,
		layout.qrCard.rx ?? 2.6
	);
	const qrBottomGreenPath = buildBottomRoundedRectPath(
		layout.qrCard.x,
		layout.qrSplitY,
		layout.qrCard.w,
		layout.qrCard.y + layout.qrCard.h - layout.qrSplitY,
		layout.qrCard.rx ?? 2.6
	);

	const davScalePt = (layout.davLogoBox.w * MM_TO_PT) / OFFICIAL_DAV_LOGO.cropWidth;
	const davOriginXPt = layout.davLogoBox.x * MM_TO_PT - OFFICIAL_DAV_LOGO.cropX * davScalePt;
	const davOriginYPt =
		pageHeightPt - layout.davLogoBox.y * MM_TO_PT + OFFICIAL_DAV_LOGO.cropY * davScalePt;

	const subtitleFontPt = fontDavSection
		? fitFontSizePt(
				fontDavSection,
				sectionSubtitle,
				layout.davSubtitleBaseFontPt,
				7.0,
				layout.davSubtitleMaxWidthMm * MM_TO_PT
			)
		: layout.davSubtitleBaseFontPt;

	const mmY = (yMm: number) => pageHeightPt - yMm * MM_TO_PT;

	for (const tagId of options.tagIds) {
		const page = pdfDoc.addPage([pageWidthPt, pageHeightPt]);
		const displayNumber = formatTagDisplayNumber(tagId);
		const url = buildTagUrl(options.baseUrl, tagId);
		const qrMatrix = generateQrMatrix(url, 3);

		// 1. Official DAV Vector Logo (green emblem + "Deutscher Alpenverein" wordmark)
		page.drawSvgPath(OFFICIAL_DAV_LOGO.emblemPath, {
			x: davOriginXPt,
			y: davOriginYPt,
			scale: davScalePt,
			color: cDavGreen
		});
		page.drawSvgPath(OFFICIAL_DAV_LOGO.wordmarkPath, {
			x: davOriginXPt,
			y: davOriginYPt,
			scale: davScalePt,
			color: cBlack
		});

		if (sectionSubtitle && fontDavSection) {
			page.drawText(sectionSubtitle, {
				x: layout.davSubtitlePos.x * MM_TO_PT,
				y: mmY(layout.davSubtitlePos.y),
				size: subtitleFontPt,
				font: fontDavSection,
				color: cBlack
			});
		}

		// 2. Giant naked route number right-aligned in header (JetBrains Mono ExtraBold)
		const tagFontPt = fitFontSizePt(
			fontMonoExtraBold,
			displayNumber,
			getTagNumberFontSizePt(displayNumber),
			22,
			layout.tagNumberMaxWidthMm * MM_TO_PT
		);
		const tagWidthPt = fontMonoExtraBold.widthOfTextAtSize(displayNumber, tagFontPt);
		const tagBaselineY = getTagNumberBaselineY(layout.tagNumberCenterY, tagFontPt);
		page.drawText(displayNumber, {
			x: layout.tagNumberRightX * MM_TO_PT - tagWidthPt,
			y: mmY(tagBaselineY),
			size: tagFontPt,
			font: fontMonoExtraBold,
			color: cInkPrimary
		});

		// 3. Two-tone alpine accent divider (green segment matches exact DAV logo width)
		page.drawLine({
			start: { x: layout.marginXMm * MM_TO_PT, y: mmY(layout.dividerY) },
			end: { x: layout.dividerGreenEndX * MM_TO_PT, y: mmY(layout.dividerY) },
			thickness: 0.85 * MM_TO_PT,
			color: cDavGreen
		});
		page.drawLine({
			start: { x: layout.dividerGreenEndX * MM_TO_PT, y: mmY(layout.dividerY) },
			end: { x: layout.dividerEndX * MM_TO_PT, y: mmY(layout.dividerY) },
			thickness: 0.4 * MM_TO_PT,
			color: cDividerMuted
		});

		// 4. Middle Row: Einstieg & Schrauber (pure white Edding boxes + rounded pill accents)
		page.drawSvgPath(einstiegPath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			color: cWhite,
			borderColor: cFieldBorder,
			borderWidth: 0.5
		});
		page.drawSvgPath(einstiegAccentPath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			color: cDavGreen
		});
		page.drawText('EINSTIEG', {
			x: layout.einstiegLabelPos.x * MM_TO_PT,
			y: mmY(layout.einstiegLabelPos.y),
			size: 8.8,
			font: fontSansBold,
			color: cInkPrimary
		});

		page.drawSvgPath(schrauberPath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			color: cWhite,
			borderColor: cFieldBorder,
			borderWidth: 0.5
		});
		page.drawSvgPath(schrauberAccentPath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			color: cDavGreen
		});
		page.drawText('SCHRAUBER', {
			x: layout.schrauberLabelPos.x * MM_TO_PT,
			y: mmY(layout.schrauberLabelPos.y),
			size: 8.8,
			font: fontSansBold,
			color: cInkPrimary
		});

		// 5. Bottom Left: Hero Writable Field "Schwierigkeit (UIAA)" (dark-green frame, same 0.5mm border weight)
		page.drawSvgPath(schwierigkeitPath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			color: cWhite,
			borderColor: cForest,
			borderWidth: 0.5
		});
		page.drawSvgPath(schwierigkeitAccentPath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			color: cForest
		});
		page.drawText('SCHWIERIGKEIT (UIAA)', {
			x: layout.schwierigkeitLabelPos.x * MM_TO_PT,
			y: mmY(layout.schwierigkeitLabelPos.y),
			size: 8.8,
			font: fontSansBold,
			color: cInkPrimary
		});

		// 6. Bottom Right: Unified single QR Scan Card (white top, crisp horizontal line, pale-green footer)
		page.drawSvgPath(qrTopWhitePath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			color: cWhite
		});
		page.drawSvgPath(qrBottomGreenPath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			color: cQrFooterFill
		});
		page.drawLine({
			start: { x: layout.qrCard.x * MM_TO_PT, y: mmY(layout.qrSplitY) },
			end: { x: (layout.qrCard.x + layout.qrCard.w) * MM_TO_PT, y: mmY(layout.qrSplitY) },
			thickness: 0.45 * MM_TO_PT,
			color: cQrCardBorder
		});
		page.drawSvgPath(qrCardPath, {
			x: 0,
			y: pageHeightPt,
			scale: MM_TO_PT,
			borderColor: cQrCardBorder,
			borderWidth: 0.5
		});

		const qrDrawSizePt = layout.qrDrawRect.w * MM_TO_PT;
		const modulePt = qrDrawSizePt / qrMatrix.viewBoxSize;
		const qrOriginXPt = layout.qrDrawRect.x * MM_TO_PT;
		const qrOriginTopYPt = mmY(layout.qrDrawRect.y);

		for (const run of qrMatrix.runs) {
			page.drawRectangle({
				x: qrOriginXPt + (run.col + qrMatrix.quietZone) * modulePt,
				y: qrOriginTopYPt - (run.row + qrMatrix.quietZone + 1) * modulePt,
				width: run.length * modulePt,
				height: modulePt,
				color: cBlack
			});
		}

		const maxCaptionWidthPt = (layout.qrCard.w - 3.6) * MM_TO_PT;
		if (captionLines.length === 1) {
			drawCenteredText(
				page,
				fontSansBold,
				captionLines[0],
				layout.qrCaptionCenterX * MM_TO_PT,
				mmY(layout.qrCaptionSingleY),
				8.4,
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
				8.4,
				cInkPrimary,
				maxCaptionWidthPt
			);
			drawCenteredText(
				page,
				fontSansBold,
				captionLines[1],
				layout.qrCaptionCenterX * MM_TO_PT,
				mmY(layout.qrCaptionLine2Y),
				8.4,
				cInkPrimary,
				maxCaptionWidthPt
			);
		}
	}

	return pdfDoc.save();
}
