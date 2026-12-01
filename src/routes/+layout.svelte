<script lang="ts">
	import '../app.css';
	import { resolve } from '$app/paths';
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<div class="app-shell">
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
			</div>
		</div>
	</header>

	<main class="app-main">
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
