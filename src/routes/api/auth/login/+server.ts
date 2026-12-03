import { json } from '@sveltejs/kit';
import { getClientIp, setMemberSessionCookie } from '#lib/server/auth.js';
import { getConfig } from '#lib/server/config.js';
import { computeMemberHash, generateSessionToken, hashSessionToken } from '#lib/server/crypto.js';
import { getRepository } from '#lib/server/db/index.js';
import { memberLoginGlobalLimiter, memberLoginIpLimiter } from '#lib/server/rate-limit.js';
import { isValidPreHash } from '#lib/shared/member-hash.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
	const config = getConfig();
	const clientIp = getClientIp(event, config.trustProxy, config.xffDepth);

	const ipCheck = memberLoginIpLimiter.check(clientIp);
	const globalCheck = memberLoginGlobalLimiter.check('global');
	if (!ipCheck.allowed || !globalCheck.allowed) {
		const retryAfter = Math.max(ipCheck.retryAfterSeconds, globalCheck.retryAfterSeconds);
		const waitMinutes = Math.max(1, Math.ceil(retryAfter / 60));
		return json(
			{
				error: `Zu viele Anmeldeversuche. Bitte warte ${waitMinutes} ${waitMinutes === 1 ? 'Minute' : 'Minuten'}.`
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

	const preHash =
		typeof body === 'object' && body !== null && 'preHash' in body
			? (body as { preHash?: unknown }).preHash
			: undefined;

	if (!isValidPreHash(preHash)) {
		return json({ error: 'Ungültiges Anmeldeformat.' }, { status: 400 });
	}

	const repo = getRepository();
	const memberHash = computeMemberHash(preHash, config.memberPepper);

	if (!repo.isMemberAllowed(memberHash)) {
		memberLoginIpLimiter.record(clientIp);
		memberLoginGlobalLimiter.record('global');
		return json(
			{
				error:
					'Mitgliedsnummer oder Nachname nicht gefunden. Bitte prüfe deine Eingabe oder wende dich bei Neueintritt/Namensänderung an die Sektion.'
			},
			{ status: 401 }
		);
	}

	const sessionToken = generateSessionToken();
	const sessionIdHash = hashSessionToken(sessionToken);
	repo.createMemberSession(sessionIdHash, memberHash, config.sessionTtlDays);
	setMemberSessionCookie(event.cookies, sessionToken, config);

	return json({ ok: true });
};
