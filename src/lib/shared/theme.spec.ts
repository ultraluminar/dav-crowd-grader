import { describe, expect, it } from 'vitest';
import {
	getNextThemePreference,
	getThemeLabel,
	getThemeToggleAriaLabel,
	isThemePreference,
	resolveEffectiveTheme
} from './theme.js';

describe('theme preference helpers', () => {
	it('validates stored preference values strictly', () => {
		expect(isThemePreference('system')).toBe(true);
		expect(isThemePreference('light')).toBe(true);
		expect(isThemePreference('dark')).toBe(true);
		expect(isThemePreference('auto')).toBe(false);
		expect(isThemePreference(null)).toBe(false);
	});

	it('cycles cleanly through system -> light -> dark -> system', () => {
		expect(getNextThemePreference('system')).toBe('light');
		expect(getNextThemePreference('light')).toBe('dark');
		expect(getNextThemePreference('dark')).toBe('system');
	});

	it('resolves effective theme and builds clear German accessible labels', () => {
		expect(resolveEffectiveTheme('system', true)).toBe('dark');
		expect(resolveEffectiveTheme('system', false)).toBe('light');
		expect(resolveEffectiveTheme('light', true)).toBe('light');
		expect(resolveEffectiveTheme('dark', false)).toBe('dark');

		expect(getThemeLabel('system')).toBe('Automatisch (System)');
		expect(getThemeToggleAriaLabel('light')).toContain('Hellmodus');
		expect(getThemeToggleAriaLabel('light')).toContain('Dunkelmodus');
	});
});
