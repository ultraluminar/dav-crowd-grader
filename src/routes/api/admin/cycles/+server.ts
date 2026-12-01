import { json } from '@sveltejs/kit';
import { getRepository } from '#lib/server/db/index.js';
import { DuplicateCycleLabelError } from '#lib/server/db/repository.js';
import { MAX_CYCLE_LABEL_LENGTH, normalizeCycleLabel } from '#lib/shared/cycle.js';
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

	if (rawLabel !== undefined && typeof rawLabel !== 'string') {
		return json({ error: 'Ungültige Bezeichnung.' }, { status: 400 });
	}

	const normalized = rawLabel !== undefined ? normalizeCycleLabel(rawLabel) : undefined;
	if (normalized !== undefined && normalized.length === 0) {
		return json(
			{ error: 'Bitte gib eine eindeutige Bezeichnung für den Umschraub-Zyklus ein.' },
			{ status: 400 }
		);
	}
	if (normalized !== undefined && normalized.length > MAX_CYCLE_LABEL_LENGTH) {
		return json(
			{ error: `Die Bezeichnung darf maximal ${MAX_CYCLE_LABEL_LENGTH} Zeichen lang sein.` },
			{ status: 400 }
		);
	}

	const repo = getRepository();
	try {
		const activeCycle = repo.startNewCycle(normalized);
		const cycles = repo.listCyclesWithStats();

		return json({
			ok: true,
			activeCycle,
			cycles
		});
	} catch (err) {
		if (err instanceof DuplicateCycleLabelError) {
			return json(
				{
					error: `Ein Umschraub-Zyklus mit dem Namen „${err.label}“ existiert bereits. Bitte wähle eine eindeutige Bezeichnung.`
				},
				{ status: 409 }
			);
		}
		throw err;
	}
};
