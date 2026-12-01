import { json } from '@sveltejs/kit';
import { parseTagIdParam } from '#lib/server/auth.js';
import { getConfig } from '#lib/server/config.js';
import { getRepository } from '#lib/server/db/index.js';
import { TagResetUndoError } from '#lib/server/db/repository.js';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals, params }) => {
	if (!locals.isAdmin) {
		return json({ error: 'Admin-Anmeldung erforderlich.' }, { status: 401 });
	}

	const config = getConfig();
	const tagId = parseTagIdParam(params.tagId, config.maxTagId);
	if (tagId === null) {
		return json(
			{ error: `Schild-Nummer muss zwischen 1 und ${config.maxTagId} liegen.` },
			{ status: 404 }
		);
	}

	const repo = getRepository();
	const status = repo.getTagStatusInActiveCycle(tagId);
	return json({ ok: true, status });
};

export const POST: RequestHandler = async ({ locals, params, request }) => {
	if (!locals.isAdmin) {
		return json({ error: 'Admin-Anmeldung erforderlich.' }, { status: 401 });
	}

	const config = getConfig();
	const tagId = parseTagIdParam(params.tagId, config.maxTagId);
	if (tagId === null) {
		return json(
			{ error: `Schild-Nummer muss zwischen 1 und ${config.maxTagId} liegen.` },
			{ status: 404 }
		);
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
			{ error: 'Bitte bestätige den Einzel-Reset für dieses Schild explizit.' },
			{ status: 400 }
		);
	}

	const repo = getRepository();
	const result = repo.resetTagInActiveCycle(tagId);
	const resetTags = repo.listResetTagsInActiveCycle();

	return json({
		ok: true,
		result,
		resetTags
	});
};

export const DELETE: RequestHandler = ({ locals, params }) => {
	if (!locals.isAdmin) {
		return json({ error: 'Admin-Anmeldung erforderlich.' }, { status: 401 });
	}

	const config = getConfig();
	const tagId = parseTagIdParam(params.tagId, config.maxTagId);
	if (tagId === null) {
		return json(
			{ error: `Schild-Nummer muss zwischen 1 und ${config.maxTagId} liegen.` },
			{ status: 404 }
		);
	}

	const repo = getRepository();
	try {
		const result = repo.undoTagResetInActiveCycle(tagId);
		const resetTags = repo.listResetTagsInActiveCycle();
		return json({
			ok: true,
			result,
			resetTags
		});
	} catch (err) {
		if (err instanceof TagResetUndoError) {
			return json({ error: err.message }, { status: 409 });
		}
		throw err;
	}
};
