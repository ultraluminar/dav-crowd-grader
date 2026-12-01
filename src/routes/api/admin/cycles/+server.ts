import { json } from '@sveltejs/kit';
import { getRepository } from '#lib/server/db/index.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals, request }) => {
	if (!locals.isAdmin) {
		return json({ error: 'Admin-Anmeldung erforderlich.' }, { status: 401 });
	}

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
			{ error: 'Bitte bestätige den Start eines neuen Umschraub-Zyklus explizit.' },
			{ status: 400 }
		);
	}

	const rawLabel =
		typeof body === 'object' && body !== null && 'label' in body
			? (body as { label?: unknown }).label
			: undefined;

	const label = typeof rawLabel === 'string' ? rawLabel : undefined;

	const repo = getRepository();
	const activeCycle = repo.startNewCycle(label);
	const cycles = repo.listCyclesWithStats();

	return json({
		ok: true,
		activeCycle,
		cycles
	});
};
