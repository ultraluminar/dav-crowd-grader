import { redirect } from '@sveltejs/kit';
import { getConfig } from '#lib/server/config.js';
import { MAX_QR_BASE_URL_LENGTH } from '#lib/shared/qr.js';
import {
	clampHoldClearanceMm,
	DEFAULT_HOLD_CLEARANCE_MM,
	DEFAULT_ROUTE_SIGN_CAPTION,
	deriveRouteSignSectionSubtitle,
	MAX_ROUTE_SIGN_BATCH,
	MAX_ROUTE_SIGN_CAPTION_LENGTH,
	MAX_ROUTE_SIGN_SECTION_LENGTH,
	type RouteSignSelectionMode
} from '#lib/shared/route-sign.js';
import type { PageServerLoad } from './$types';

function clampInt(raw: string | null, fallback: number, min: number, max: number): number {
	if (!raw || !/^-?\d+$/.test(raw.trim())) return fallback;
	const parsed = Number.parseInt(raw.trim(), 10);
	return Math.min(max, Math.max(min, parsed));
}

function parseSafeBaseUrl(raw: string | null, fallback: string): string {
	if (!raw || raw.trim() === '') return fallback;
	const trimmed = raw.trim().replace(/\/+$/, '');
	if (trimmed.length > MAX_QR_BASE_URL_LENGTH) return fallback;
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
			return trimmed;
		}
	} catch {
		// fall back to configured PUBLIC_BASE_URL
	}
	return fallback;
}

function parseBoundedTagsParam(raw: string | null, maxLength: number = 2000): string {
	const trimmed = (raw ?? '').trim();
	if (trimmed.length <= maxLength) return trimmed;
	const sliced = trimmed.slice(0, maxLength);
	const lastDelim = Math.max(
		sliced.lastIndexOf(','),
		sliced.lastIndexOf(';'),
		sliced.lastIndexOf(' ')
	);
	return lastDelim > 0 ? sliced.slice(0, lastDelim).trim() : sliced;
}

export const load: PageServerLoad = ({ locals, url }) => {
	if (!locals.isAdmin) {
		redirect(302, '/admin');
	}

	const config = getConfig();
	const rawMode = url.searchParams.get('mode');
	const initialMode: RouteSignSelectionMode = rawMode === 'list' ? 'list' : 'range';

	const from = clampInt(url.searchParams.get('from'), 1, 1, config.maxTagId);
	const defaultTo = Math.min(config.maxTagId, from + 9);
	const rawTo = clampInt(url.searchParams.get('to'), defaultTo, from, config.maxTagId);
	const to = Math.min(rawTo, from + MAX_ROUTE_SIGN_BATCH - 1);

	const initialTagsInput = parseBoundedTagsParam(url.searchParams.get('tags'));
	const initialBaseUrl = parseSafeBaseUrl(url.searchParams.get('baseUrl'), config.publicBaseUrl);

	const defaultSubtitle = deriveRouteSignSectionSubtitle(config.sectionName);
	const rawSection = url.searchParams.get('section');
	const initialSectionSubtitle =
		rawSection !== null
			? rawSection.trim().slice(0, MAX_ROUTE_SIGN_SECTION_LENGTH)
			: defaultSubtitle;

	const rawCaption = url.searchParams.get('caption');
	const initialCaption =
		rawCaption !== null
			? rawCaption.trim().slice(0, MAX_ROUTE_SIGN_CAPTION_LENGTH)
			: DEFAULT_ROUTE_SIGN_CAPTION;

	const rawClearance = url.searchParams.get('clearance');
	const initialHoldClearanceMm =
		rawClearance !== null && /^-?\d+$/.test(rawClearance.trim())
			? clampHoldClearanceMm(Number.parseInt(rawClearance.trim(), 10))
			: DEFAULT_HOLD_CLEARANCE_MM;

	return {
		initialMode,
		initialFrom: from,
		initialTo: to,
		initialTagsInput,
		initialBaseUrl,
		initialSectionSubtitle,
		initialCaption,
		initialHoldClearanceMm,
		maxTagId: config.maxTagId,
		maxPrintBatch: MAX_ROUTE_SIGN_BATCH
	};
};
