import { getConfig } from '#lib/server/config.js';
import { getRepository } from '#lib/server/db/index.js';
import { getAppVersion } from '#lib/server/version.js';
import { buildDefaultCycleLabel } from '#lib/shared/cycle.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	if (!locals.isAdmin) {
		return {
			authenticated: false as const
		};
	}

	const config = getConfig();
	const repo = getRepository();
	return {
		authenticated: true as const,
		cycles: repo.listCyclesWithDetailedStats(config.grades),
		resetTags: repo.listResetTagsInActiveCycle(),
		memberSync: repo.getMemberSyncInfo(),
		defaultCycleLabel: buildDefaultCycleLabel(),
		publicBaseUrl: config.publicBaseUrl,
		appVersion: getAppVersion()
	};
};
