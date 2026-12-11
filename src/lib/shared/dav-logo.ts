import davLogoSvgRaw from '#lib/assets/dav-logo.svg?raw';

export interface OfficialDavLogo {
	/** Cropped top-left X offset inside the original DAVLogo-cl_RGB.svg viewBox. */
	cropX: number;
	/** Cropped top-left Y offset inside the original DAVLogo-cl_RGB.svg viewBox. */
	cropY: number;
	/** Cropped width of both the green emblem box and the "Deutscher Alpenverein" wordmark. */
	cropWidth: number;
	/** Total cropped height from top of green emblem to bottom of "Deutscher Alpenverein" wordmark. */
	fullHeight: number;
	/** Cap-height of "Deutscher Alpenverein" in SVG units (D top 111.96 to baseline 133.29). */
	wordmarkCapHeight: number;
	/** Baseline offset of "Deutscher Alpenverein" below cropY (133.29 - 12.66). */
	wordmarkBaselineOffset: number;
	/** Official DAV RGB brand green from DAVLogo-cl_RGB.svg (#50AE2F). */
	brandGreenHex: string;
	/** Vector path for the green emblem box with organic Edelweiss & "DAV" cutouts. */
	emblemPath: string;
	/** Vector path for the official "Deutscher Alpenverein" wordmark underneath the emblem. */
	wordmarkPath: string;
}

function extractOfficialDavPaths(svgSource: string): { emblemPath: string; wordmarkPath: string } {
	const matches = [...svgSource.matchAll(/<path[^>]*\bd="([^"]+)"/g)].map((m) =>
		m[1].replace(/\s+/g, ' ').trim()
	);
	if (matches.length < 2) {
		throw new Error('Official DAV SVG asset (src/lib/assets/dav-logo.svg) must contain 2 paths.');
	}
	return {
		emblemPath: matches[0],
		wordmarkPath: matches[1]
	};
}

const { emblemPath, wordmarkPath } = extractOfficialDavPaths(davLogoSvgRaw);

/**
 * Official Deutscher Alpenverein vector logo parsed directly from src/lib/assets/dav-logo.svg
 * (DAVLogo-cl_RGB.svg, viewBox 0 0 308.79 148.79, active bounds x=12.66..296.13, y=12.66..140.0).
 */
export const OFFICIAL_DAV_LOGO: OfficialDavLogo = {
	cropX: 12.66,
	cropY: 12.66,
	cropWidth: 283.47,
	fullHeight: 127.34,
	wordmarkCapHeight: 21.33,
	wordmarkBaselineOffset: 120.63,
	brandGreenHex: '#50AE2F',
	emblemPath,
	wordmarkPath
};
