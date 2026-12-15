import { redirect } from '@sveltejs/kit';
import { getConfig } from '#lib/server/config.js';
import { MAX_QR_BASE_URL_LENGTH } from '#lib/shared/qr.js';
import {
	clampHoldClearanceMm,
	DEFAULT_HOLD_CLEARANCE_MM,
	DEFAULT_ROUTE_SIGN_CAPTION,
	deriveRouteSignSectionSubtitle,
	MAX_ROUTE_SIGN_CAPTION_LENGTH,
	MAX_ROUTE_SIGN_SECTION_LENGTH
} from '#lib/shared/route-sign.js';
import { clampSampleTagId, DEFAULT_POSTER_SAMPLE_TAG_ID } from '#lib/shared/wall-poster.js';
import type { PageServerLoad } from './$types';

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

export const load: PageServerLoad = ({ locals, url }) => {
	if (!locals.isAdmin) {
		redirect(302, '/admin');
	}

	const config = getConfig();

	const initialBaseUrl = parseSafeBaseUrl(url.searchParams.get('baseUrl'), config.publicBaseUrl);

	const defaultSubtitle = deriveRouteSignSectionSubtitle(config.sectionName);
	const rawSection = url.searchParams.get('section');
	const initialSectionSubtitle =
		rawSection !== null
			? rawSection.trim().slice(0, MAX_ROUTE_SIGN_SECTION_LENGTH)
			: defaultSubtitle;

	const rawTag = url.searchParams.get('tag');
	const initialSampleTagId =
		rawTag !== null && /^\d+$/.test(rawTag.trim())
			? clampSampleTagId(Number.parseInt(rawTag.trim(), 10), config.maxTagId)
			: clampSampleTagId(DEFAULT_POSTER_SAMPLE_TAG_ID, config.maxTagId);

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
		initialBaseUrl,
		initialSectionSubtitle,
		initialSampleTagId,
		initialCaption,
		initialHoldClearanceMm,
		maxTagId: config.maxTagId,
		memberIdDigits: config.memberIdDigits,
		sessionTtlDays: config.sessionTtlDays,
		minConfidenceVotes: config.minConfidenceVotes
	};
};
