import type { RequestEvent } from '@sveltejs/kit';
import { describe, expect, it } from 'vitest';
import { getClientIp, parseTagIdParam } from './auth.js';

function makeEvent(headers: Record<string, string>, directIp = '127.0.0.1'): RequestEvent {
	return {
		request: new Request('https://grad.dav-beispiel.de/api/auth/login', { headers }),
		getClientAddress: () => directIp
	} as unknown as RequestEvent;
}

describe('getClientIp anti-spoofing', () => {
	it('ignores proxy headers completely when trustProxy is false', () => {
		const event = makeEvent(
			{ 'x-forwarded-for': '203.0.113.5', 'x-real-ip': '203.0.113.6' },
			'198.51.100.10'
		);
		expect(getClientIp(event, false)).toBe('198.51.100.10');
	});

	it('extracts the rightmost trusted hop from X-Forwarded-For to block client spoofing', () => {
		const event = makeEvent({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8, 203.0.113.42' }, '127.0.0.1');
		expect(getClientIp(event, true, 1)).toBe('203.0.113.42');
		expect(getClientIp(event, true, 2)).toBe('5.6.7.8');
	});

	it('falls back to X-Real-IP and then direct client address when XFF is absent', () => {
		expect(getClientIp(makeEvent({ 'x-real-ip': '203.0.113.77' }, '127.0.0.1'), true)).toBe(
			'203.0.113.77'
		);
		expect(getClientIp(makeEvent({}, '198.51.100.20'), true)).toBe('198.51.100.20');
	});
});

describe('parseTagIdParam', () => {
	it('accepts canonical positive tag IDs within bounds and rejects invalid values', () => {
		expect(parseTagIdParam('1', 150)).toBe(1);
		expect(parseTagIdParam('42', 150)).toBe(42);
		expect(parseTagIdParam('150', 150)).toBe(150);
		expect(parseTagIdParam('0', 150)).toBeNull();
		expect(parseTagIdParam('07', 150)).toBeNull();
		expect(parseTagIdParam('151', 150)).toBeNull();
		expect(parseTagIdParam('abc', 150)).toBeNull();
	});
});
