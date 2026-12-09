import { getConfig } from '#lib/server/config.js';
import { getRepository } from '#lib/server/db/index.js';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => {
	const config = getConfig();
	const repo = getRepository();
	const activeCycle = repo.getActiveCycle();

	return {
		sectionName: config.sectionName,
		sectionNumber: config.sectionNumber,
		maxTagId: config.maxTagId,
		imprintUrl: config.imprintUrl,
		privacyUrl: config.privacyUrl,
		isMemberLoggedIn: locals.member !== null,
		isAdmin: locals.isAdmin,
		activeCycle,
		normalization: {
			mode: config.memberIdMode,
			digits: config.memberIdDigits
		}
	};
};
