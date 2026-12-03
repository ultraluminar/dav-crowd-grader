import { json } from '@sveltejs/kit';
import { getClientIp, setAdminSessionCookie } from '#lib/server/auth.js';
import { getConfig } from '#lib/server/config.js';
import { generateSessionToken, hashSessionToken, verifyAdminPassword } from '#lib/server/crypto.js';
import { getRepository } from '#lib/server/db/index.js';
import { adminLoginGlobalLimiter, adminLoginIpLimiter } from '#lib/server/rate-limit.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
	const config = getConfig();
	const clientIp = getClientIp(event, config.trustProxy, config.xffDepth);

	const ipCheck = adminLoginIpLimiter.check(clientIp);
	const globalCheck = adminLoginGlobalLimiter.check('global');
	if (!ipCheck.allowed || !globalCheck.allowed) {
		const retryAfter = Math.max(ipCheck.retryAfterSeconds, globalCheck.retryAfterSeconds);
		const waitMinutes = Math.max(1, Math.ceil(retryAfter / 60));
		return json(
			{
				error: `Zu viele Fehlversuche. Bitte warte ${waitMinutes} ${waitMinutes === 1 ? 'Minute' : 'Minuten'}.`
			},
			{
				status: 429,
				headers: { 'Retry-After': String(retryAfter) }
			}
		);
	}

	let body: unknown;
	try {
		body = await event.request.json();
	} catch {
		return json({ error: 'Ungültige Anfrage.' }, { status: 400 });
	}

	const password =
		typeof body === 'object' && body !== null && 'password' in body
			? (body as { password?: unknown }).password
			: undefined;

	if (typeof password !== 'string' || password.length === 0 || password.length > 256) {
		return json({ error: 'Bitte gib das Admin-Passwort ein.' }, { status: 400 });
	}

	const valid = await verifyAdminPassword(password, config.adminPasswordHash);
	if (!valid) {
		adminLoginIpLimiter.record(clientIp);
		adminLoginGlobalLimiter.record('global');
		return json({ error: 'Ungültiges Admin-Passwort.' }, { status: 401 });
	}

	adminLoginIpLimiter.reset(clientIp);

	const repo = getRepository();
	const token = generateSessionToken();
	repo.createAdminSession(hashSessionToken(token), config.adminSessionTtlMinutes);
	setAdminSessionCookie(event.cookies, token, config);

	return json({ ok: true });
};
