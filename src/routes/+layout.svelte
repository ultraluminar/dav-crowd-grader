<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import favicon from '#lib/assets/favicon.svg';
	import ThemeToggle from '#lib/components/ThemeToggle.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	onMount(() => {
		document.documentElement.dataset.hydrated = 'true';
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<div class="app-shell">
	<a href="#main-content" class="skip-link">Direkt zum Inhalt</a>

	<header class="app-header">
		<div class="app-header-inner">
			<a href={resolve('/')} class="brand-link">
				<img src={favicon} alt="" class="brand-mark" width="30" height="30" />
				<span>{data.sectionName}</span>
			</a>
			<div class="header-meta">
				{#if data.isMemberLoggedIn}
					<span class="chip chip-brand">Mitglied</span>
				{/if}
				<ThemeToggle />
			</div>
		</div>
	</header>

	<main id="main-content" class="app-main" tabindex="-1">
		{@render children()}
	</main>

	<footer class="app-footer">
		<div class="app-footer-inner">
			<span>DAV Crowd Grader · {data.activeCycle.label}</span>
			<nav class="footer-links" aria-label="Rechtliches und Verwaltung">
				{#if data.imprintUrl}
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
					<a href={data.imprintUrl} rel="noopener noreferrer" target="_blank">Impressum</a>
				{/if}
				{#if data.privacyUrl}
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
					<a href={data.privacyUrl} rel="noopener noreferrer" target="_blank">Datenschutz</a>
				{/if}
				<a href={resolve('/admin')}>Admin</a>
			</nav>
		</div>
	</footer>
</div>
