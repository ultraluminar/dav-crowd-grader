<script lang="ts">
	import { onMount } from 'svelte';
	import {
		getNextThemePreference,
		getThemeLabel,
		getThemeToggleAriaLabel,
		isThemePreference,
		resolveEffectiveTheme,
		THEME_COLOR_DARK,
		THEME_COLOR_LIGHT,
		THEME_STORAGE_KEY,
		type ThemePreference
	} from '#lib/shared/theme.js';

	let preference = $state<ThemePreference>('system');

	function syncThemeToDom(pref: ThemePreference) {
		if (typeof document === 'undefined') return;
		const root = document.documentElement;
		if (pref === 'light' || pref === 'dark') {
			root.dataset.theme = pref;
		} else {
			delete root.dataset.theme;
		}

		const prefersDark =
			typeof window !== 'undefined' &&
			window.matchMedia?.('(prefers-color-scheme: dark)').matches === true;
		const effective = resolveEffectiveTheme(pref, prefersDark);
		const color = effective === 'dark' ? THEME_COLOR_DARK : THEME_COLOR_LIGHT;

		let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]:not([media])');
		if (pref === 'system') {
			meta?.remove();
		} else {
			if (!meta) {
				meta = document.createElement('meta');
				meta.name = 'theme-color';
				document.head.appendChild(meta);
			}
			meta.content = color;
		}
	}

	onMount(() => {
		try {
			const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
			if (isThemePreference(stored)) {
				preference = stored;
			}
		} catch {
			// Ignore storage errors in restricted browsing contexts
		}
		syncThemeToDom(preference);
	});

	function cycleTheme() {
		const next = getNextThemePreference(preference);
		preference = next;
		try {
			if (next === 'system') {
				window.localStorage.removeItem(THEME_STORAGE_KEY);
			} else {
				window.localStorage.setItem(THEME_STORAGE_KEY, next);
			}
		} catch {
			// Ignore storage errors in restricted browsing contexts
		}
		syncThemeToDom(next);
	}

	const ariaLabel = $derived(getThemeToggleAriaLabel(preference));
	const shortLabel = $derived(
		preference === 'light' ? 'Hell' : preference === 'dark' ? 'Dunkel' : 'Auto'
	);
</script>

<button
	id="theme-toggle-btn"
	type="button"
	class="theme-toggle"
	aria-label={ariaLabel}
	title={getThemeLabel(preference)}
	onclick={cycleTheme}
>
	{#if preference === 'light'}
		<svg class="theme-icon" viewBox="0 0 24 24" aria-hidden="true">
			<circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="2" />
			<path
				d="M12 2.5v2.2M12 19.3v2.2M4.93 4.93l1.56 1.56M17.51 17.51l1.56 1.56M2.5 12h2.2M19.3 12h2.2M4.93 19.07l1.56-1.56M17.51 6.49l1.56-1.56"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
			/>
		</svg>
	{:else if preference === 'dark'}
		<svg class="theme-icon" viewBox="0 0 24 24" aria-hidden="true">
			<path
				d="M20.2 14.8A8.5 8.5 0 0 1 9.2 3.8a8.5 8.5 0 1 0 11 11z"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linejoin="round"
			/>
		</svg>
	{:else}
		<svg class="theme-icon" viewBox="0 0 24 24" aria-hidden="true">
			<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2" />
			<path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" />
		</svg>
	{/if}
	<span class="theme-text">{shortLabel}</span>
</button>

<style>
	.theme-toggle {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.35rem;
		min-height: 44px;
		min-width: 44px;
		padding: 0.35rem 0.65rem;
		border-radius: var(--radius-pill);
		border: 1px solid var(--border-subtle);
		background: var(--bg-subtle);
		color: var(--text-secondary);
		font-size: 0.78rem;
		font-weight: 600;
		cursor: pointer;
		transition:
			background-color 140ms ease,
			border-color 140ms ease,
			color 140ms ease;
		-webkit-tap-highlight-color: transparent;
	}

	.theme-toggle:hover {
		background: var(--bg-interactive-hover);
		border-color: var(--border-strong);
		color: var(--text-primary);
	}

	.theme-icon {
		width: 17px;
		height: 17px;
		flex-shrink: 0;
	}

	.theme-text {
		display: none;
	}

	@media (min-width: 420px) {
		.theme-text {
			display: inline;
		}
	}
</style>
