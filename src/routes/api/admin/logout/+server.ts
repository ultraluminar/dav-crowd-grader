import { json } from '@sveltejs/kit';
import { ADMIN_SESSION_COOKIE, clearAdminSessionCookie } from '#lib/server/auth.js';
import { getConfig } from '#lib/server/config.js';
import { hashSessionToken } from '#lib/server/crypto.js';
import { getRepository } from '#lib/server/db/index.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ cookies }) => {
	const config = getConfig();
	const rawToken = cookies.get(ADMIN_SESSION_COOKIE);
	if (rawToken) {
		const repo = getRepository();
		repo.deleteAdminSession(hashSessionToken(rawToken));
	}
	clearAdminSessionCookie(cookies, config);
	return json({ ok: true });
};
