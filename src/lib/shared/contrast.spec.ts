import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function hslToRgb(hDeg: number, sPct: number, lPct: number): [number, number, number] {
	const h = ((hDeg % 360) + 360) % 360;
	const s = sPct / 100;
	const l = lPct / 100;

	const c = (1 - Math.abs(2 * l - 1)) * s;
	const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
	const m = l - c / 2;

	let r: number;
	let g: number;
	let b: number;
	if (h < 60) [r, g, b] = [c, x, 0];
	else if (h < 120) [r, g, b] = [x, c, 0];
	else if (h < 180) [r, g, b] = [0, c, x];
	else if (h < 240) [r, g, b] = [0, x, c];
	else if (h < 300) [r, g, b] = [x, 0, c];
	else [r, g, b] = [c, 0, x];

	return [r + m, g + m, b + m];
}

function relativeLuminance(rgb: [number, number, number]): number {
	const linear = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
	return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(hslA: string, hslB: string): number {
	const parse = (expr: string): [number, number, number] => {
		const match = /^hsl\(\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*\)$/.exec(expr.trim());
		if (!match) {
			throw new Error(`Unsupported color token format: "${expr}"`);
		}
		return hslToRgb(Number(match[1]), Number(match[2]), Number(match[3]));
	};

	const l1 = relativeLuminance(parse(hslA));
	const l2 = relativeLuminance(parse(hslB));
	return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractCssTokens(block: string): Record<string, string> {
	const tokens: Record<string, string> = {};
	const regex = /(--[a-z-]+):\s*(hsl\([^)]+\));/g;
	let match: RegExpExecArray | null;
	while ((match = regex.exec(block)) !== null) {
		tokens[match[1]] = match[2];
	}
	return tokens;
}

describe('WCAG 2.1 AA color contrast audit (src/app.css)', () => {
	const cssPath = path.resolve(import.meta.dirname, '../../app.css');
	const css = fs.readFileSync(cssPath, 'utf8');

	const lightBlock = /:root\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '';
	const explicitDarkBlock = /:root\[data-theme='dark'\]\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '';
	const mediaDarkBlock =
		/@media \(prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme='light'\]\)\s*\{([\s\S]*?)\n\t\}\n\}/.exec(
			css
		)?.[1] ?? '';

	const light = extractCssTokens(lightBlock);
	const dark = extractCssTokens(explicitDarkBlock);
	const mediaDark = extractCssTokens(mediaDarkBlock);

	it('keeps explicit dark mode and prefers-color-scheme dark mode tokens identical', () => {
		expect(Object.keys(dark).length).toBeGreaterThanOrEqual(15);
		expect(mediaDark).toEqual(dark);
	});

	for (const [modeName, tokens] of [
		['Light Mode', light],
		['Dark Mode', dark]
	] as const) {
		it(`meets WCAG 2.1 AA contrast ratios in ${modeName} for gym readability`, () => {
			// Primary text: >= 7.0:1 (AAA) across all surfaces
			expect(contrastRatio(tokens['--text-primary'], tokens['--bg-canvas'])).toBeGreaterThanOrEqual(
				7.0
			);
			expect(
				contrastRatio(tokens['--text-primary'], tokens['--bg-surface'])
			).toBeGreaterThanOrEqual(7.0);
			expect(contrastRatio(tokens['--text-primary'], tokens['--bg-subtle'])).toBeGreaterThanOrEqual(
				7.0
			);

			// Secondary & muted text: >= 4.5:1 (AA) even on subtle tiles
			for (const bg of ['--bg-canvas', '--bg-surface', '--bg-subtle']) {
				expect(contrastRatio(tokens['--text-secondary'], tokens[bg])).toBeGreaterThanOrEqual(4.5);
				expect(contrastRatio(tokens['--text-muted'], tokens[bg])).toBeGreaterThanOrEqual(4.5);
			}

			// Brand buttons, chips, links, banners
			expect(contrastRatio(tokens['--text-on-brand'], tokens['--brand'])).toBeGreaterThanOrEqual(
				4.5
			);
			expect(
				contrastRatio(tokens['--text-on-brand'], tokens['--brand-hover'])
			).toBeGreaterThanOrEqual(4.5);
			expect(contrastRatio(tokens['--brand'], tokens['--bg-surface'])).toBeGreaterThanOrEqual(4.5);
			expect(contrastRatio(tokens['--brand'], tokens['--brand-soft'])).toBeGreaterThanOrEqual(4.5);

			// Semantic status banners (preliminary amber & danger alerts)
			expect(contrastRatio(tokens['--amber-text'], tokens['--amber-bg'])).toBeGreaterThanOrEqual(
				4.5
			);
			expect(contrastRatio(tokens['--danger-text'], tokens['--danger-bg'])).toBeGreaterThanOrEqual(
				4.5
			);

			// WCAG 1.4.11 Non-text Contrast for input boundaries (>= 3.0:1)
			expect(
				contrastRatio(tokens['--border-strong'], tokens['--bg-surface'])
			).toBeGreaterThanOrEqual(3.0);
		});
	}
});
