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
	});

	it('fails fast in production when required secrets are missing or identical', () => {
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

		const valid = loadConfig({
			NODE_ENV: 'production',
			PUBLIC_BASE_URL: 'https://grad.dav-beispiel.de/',
			SECTION_NAME: 'DAV Sektion Beispiel',
			MEMBER_PEPPER: 'a'.repeat(64),
			VOTE_PEPPER: 'b'.repeat(64),
			ADMIN_PASSWORD_HASH: adminHash,
			IMPRINT_URL: 'https://dav-beispiel.de/impressum',
			PRIVACY_URL: '/datenschutz'
		});
		expect(valid.isHttps).toBe(true);
		expect(valid.publicBaseUrl).toBe('https://grad.dav-beispiel.de');
		expect(valid.imprintUrl).toBe('https://dav-beispiel.de/impressum');
		expect(valid.privacyUrl).toBe('/datenschutz');
	});

	it('rejects javascript: URLs in footer links', () => {
		expect(() =>
			loadConfig({
				NODE_ENV: 'test',
				IMPRINT_URL: 'javascript:alert(1)'
			})
		).toThrow(/IMPRINT_URL/);
	});
});
