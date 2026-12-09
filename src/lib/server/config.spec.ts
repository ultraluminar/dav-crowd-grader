import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';
import { hashAdminPassword } from './crypto.js';

describe('loadConfig', () => {
	it('applies safe dev defaults outside production', () => {
		const cfg = loadConfig({ NODE_ENV: 'test' });
		expect(cfg.isProduction).toBe(false);
		expect(cfg.maxTagId).toBe(150);
		expect(cfg.grades[0]).toBe('3');
		expect(cfg.grades[cfg.grades.length - 1]).toBe('10+');
		expect(cfg.minConfidenceVotes).toBe(3);
		expect(cfg.memberIdMode).toBe('last_segment');
		expect(cfg.sectionNumber).toBe('123');
		expect(cfg.xffDepth).toBe(1);
	});

	it('fails fast in production when required secrets are missing, identical, or malformed', () => {
		const adminHash = hashAdminPassword('very-strong-password');
		expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/MEMBER_PEPPER/);

		expect(() =>
			loadConfig({
				NODE_ENV: 'production',
				MEMBER_PEPPER: 'a'.repeat(64),
				VOTE_PEPPER: 'a'.repeat(64),
				ADMIN_PASSWORD_HASH: adminHash
			})
		).toThrow(/unterscheiden/);

		expect(() =>
			loadConfig({
				NODE_ENV: 'production',
				MEMBER_PEPPER: 'a'.repeat(64),
				VOTE_PEPPER: 'b'.repeat(64),
				ADMIN_PASSWORD_HASH: 'scrypt$truncated-by-shell'
			})
		).toThrow(/ADMIN_PASSWORD_HASH/);

		const valid = loadConfig({
			NODE_ENV: 'production',
			PUBLIC_BASE_URL: 'https://grad.dav-beispiel.de/',
			SECTION_NAME: 'DAV Sektion Beispiel',
			SECTION_NUMBER: '042',
			MEMBER_PEPPER: 'a'.repeat(64),
			VOTE_PEPPER: 'b'.repeat(64),
			ADMIN_PASSWORD_HASH: adminHash,
			IMPRINT_URL: 'https://dav-beispiel.de/impressum',
			PRIVACY_URL: '/datenschutz'
		});
		expect(valid.isHttps).toBe(true);
		expect(valid.publicBaseUrl).toBe('https://grad.dav-beispiel.de');
		expect(valid.sectionNumber).toBe('042');
		expect(valid.imprintUrl).toBe('https://dav-beispiel.de/impressum');
		expect(valid.privacyUrl).toBe('/datenschutz');
	});

	it('rejects javascript: URLs, protocol-relative URLs, trailing garbage in integers, and invalid section numbers', () => {
		expect(() =>
			loadConfig({
				NODE_ENV: 'test',
				IMPRINT_URL: 'javascript:alert(1)'
			})
		).toThrow(/IMPRINT_URL/);

		expect(() =>
			loadConfig({
				NODE_ENV: 'test',
				PRIVACY_URL: '//evil.example/phish'
			})
		).toThrow(/PRIVACY_URL/);

		expect(() =>
			loadConfig({
				NODE_ENV: 'test',
				MAX_TAG_ID: '150abc'
			})
		).toThrow(/MAX_TAG_ID/);

		for (const badSectionNumber of ['42', '1234', '12a']) {
			expect(() =>
				loadConfig({
					NODE_ENV: 'test',
					SECTION_NUMBER: badSectionNumber
				})
			).toThrow(/SECTION_NUMBER/);
		}
	});
});
