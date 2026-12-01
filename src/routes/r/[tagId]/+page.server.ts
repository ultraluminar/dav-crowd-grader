import { error } from '@sveltejs/kit';
import { parseTagIdParam } from '#lib/server/auth.js';
import { getConfig } from '#lib/server/config.js';
import { computeVoterKey } from '#lib/server/crypto.js';
import { getRepository } from '#lib/server/db/index.js';
import { computeGradeStats } from '#lib/shared/uiaa.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params }) => {
	const config = getConfig();
	const tagId = parseTagIdParam(params.tagId, config.maxTagId);

	if (tagId === null) {
		error(
			404,
			`Schild-Nummer "${params.tagId}" liegt außerhalb des gültigen Bereichs (1–${config.maxTagId}).`
		);
	}

	const repo = getRepository();
	const activeCycle = repo.getActiveCycle();
	const tagEpoch = repo.getTagEpoch(activeCycle.id, tagId);
	const rawGrades = repo.getTagGrades(activeCycle.id, tagId, tagEpoch);
	const stats = computeGradeStats(rawGrades, config.grades, config.minConfidenceVotes);

	let userGradeIndex: number | null = null;
	if (locals.member) {
		const voterKey = computeVoterKey(locals.member.memberHash, activeCycle.id, config.votePepper);
		userGradeIndex = repo.getUserVote(activeCycle.id, tagId, tagEpoch, voterKey);
	}

	return {
		tagId,
		grades: config.grades,
		stats,
		userGradeIndex
	};
};
