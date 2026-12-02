import { describe, expect, it } from 'vitest';
import {
	buildTagUrl,
	formatTagDisplayNumber,
	generateQrSvgPath,
	getQrPreset,
	paginateQrStickers,
	QR_PRINT_PRESETS
} from './qr.js';

describe('QR sticker generator helpers', () => {
	it('formats single-digit tag numbers with leading zero and builds shortest canonical URLs', () => {
		expect(formatTagDisplayNumber(1)).toBe('#01');
		expect(formatTagDisplayNumber(9)).toBe('#09');
		expect(formatTagDisplayNumber(10)).toBe('#10');
		expect(formatTagDisplayNumber(125)).toBe('#125');

		expect(buildTagUrl('https://grad.dav-beispiel.de/', 7)).toBe(
			'https://grad.dav-beispiel.de/r/7'
		);
		expect(buildTagUrl('https://grad.dav-beispiel.de', 42)).toBe(
			'https://grad.dav-beispiel.de/r/42'
		);
	});

	it('validates all A4 print presets fit strictly within 210x296.5mm safe print bounds', () => {
		for (const preset of QR_PRINT_PRESETS) {
			const totalWidth =
				preset.marginLeftMm + preset.cols * preset.widthMm + (preset.cols - 1) * preset.colGapMm;
			const totalHeight =
				preset.marginTopMm + preset.rows * preset.heightMm + (preset.rows - 1) * preset.rowGapMm;

			expect(totalWidth).toBeLessThanOrEqual(210);
			expect(totalHeight).toBeLessThanOrEqual(296.5);
			expect(preset.qrSizeMm).toBeLessThanOrEqual(Math.min(preset.widthMm, preset.heightMm));
		}

		expect(getQrPreset('avery-45x25').id).toBe('avery-45x25');
		expect(getQrPreset('unknown-preset').id).toBe('cut-35x45');
	});

	it('generates valid Error-Correction-H vector SVG path data with quiet zone', () => {
		const svg = generateQrSvgPath('https://grad.dav-beispiel.de/r/42', 3);
		expect(svg.moduleCount).toBeGreaterThanOrEqual(21);
		expect(svg.viewBoxSize).toBe(svg.moduleCount + 6);
		expect(svg.pathData.startsWith('M')).toBe(true);
		expect(svg.pathData.length).toBeGreaterThan(100);
	});

	it('paginates stickers cleanly with optional skipped leading slots on partially used label sheets', () => {
		const pages = paginateQrStickers(1, 6, 4, 2);
		expect(pages).toHaveLength(2);
		expect(pages[0].map((s) => s.tagId)).toEqual([null, null, 1, 2]);
		expect(pages[1].map((s) => s.tagId)).toEqual([3, 4, 5, 6]);
	});
});
