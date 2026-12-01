import { json } from '@sveltejs/kit';
import { getConfig } from '#lib/server/config.js';
import { computeMemberHash } from '#lib/server/crypto.js';
import { getRepository } from '#lib/server/db/index.js';
import { isValidPreHash } from '#lib/shared/member-hash.js';
import type { RequestHandler } from './$types';

const MAX_SYNC_HASHES = 100_000;

export const PUT: RequestHandler = async ({ locals, request }) => {
	if (!locals.isAdmin) {
		return json({ error: 'Admin-Anmeldung erforderlich.' }, { status: 401 });
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ error: 'Ungültige Anfrage.' }, { status: 400 });
	}

	const preHashes =
		typeof body === 'object' && body !== null && 'preHashes' in body
			? (body as { preHashes?: unknown }).preHashes
			: undefined;

	if (!Array.isArray(preHashes)) {
		return json({ error: 'Liste der Pre-Hashes fehlt.' }, { status: 400 });
	}

	if (preHashes.length === 0) {
		return json(
			{ error: 'Die Hash-Liste ist leer. Ein leerer Sync wird aus Sicherheitsgründen abgelehnt.' },
			{ status: 400 }
		);
	}

	if (preHashes.length > MAX_SYNC_HASHES) {
		return json(
			{ error: `Maximal ${MAX_SYNC_HASHES.toLocaleString('de-DE')} Einträge pro Sync erlaubt.` },
			{ status: 400 }
		);
	}

	const config = getConfig();
	const memberHashes: string[] = [];

	for (const entry of preHashes) {
		if (!isValidPreHash(entry)) {
			return json(
				{ error: 'Mindestens ein Eintrag in der Hash-Liste hat kein gültiges SHA-256-Format.' },
				{ status: 400 }
			);
		}
		memberHashes.push(computeMemberHash(entry, config.memberPepper));
	}

	const repo = getRepository();
	const result = repo.syncAllowedMembers(memberHashes);

	return json({
		ok: true,
		count: result.count,
		syncedAt: result.syncedAt
	});
};
