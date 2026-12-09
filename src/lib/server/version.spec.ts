import { describe, expect, it } from 'vitest';
import pkg from '../../../package.json';
import { formatAppVersion, getAppVersion } from './version.js';

describe('app version formatting', () => {
	it('normalizes semver strings and pre-releases without duplicating the v prefix', () => {
		expect(formatAppVersion('1.0.0')).toBe('v1.0.0');
		expect(formatAppVersion('v1.2.3')).toBe('v1.2.3');
		expect(formatAppVersion(' 2.0.0-rc.1 ')).toBe('v2.0.0-rc.1');
		expect(formatAppVersion('')).toBe('v0.0.0');
		expect(formatAppVersion(undefined)).toBe('v0.0.0');
	});

	it('reads the current version dynamically from package.json', () => {
		expect(getAppVersion()).toBe(formatAppVersion(pkg.version));
		expect(getAppVersion()).toMatch(/^v\d+\.\d+\.\d+/);
	});
});
