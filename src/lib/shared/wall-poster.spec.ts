import { decodePDFRawStream, PDFArray, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { buildTagUrl } from './qr.js';
import { MAX_HOLD_CLEARANCE_MM, MIN_HOLD_CLEARANCE_MM, MM_TO_PT } from './route-sign.js';
import {
	A4_HEIGHT_MM,
	A4_WIDTH_MM,
	buildExampleMemberSuffix,
	buildWallPosterCopy,
	clampSampleTagId,
	computeWallPosterLayout,
	fitMonoDisplayText,
	formatPosterDisplayUrl,
	formatSessionTtlLabel,
	parseRichSegments,
	WALL_POSTER_PDF_FILENAME,
	wrapRichLines
} from './wall-poster.js';
import {
	EDDING_SAMPLE_EINSTIEG,
	EDDING_SAMPLE_SCHRAUBER,
	EDDING_SAMPLE_SCHWIERIGKEIT
} from './wall-poster-artwork.js';
import { generateWallPosterPdf } from './wall-poster-pdf.js';

describe('DIN A4 wall poster layout, copy & vector PDF generator', () => {
	it('formats display URLs, member examples, TTL labels, and sample tag bounds cleanly', () => {
		expect(formatPosterDisplayUrl('https://grad.dav-worms.de/')).toBe('grad.dav-worms.de');
		expect(formatPosterDisplayUrl('http://localhost:5173/klettern/')).toBe(
			'localhost:5173/klettern'
		);
		expect(buildExampleMemberSuffix(6)).toBe('137264');
		expect(buildExampleMemberSuffix(4)).toBe('7264');
		expect(buildExampleMemberSuffix(8)).toBe('00137264');
		expect(formatSessionTtlLabel(180)).toBe('180 Tage');
		expect(formatSessionTtlLabel(1)).toBe('1 Tag');
		expect(clampSampleTagId(42, 150)).toBe(42);
		expect(clampSampleTagId(999, 50)).toBe(50);
		expect(clampSampleTagId(-5, 50)).toBe(1);
		expect(WALL_POSTER_PDF_FILENAME).toBe('anleitung-routenschilder-a4.pdf');

		// Short domain stays untouched; overly long domain scales to minPt and truncates safely with ellipsis
		const shortHost = fitMonoDisplayText('grad.dav-worms.de', 24.4, 5.7, 3.8);
		expect(shortHost.text).toBe('grad.dav-worms.de');
		const longHost = fitMonoDisplayText(
			'grad.dav-sektion-musterstadt-oberbayern.de/klettern',
			24.4,
			5.7,
			3.8
		);
		expect(longHost.fontSizePt).toBe(3.8);
		expect(longHost.text.endsWith('…')).toBe(true);
		expect(longHost.text.length).toBeLessThanOrEqual(30);
	});

	it('produces timeless German wall-poster copy with two-line Median footer and dynamic config values', () => {
		const copy = buildWallPosterCopy({
			sampleTagId: 42,
			memberIdDigits: 6,
			sessionTtlDays: 180,
			minConfidenceVotes: 3
		});

		expect(copy.headlineLine1).toBe('So funktionieren');
		expect(copy.headlineLine2).toBe('unsere Routenschilder');
		expect(copy.headlineLine2).not.toContain('neuen');
		expect(copy.callouts[0].title).toBe('Schild-Nummer (#42)');
		expect(copy.callouts[0].body).toContain('Feste individuelle Nummer');
		expect(copy.callouts[1].body).toBe('Handschriftlich direkt auf dem Schild eingetragen.');
		expect(copy.callouts[3].body).toContain('Richtwert handschriftlich an der Wand.');
		expect(copy.steps[1].body).toContain('**DAV-Mitgliedsnummer**');
		expect(copy.steps[1].body).toContain('**Nachnamen**');
		expect(copy.steps[1].body).toContain('**180 Tage**');
		expect(copy.medianHeading).toBe('Warum der Median?');
		expect(copy.medianFooterLine1).toBe('Einzelne Extremwertungen verzerren den Wert nicht.');
		expect(copy.medianFooterLine2).toBe(
			'Unter **3 Stimmen** erscheint der Hinweis **„Vorläufig“**.'
		);
		expect(copy.privacyBullet1).toContain(
			'Nummer & Name werden auf dem Handy verschlüsselt – keine Daten im Klartext auf dem Server.'
		);

		// When minConfidenceVotes is 1, the "Vorläufig" threshold never triggers and line 2 is omitted
		const noProvisional = buildWallPosterCopy({ sampleTagId: 7, minConfidenceVotes: 1 });
		expect(noProvisional.callouts[0].title).toBe('Schild-Nummer (#07)');
		expect(noProvisional.medianFooterLine2).toBeNull();
	});

	it('parses rich bold spans and wraps pure-SVG lines without dropping words', () => {
		const segments = parseRichSegments('Ohne **App**, direkt im **Browser**.');
		expect(segments).toEqual([
			{ text: 'Ohne ', bold: false },
			{ text: 'App', bold: true },
			{ text: ', direkt im ', bold: false },
			{ text: 'Browser', bold: true },
			{ text: '.', bold: false }
		]);

		const lines = wrapRichLines(
			'Handykamera draufhalten – aktuelle **Gemeinschaftsbewertung** ansehen & selbst bewerten.',
			78,
			10.5
		);
		expect(lines.length).toBeGreaterThanOrEqual(2);
		expect(lines.length).toBeLessThanOrEqual(4);
		const joined = lines.map((l) => l.map((s) => s.text).join('')).join(' ');
		expect(joined).toBe(
			'Handykamera draufhalten – aktuelle Gemeinschaftsbewertung ansehen & selbst bewerten.'
		);
	});

	it('maintains strict DIN A4 bounds, valid artwork vectors, and non-overlapping bands across all hold clearances (15..50 mm)', () => {
		expect(EDDING_SAMPLE_EINSTIEG.path.length).toBeGreaterThan(200);
		expect(EDDING_SAMPLE_SCHRAUBER.path.length).toBeGreaterThan(1000);
		expect(EDDING_SAMPLE_SCHWIERIGKEIT.path.length).toBeGreaterThan(500);

		for (let clearance = MIN_HOLD_CLEARANCE_MM; clearance <= MAX_HOLD_CLEARANCE_MM; clearance++) {
			const layout = computeWallPosterLayout(clearance);

			expect(layout.pageWidthMm).toBe(A4_WIDTH_MM);
			expect(layout.pageHeightMm).toBe(A4_HEIGHT_MM);
			expect(layout.marginXMm).toBe(12);
			expect(layout.heroBox.y).toBeGreaterThan(layout.leadLineY);
			expect(layout.signOriginX + layout.signWidthMm).toBeLessThan(layout.calloutX);
			expect(layout.schwierigkeitDropY).toBeLessThan(layout.heroBox.y + layout.heroBox.h);

			// Staggered pointer lanes stay cleanly inside the gap between sign and callouts with zero vertical overlap
			const signRight = layout.signOriginX + layout.signWidthMm;
			for (const midX of layout.pointerMidXs) {
				expect(midX).toBeGreaterThan(signRight + 2.0);
				expect(midX).toBeLessThan(layout.calloutX - 2.0);
			}
			expect(layout.pointerMidXs[0]).toBeLessThan(layout.pointerMidXs[1]);
			expect(layout.pointerMidXs[1]).toBeLessThan(layout.pointerMidXs[2]);
			// Pointer 3 (QR card) and Pointer 4 (Schwierigkeit) share lane 3 but stay strictly separated vertically
			expect(layout.qrCardAnchor.y).toBeLessThan(
				layout.calloutYTops[3] + layout.calloutBadgeRadiusMm
			);
			expect(layout.cardsY).toBeGreaterThan(layout.heroBox.y + layout.heroBox.h);
			expect(layout.bottomY).toBeGreaterThan(layout.cardsY + layout.cardsHeightMm);
			expect(layout.bottomY + layout.bottomHeightMm).toBeLessThanOrEqual(A4_HEIGHT_MM - 10);

			// Handwriting placements sit strictly inside the miniature A6 sign
			for (const art of [
				layout.eddingEinstieg,
				layout.eddingSchrauber,
				layout.eddingSchwierigkeit
			]) {
				expect(art.scale).toBeGreaterThan(0);
				expect(art.x).toBeGreaterThan(layout.signOriginX);
				expect(art.x + art.artwork.width * art.scale).toBeLessThan(
					layout.signOriginX + layout.signWidthMm
				);
				expect(art.y).toBeGreaterThan(layout.signOriginY);
				expect(art.y + art.artwork.height * art.scale).toBeLessThan(
					layout.signOriginY + layout.signHeightMm
				);
			}
		}
	});

	it('generates a valid single-page DIN A4 vector PDF with canonical /r/<id> & root QR codes and omits empty subtitles cleanly', async () => {
		const extractPageStreamText = async (bytes: Uint8Array): Promise<string> => {
			const doc = await PDFDocument.load(bytes);
			const contents = doc.getPage(0).node.lookup(PDFName.of('Contents'));
			const streams: PDFRawStream[] = [];
			if (contents instanceof PDFRawStream) {
				streams.push(contents);
			} else if (contents instanceof PDFArray) {
				for (let i = 0; i < contents.size(); i++) {
					const item = contents.lookup(i);
					if (item instanceof PDFRawStream) streams.push(item);
				}
			}
			expect(streams.length).toBeGreaterThan(0);
			return streams
				.map((s) => new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()))
				.join('\n');
		};

		const baseUrl = 'https://grad.dav-worms.de';
		expect(buildTagUrl(baseUrl, 42)).toBe('https://grad.dav-worms.de/r/42');

		const withSubtitle = await generateWallPosterPdf({
			baseUrl,
			sectionSubtitle: 'Sektion Worms',
			sampleTagId: 42,
			maxTagId: 150,
			caption: 'Grad bewerten & ansehen',
			holdClearanceMm: 30,
			memberIdDigits: 6,
			sessionTtlDays: 180,
			minConfidenceVotes: 3
		});

		expect(withSubtitle.byteLength).toBeGreaterThan(20_000);
		expect(new TextDecoder().decode(withSubtitle.slice(0, 5))).toBe('%PDF-');

		const loaded = await PDFDocument.load(withSubtitle);
		expect(loaded.getPageCount()).toBe(1);
		expect(loaded.getAuthor()).toBe('Deutscher Alpenverein Sektion Worms');

		const { width, height } = loaded.getPage(0).getSize();
		expect(width).toBeCloseTo(A4_WIDTH_MM * MM_TO_PT, 1);
		expect(height).toBeCloseTo(A4_HEIGHT_MM * MM_TO_PT, 1);

		const withoutSubtitle = await generateWallPosterPdf({
			baseUrl,
			sectionSubtitle: '   ',
			sampleTagId: 42,
			minConfidenceVotes: 3
		});
		const loadedEmpty = await PDFDocument.load(withoutSubtitle);
		expect(loadedEmpty.getPageCount()).toBe(1);
		expect(loadedEmpty.getAuthor()).toBe('Deutscher Alpenverein');

		// Removing sectionSubtitle removes both subtitle text operators (header + miniature A6 sign)
		const withTj = (await extractPageStreamText(withSubtitle)).match(/\bTj\b/g)?.length ?? 0;
		const withoutTj = (await extractPageStreamText(withoutSubtitle)).match(/\bTj\b/g)?.length ?? 0;
		expect(withTj).toBe(withoutTj + 2);

		// Long section domain + max hold clearance (50 mm) still generates a clean 1-page A4 PDF
		const longDomainPdf = await generateWallPosterPdf({
			baseUrl: 'https://grad.dav-sektion-musterstadt-oberbayern.de/klettern',
			sectionSubtitle: 'Sektion Musterstadt-Oberbayern',
			sampleTagId: 142,
			holdClearanceMm: MAX_HOLD_CLEARANCE_MM
		});
		const loadedLong = await PDFDocument.load(longDomainPdf);
		expect(loadedLong.getPageCount()).toBe(1);
	});
});
