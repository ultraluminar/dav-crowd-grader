import type { Cookies, RequestEvent } from '@sveltejs/kit';
import type { AppConfig } from './config.js';

export const MEMBER_SESSION_COOKIE = 'dav_cg_member';
export const ADMIN_SESSION_COOKIE = 'dav_cg_admin';

export function setMemberSessionCookie(cookies: Cookies, token: string, config: AppConfig): void {
	cookies.set(MEMBER_SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		secure: config.isHttps,
		sameSite: 'lax',
		maxAge: config.sessionTtlDays * 24 * 60 * 60
	});
}

export function clearMemberSessionCookie(cookies: Cookies, config: AppConfig): void {
	cookies.delete(MEMBER_SESSION_COOKIE, {
		path: '/',
		httpOnly: true,
		secure: config.isHttps,
		sameSite: 'lax'
	});
}

export function setAdminSessionCookie(cookies: Cookies, token: string, config: AppConfig): void {
	cookies.set(ADMIN_SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		secure: config.isHttps,
		sameSite: 'lax',
		maxAge: config.adminSessionTtlMinutes * 60
	});
}

export function clearAdminSessionCookie(cookies: Cookies, config: AppConfig): void {
	cookies.delete(ADMIN_SESSION_COOKIE, {
		path: '/',
		httpOnly: true,
		secure: config.isHttps,
		sameSite: 'lax'
	});
}

export function getClientIp(
	event: RequestEvent,
	trustProxy: boolean,
	xffDepth: number = 1
): string {
	if (trustProxy) {
		const xff = event.request.headers.get('x-forwarded-for');
		if (xff) {
			const hops = xff
				.split(',')
				.map((part) => part.trim())
				.filter((part) => part.length > 0);
			if (hops.length > 0) {
				// Proxies append the real peer IP on the right; take the rightmost trusted hop
				// (matches @sveltejs/adapter-node's XFF_DEPTH semantics) to block client spoofing.
				const index = Math.max(0, hops.length - Math.max(1, Math.floor(xffDepth)));
				return hops[index];
			}
		}
		const realIp = event.request.headers.get('x-real-ip')?.trim();
		if (realIp) return realIp;
	}
	try {
		return event.getClientAddress();
	} catch {
		return 'unknown';
	}
}

/**
 * Verifies same-origin for mutating API requests as defense-in-depth CSRF protection
 * alongside SameSite=Lax cookies.
 */
export function isAllowedMutatingOrigin(event: RequestEvent, config: AppConfig): boolean {
	const allowedOrigins = new Set<string>([event.url.origin, config.publicOrigin]);

	const originHeader = event.request.headers.get('origin');
	if (originHeader) {
		return allowedOrigins.has(originHeader);
	}

	const refererHeader = event.request.headers.get('referer');
	if (refererHeader) {
		try {
			return allowedOrigins.has(new URL(refererHeader).origin);
		} catch {
			return false;
		}
	}

	// Reject browser-like mutating calls that omit both Origin and Referer
	// unless sec-fetch-site explicitly confirms same-origin.
	const fetchSite = event.request.headers.get('sec-fetch-site');
	return fetchSite === 'same-origin';
}

export function parseTagIdParam(raw: string, maxTagId: number): number | null {
	if (!/^[1-9]\d{0,4}$/.test(raw)) {
		return null;
	}
	const parsed = Number.parseInt(raw, 10);
	if (!Number.isInteger(parsed) || parsed < 1 || parsed > maxTagId) {
		return null;
	}
	return parsed;
}
