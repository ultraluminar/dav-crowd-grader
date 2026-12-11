import { decodePDFRawStream, PDFArray, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { OFFICIAL_DAV_LOGO } from './dav-logo.js';
import {
	A6_HEIGHT_MM,
	A6_WIDTH_MM,
	buildRouteSignsPdfFilename,
	buildTagRange,
	computeRouteSignLayout,
	DEFAULT_HOLD_CLEARANCE_MM,
	deriveRouteSignSectionSubtitle,
	formatTagSelectionSummary,
	MAX_HOLD_CLEARANCE_MM,
	MIN_HOLD_CLEARANCE_MM,
	MM_TO_PT,
	parseTagSelectionInput,
	splitSignCaptionLines
} from './route-sign.js';
import { generateRouteSignsPdf, sanitizePdfText } from './route-sign-pdf.js';

describe('A6 route sign layout, parsing & vector PDF generator', () => {
	it('loads the official DAV SVG vector paths and configures 30 mm default / 15 mm minimum hold clearance', () => {
		expect(DEFAULT_HOLD_CLEARANCE_MM).toBe(30);
		expect(MIN_HOLD_CLEARANCE_MM).toBe(15);
		expect(OFFICIAL_DAV_LOGO.emblemPath.length).toBeGreaterThan(1000);
		expect(OFFICIAL_DAV_LOGO.wordmarkPath.length).toBeGreaterThan(1000);
		expect(OFFICIAL_DAV_LOGO.brandGreenHex).toBe('#50AE2F');

		const layout = computeRouteSignLayout(30);
		const davScale = layout.davLogoBox.w / OFFICIAL_DAV_LOGO.cropWidth;
		const expectedCapHeightMm = OFFICIAL_DAV_LOGO.wordmarkCapHeight * davScale;
		const actualSubtitleCapHeightMm = (layout.davSubtitleBaseFontPt * 0.688) / MM_TO_PT;
		expect(actualSubtitleCapHeightMm).toBeCloseTo(expectedCapHeightMm, 2);
	});

	it('derives clean section subtitles by stripping redundant DAV prefixes', () => {
		expect(deriveRouteSignSectionSubtitle('DAV Sektion Worms')).toBe('Sektion Worms');
		expect(deriveRouteSignSectionSubtitle('Deutscher Alpenverein Sektion München')).toBe(
			'Sektion München'
		);
		expect(deriveRouteSignSectionSubtitle('DAV - Sektion Musterstadt')).toBe('Sektion Musterstadt');
		expect(deriveRouteSignSectionSubtitle('Sektion Augsburg')).toBe('Sektion Augsburg');
		expect(deriveRouteSignSectionSubtitle('DAV')).toBe('Sektion');
		expect(deriveRouteSignSectionSubtitle('   ')).toBe('Sektion');
	});

	it('parses flexible single-tag lists and inclusive ranges with deduplication and bounds checks', () => {
		const res = parseTagSelectionInput('#4, 17, 10-12; 4 42, abc, 999, 20-15', 150, 10);
		expect(res.tagIds).toEqual([4, 17, 10, 11, 12, 42]);
		expect(res.duplicateCount).toBe(1);
		expect(res.invalidTokens).toEqual(['abc']);
		expect(res.outOfRangeTokens).toEqual(['999', '20-15']);
		expect(res.truncatedCount).toBe(0);

		const truncated = parseTagSelectionInput('1-15', 150, 5);
		expect(truncated.tagIds).toEqual([1, 2, 3, 4, 5]);
		expect(truncated.truncatedCount).toBe(10);

		const spacedRanges = parseTagSelectionInput('4, 10 - 14, #20 – #22', 150, 20);
		expect(spacedRanges.tagIds).toEqual([4, 10, 11, 12, 13, 14, 20, 21, 22]);
		expect(spacedRanges.invalidTokens).toEqual([]);
		expect(spacedRanges.outOfRangeTokens).toEqual([]);

		expect(buildTagRange(1, 5, 150)).toEqual([1, 2, 3, 4, 5]);
		expect(buildTagRange(10, 5, 150)).toEqual([]);
	});

	it('maintains strict A6 bounds, narrow grid gaps, and zero overlap across all hold clearances (15..50 mm)', () => {
		for (let clearance = MIN_HOLD_CLEARANCE_MM; clearance <= MAX_HOLD_CLEARANCE_MM; clearance++) {
			const layout = computeRouteSignLayout(clearance);

			// Tight printer-safe horizontal margins (4.5 mm left/right) and narrow grid gaps
			expect(layout.marginXMm).toBe(4.5);
			expect(layout.gridGapMm).toBeLessThanOrEqual(2.0);
			expect(layout.davLogoBox.x).toBeGreaterThanOrEqual(4.5);
			expect(layout.tagNumberRightX).toBeLessThanOrEqual(A6_WIDTH_MM - 4.5);
			expect(layout.dividerGreenEndX).toBeCloseTo(layout.davLogoBox.x + layout.davLogoBox.w, 2);

			// Top hold clearance respected strictly
			expect(layout.davLogoBox.y).toBe(clearance);

			// Strict top-to-bottom non-overlapping rows
			expect(layout.dividerY).toBeGreaterThan(layout.davSubtitlePos.y);
			expect(layout.einstiegBox.y).toBeGreaterThan(layout.dividerY);
			expect(layout.einstiegBox.x + layout.einstiegBox.w).toBeLessThan(layout.schrauberBox.x);
			expect(layout.schrauberBox.x + layout.schrauberBox.w).toBeLessThanOrEqual(A6_WIDTH_MM - 4.5);

			expect(layout.schwierigkeitBox.y).toBeGreaterThan(
				layout.einstiegBox.y + layout.einstiegBox.h
			);
			expect(layout.schwierigkeitBox.x + layout.schwierigkeitBox.w).toBeLessThan(layout.qrCard.x);
			expect(layout.qrCard.x + layout.qrCard.w).toBeLessThanOrEqual(A6_WIDTH_MM - 4.5);
			expect(layout.schwierigkeitBox.y + layout.schwierigkeitBox.h).toBeLessThanOrEqual(
				A6_HEIGHT_MM - 4.5
			);
			expect(layout.qrCard.y + layout.qrCard.h).toBeLessThanOrEqual(A6_HEIGHT_MM - 4.5);

			// Single unified QR card: QR code sits directly inside the white upper section above qrSplitY
			expect(layout.qrDrawRect.w).toBeGreaterThanOrEqual(26);
			expect(layout.qrDrawRect.x).toBeGreaterThan(layout.qrCard.x);
			expect(layout.qrDrawRect.x + layout.qrDrawRect.w).toBeLessThan(
				layout.qrCard.x + layout.qrCard.w
			);
			expect(layout.qrDrawRect.y).toBeGreaterThan(layout.qrCard.y);
			expect(layout.qrDrawRect.y + layout.qrDrawRect.h).toBeLessThan(layout.qrSplitY);
			expect(layout.qrCaptionLine2Y).toBeLessThan(layout.qrCard.y + layout.qrCard.h);
		}
	});

	it('formats selection summaries, PDF filenames, caption lines, and Unicode PDF text safely', () => {
		expect(formatTagSelectionSummary([1, 2, 3, 4])).toBe('#1–#4');
		expect(formatTagSelectionSummary([4, 17, 42])).toBe('#4, #17, #42');
		expect(buildRouteSignsPdfFilename([7])).toBe('routenschild-a6-7.pdf');
		expect(buildRouteSignsPdfFilename([1, 2, 3, 4, 5])).toBe('routenschilder-a6-1-5.pdf');
		expect(buildRouteSignsPdfFilename([4, 17, 42])).toBe('routenschilder-a6-4-17-42.pdf');

		expect(splitSignCaptionLines('Route bewerten')).toEqual(['Route bewerten']);
		expect(splitSignCaptionLines('Grad bewerten & ansehen')).toEqual([
			'Grad bewerten',
			'& ansehen'
		]);

		expect(sanitizePdfText('Sektion München-Überlingen · Straße – 100 €')).toBe(
			'Sektion München-Überlingen · Straße – 100 €'
		);
		expect(sanitizePdfText('Sektion Čechy 🏔️')).toBe('Sektion Čechy ');
	});

	it('generates a valid DIN A6 multi-page vector PDF with embedded Plus Jakarta Sans & JetBrains Mono fonts', async () => {
		const pdfBytes = await generateRouteSignsPdf({
			tagIds: [4, 17, 142],
			baseUrl: 'https://grad.dav-worms.de',
			sectionSubtitle: 'Sektion Worms-Überlingen 🏔️',
			caption: 'Grad bewerten & ansehen',
			holdClearanceMm: 30
		});

		expect(pdfBytes.byteLength).toBeGreaterThan(5000);
		expect(new TextDecoder().decode(pdfBytes.slice(0, 5))).toBe('%PDF-');

		const loaded = await PDFDocument.load(pdfBytes);
		expect(loaded.getPageCount()).toBe(3);

		const expectedWidthPt = A6_WIDTH_MM * MM_TO_PT;
		const expectedHeightPt = A6_HEIGHT_MM * MM_TO_PT;
		for (const page of loaded.getPages()) {
			const { width, height } = page.getSize();
			expect(width).toBeCloseTo(expectedWidthPt, 1);
			expect(height).toBeCloseTo(expectedHeightPt, 1);
		}
	});

	it('omits the section subtitle in PDF output and author metadata when cleared', async () => {
		const extractPageStreamText = async (bytes: Uint8Array): Promise<string> => {
			const doc = await PDFDocument.load(bytes);
			const contents = doc.getPage(0).node.lookup(PDFName.of('Contents'));
			const streams: PDFRawStream[] = [];
			if (contents instanceof PDFRawStream) {
				streams.push(contents);
			} else if (contents instanceof PDFArray) {
				for (let i = 0; i < contents.size(); i++) {
					const item = contents.lookup(i);
					if (item instanceof PDFRawStream) {
						streams.push(item);
					}
				}
			}
			expect(streams.length).toBeGreaterThan(0);
			return streams
				.map((s) => new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()))
				.join('\n');
		};

		const withSubtitleBytes = await generateRouteSignsPdf({
			tagIds: [7],
			baseUrl: 'https://grad.dav-worms.de',
			sectionSubtitle: 'Sektion Worms',
			caption: ''
		});
		const withoutSubtitleBytes = await generateRouteSignsPdf({
			tagIds: [7],
			baseUrl: 'https://grad.dav-worms.de',
			sectionSubtitle: '   ',
			caption: ''
		});

		const loaded = await PDFDocument.load(withoutSubtitleBytes);
		expect(loaded.getPageCount()).toBe(1);
		expect(loaded.getAuthor()).toBe('Deutscher Alpenverein');

		// With subsetted TTF fonts, drawing the extra subtitle adds a TJ/Tj text operator block
		const withTjCount =
			(await extractPageStreamText(withSubtitleBytes)).match(/\bTj\b/g)?.length ?? 0;
		const withoutTjCount =
			(await extractPageStreamText(withoutSubtitleBytes)).match(/\bTj\b/g)?.length ?? 0;
		expect(withTjCount).toBe(withoutTjCount + 1);
	});
});
