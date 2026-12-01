import { getRepository } from '#lib/server/db/index.js';
import { buildDefaultCycleLabel } from '#lib/shared/cycle.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	if (!locals.isAdmin) {
		return {
			authenticated: false as const
		};
	}

	const repo = getRepository();
	return {
		authenticated: true as const,
		cycles: repo.listCyclesWithStats(),
		memberSync: repo.getMemberSyncInfo(),
		defaultCycleLabel: buildDefaultCycleLabel()
	};
};
