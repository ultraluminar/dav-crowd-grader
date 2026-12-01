<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
</script>

<svelte:head>
	<title>{page.status === 404 ? 'Route nicht gefunden' : 'Fehler'} · DAV Crowd Grader</title>
</svelte:head>

<section class="card error-card">
	<p class="mono error-code">{page.status}</p>
	<h1 class="card-title">
		{#if page.status === 404}
			Diese Schild-Nummer existiert nicht
		{:else}
			Etwas ist schiefgelaufen
		{/if}
	</h1>
	<p class="card-subtitle">
		{page.error?.message ||
			'Bitte prüfe den QR-Code oder gib eine gültige Schild-Nummer auf der Startseite ein.'}
	</p>
	<div class="error-actions">
		<a href={resolve('/')} class="btn btn-primary">Zur Startseite</a>
	</div>
</section>

<style>
	.error-card {
		text-align: center;
		padding: 2rem 1.5rem;
	}

	.error-code {
		margin: 0 0 0.5rem;
		font-size: 2.25rem;
		font-weight: 700;
		color: var(--brand);
	}

	.error-actions {
		margin-top: 1.5rem;
	}
</style>
