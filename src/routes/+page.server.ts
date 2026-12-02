import { redirect } from '@sveltejs/kit';
import { getConfig } from '#lib/server/config.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => {
	const rawTag = url.searchParams.get('tagId');
	if (rawTag !== null) {
		const cleaned = rawTag
			.trim()
			.replace(/^#/, '')
			.replace(/^0+(?=\d)/, '');
		const config = getConfig();
		if (/^[1-9]\d{0,4}$/.test(cleaned)) {
			const parsed = Number.parseInt(cleaned, 10);
			if (parsed >= 1 && parsed <= config.maxTagId) {
				redirect(303, `/r/${parsed}`);
			}
		}
	}
	return {};
};
