import { json } from '@sveltejs/kit';
import { clearMemberSessionCookie, MEMBER_SESSION_COOKIE } from '#lib/server/auth.js';
import { getConfig } from '#lib/server/config.js';
import { hashSessionToken } from '#lib/server/crypto.js';
import { getRepository } from '#lib/server/db/index.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ cookies }) => {
	const config = getConfig();
	const rawToken = cookies.get(MEMBER_SESSION_COOKIE);
	if (rawToken) {
		const repo = getRepository();
		repo.deleteMemberSession(hashSessionToken(rawToken));
	}
	clearMemberSessionCookie(cookies, config);
	return json({ ok: true });
};
