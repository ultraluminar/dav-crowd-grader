export type ThemePreference = 'system' | 'light' | 'dark';

export const THEME_STORAGE_KEY = 'dav-crowd-grader-theme';

export const THEME_COLOR_LIGHT = '#1f5c39';
export const THEME_COLOR_DARK = '#111715';

export function isThemePreference(value: unknown): value is ThemePreference {
	return value === 'system' || value === 'light' || value === 'dark';
}

export function getNextThemePreference(current: ThemePreference): ThemePreference {
	if (current === 'system') return 'light';
	if (current === 'light') return 'dark';
	return 'system';
}

export function getThemeLabel(pref: ThemePreference): string {
	switch (pref) {
		case 'light':
			return 'Hellmodus';
		case 'dark':
			return 'Dunkelmodus';
		default:
			return 'Automatisch (System)';
	}
}

export function getThemeToggleAriaLabel(current: ThemePreference): string {
	const next = getNextThemePreference(current);
	return `Farbschema: ${getThemeLabel(current)} – wechseln zu ${getThemeLabel(next)}`;
}

export function resolveEffectiveTheme(
	pref: ThemePreference,
	systemPrefersDark: boolean
): 'light' | 'dark' {
	if (pref === 'light' || pref === 'dark') return pref;
	return systemPrefersDark ? 'dark' : 'light';
}
