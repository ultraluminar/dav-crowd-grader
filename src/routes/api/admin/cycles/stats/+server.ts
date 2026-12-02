import { json } from '@sveltejs/kit';
import { getConfig } from '#lib/server/config.js';
import { getRepository } from '#lib/server/db/index.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals }) => {
	if (!locals.isAdmin) {
		return json({ error: 'Admin-Anmeldung erforderlich.' }, { status: 401 });
	}

	const config = getConfig();
	const repo = getRepository();
	const cycles = repo.listCyclesWithDetailedStats(config.grades);

	return json({
		ok: true,
		cycles
	});
};
