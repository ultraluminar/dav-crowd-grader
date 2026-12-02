import { json } from '@sveltejs/kit';
import { getConfig } from '#lib/server/config.js';
import { getRepository } from '#lib/server/db/index.js';
import { CycleAlreadyActiveError, CycleNotFoundError } from '#lib/server/db/repository.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals, params, request }) => {
	if (!locals.isAdmin) {
		return json({ error: 'Admin-Anmeldung erforderlich.' }, { status: 401 });
	}

	if (!/^[1-9]\d{0,8}$/.test(params.id)) {
		return json({ error: 'Ungültige Zyklus-ID.' }, { status: 400 });
	}
	const targetCycleId = Number.parseInt(params.id, 10);

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ error: 'Ungültige Anfrage.' }, { status: 400 });
	}

	const confirm =
		typeof body === 'object' && body !== null && 'confirm' in body
			? (body as { confirm?: unknown }).confirm
			: false;

	if (confirm !== true) {
		return json(
			{ error: 'Bitte bestätige die Reaktivierung des Zyklus explizit.' },
			{ status: 400 }
		);
	}

	const config = getConfig();
	const repo = getRepository();
	try {
		const result = repo.reactivateCycle(targetCycleId);
		const cycles = repo.listCyclesWithDetailedStats(config.grades);
		return json({
			ok: true,
			...result,
			cycles
		});
	} catch (err) {
		if (err instanceof CycleNotFoundError) {
			return json({ error: err.message }, { status: 404 });
		}
		if (err instanceof CycleAlreadyActiveError) {
			return json({ error: err.message }, { status: 409 });
		}
		throw err;
	}
};
