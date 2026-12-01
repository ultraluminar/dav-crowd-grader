import { json } from '@sveltejs/kit';
import { parseTagIdParam } from '#lib/server/auth.js';
import { getConfig } from '#lib/server/config.js';
import { computeVoterKey } from '#lib/server/crypto.js';
import { getRepository } from '#lib/server/db/index.js';
import { voteSessionLimiter } from '#lib/server/rate-limit.js';
import { computeGradeStats, isValidGradeIndex } from '#lib/shared/uiaa.js';
import type { RequestHandler } from './$types';

export const PUT: RequestHandler = async ({ locals, params, request }) => {
	if (!locals.member) {
		return json({ error: 'Bitte melde dich zuerst als Mitglied an.' }, { status: 401 });
	}

	const config = getConfig();
	const tagId = parseTagIdParam(params.tagId, config.maxTagId);
	if (tagId === null) {
		return json({ error: 'Unbekannte Schild-Nummer.' }, { status: 404 });
	}

	const limit = voteSessionLimiter.record(locals.member.sessionIdHash);
	if (!limit.allowed) {
		return json(
			{ error: 'Zu viele Bewertungen in kurzer Zeit. Bitte warte kurz.' },
			{ status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
		);
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ error: 'Ungültige Anfrage.' }, { status: 400 });
	}

	const gradeIndex =
		typeof body === 'object' && body !== null && 'gradeIndex' in body
			? (body as { gradeIndex?: unknown }).gradeIndex
			: undefined;

	if (typeof gradeIndex !== 'number' || !isValidGradeIndex(gradeIndex, config.grades)) {
		return json({ error: 'Ungültiger UIAA-Grad.' }, { status: 400 });
	}

	const repo = getRepository();
	const activeCycle = repo.getActiveCycle();
	const tagEpoch = repo.getTagEpoch(activeCycle.id, tagId);
	const voterKey = computeVoterKey(locals.member.memberHash, activeCycle.id, config.votePepper);

	repo.upsertVote(activeCycle.id, tagId, tagEpoch, voterKey, gradeIndex);

	const grades = repo.getTagGrades(activeCycle.id, tagId, tagEpoch);
	const stats = computeGradeStats(grades, config.grades, config.minConfidenceVotes);

	return json({
		ok: true,
		userGradeIndex: gradeIndex,
		stats
	});
};

export const DELETE: RequestHandler = ({ locals, params }) => {
	if (!locals.member) {
		return json({ error: 'Bitte melde dich zuerst als Mitglied an.' }, { status: 401 });
	}

	const config = getConfig();
	const tagId = parseTagIdParam(params.tagId, config.maxTagId);
	if (tagId === null) {
		return json({ error: 'Unbekannte Schild-Nummer.' }, { status: 404 });
	}

	const limit = voteSessionLimiter.record(locals.member.sessionIdHash);
	if (!limit.allowed) {
		return json(
			{ error: 'Zu viele Anfragen in kurzer Zeit. Bitte warte kurz.' },
			{ status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) } }
		);
	}

	const repo = getRepository();
	const activeCycle = repo.getActiveCycle();
	const tagEpoch = repo.getTagEpoch(activeCycle.id, tagId);
	const voterKey = computeVoterKey(locals.member.memberHash, activeCycle.id, config.votePepper);

	repo.deleteVote(activeCycle.id, tagId, tagEpoch, voterKey);

	const grades = repo.getTagGrades(activeCycle.id, tagId, tagEpoch);
	const stats = computeGradeStats(grades, config.grades, config.minConfidenceVotes);

	return json({
		ok: true,
		userGradeIndex: null,
		stats
	});
};
