import { redirect } from '@sveltejs/kit';
import { getConfig } from '#lib/server/config.js';
import {
	DEFAULT_QR_PRESET_ID,
	getQrPreset,
	MAX_QR_BASE_URL_LENGTH,
	MAX_QR_PRINT_BATCH
} from '#lib/shared/qr.js';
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
		const url = new URL(trimmed);
		if (url.protocol === 'https:' || url.protocol === 'http:') {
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
	const preset = getQrPreset(url.searchParams.get('preset') ?? DEFAULT_QR_PRESET_ID);

	const from = clampInt(url.searchParams.get('from'), 1, 1, config.maxTagId);
	const defaultTo = Math.min(config.maxTagId, from + 24);
	const rawTo = clampInt(url.searchParams.get('to'), defaultTo, from, config.maxTagId);
	const to = Math.min(rawTo, from + MAX_QR_PRINT_BATCH - 1);

	const skip = clampInt(url.searchParams.get('skip'), 0, 0, preset.cols * preset.rows - 1);
	const baseUrl = parseSafeBaseUrl(url.searchParams.get('baseUrl'), config.publicBaseUrl);
	const caption = (url.searchParams.get('caption') ?? '').trim().slice(0, 32);

	return {
		initialFrom: from,
		initialTo: to,
		initialPresetId: preset.id,
		initialSkip: skip,
		initialBaseUrl: baseUrl,
		initialCaption: caption,
		maxTagId: config.maxTagId,
		maxPrintBatch: MAX_QR_PRINT_BATCH
	};
};
