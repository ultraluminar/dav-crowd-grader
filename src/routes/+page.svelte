<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import MemberLoginForm from '#lib/components/MemberLoginForm.svelte';
	import { formatGermanDate } from '#lib/shared/format.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let tagInput = $state('');
	let tagError = $state<string | null>(null);
	let showLogin = $state(false);
	let loggingOut = $state(false);

	async function handleRouteSubmit(event: SubmitEvent) {
		event.preventDefault();
		tagError = null;

		const cleaned = tagInput
			.trim()
			.replace(/^#/, '')
			.replace(/^0+(?=\d)/, '');
		if (!/^[1-9]\d{0,4}$/.test(cleaned)) {
			tagError = `Bitte gib eine gültige Schild-Nummer zwischen 1 und ${data.maxTagId} ein.`;
			return;
		}

		const num = Number.parseInt(cleaned, 10);
		if (num < 1 || num > data.maxTagId) {
			tagError = `Gültige Schild-Nummern liegen zwischen 1 und ${data.maxTagId}.`;
			return;
		}

		await goto(resolve('/r/[tagId]', { tagId: String(num) }));
	}

	async function handleLogout() {
		loggingOut = true;
		try {
			await fetch('/api/auth/logout', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: '{}'
			});
			await invalidateAll();
		} finally {
			loggingOut = false;
		}
	}
</script>

<svelte:head>
	<title>Routenbewertung · {data.sectionName}</title>
	<meta
		name="description"
		content="Gemeinschaftliche UIAA-Routenbewertung für die Seilkletterwand der {data.sectionName}."
	/>
</svelte:head>

<section class="card hero-card">
	<div class="hero-top">
		<div>
			<h1 class="hero-title">Routenbewertung</h1>
			<p class="card-subtitle">
				Scanne den QR-Code am Routenschild oder gib die Schild-Nummer direkt ein.
			</p>
		</div>
		<span class="chip" title="Aktueller Umschraub-Zyklus">
			{data.activeCycle.label} · seit {formatGermanDate(data.activeCycle.startedAt)}
		</span>
	</div>

	<form class="tag-form" onsubmit={handleRouteSubmit} novalidate>
		<div class="field">
			<label for="tag-id-input">Schild-Nummer</label>
			<div class="tag-input-row">
				<div class="tag-input-wrap">
					<span class="tag-prefix mono" aria-hidden="true">#</span>
					<input
						id="tag-id-input"
						name="tagId"
						type="text"
						inputmode="numeric"
						pattern="[0-9]*"
						autocomplete="off"
						class="input mono tag-input"
						placeholder="z. B. 42"
						bind:value={tagInput}
						aria-describedby="tag-id-hint"
					/>
				</div>
				<button id="tag-open-btn" type="submit" class="btn btn-primary">Öffnen</button>
			</div>
			<p id="tag-id-hint" class="field-hint">
				Gültiger Bereich: #1 bis #{data.maxTagId}. Bewertungen können ohne Anmeldung angesehen
				werden.
			</p>
		</div>

		{#if tagError}
			<div class="banner banner-danger" role="alert">{tagError}</div>
		{/if}
	</form>
</section>

<section class="card status-card">
	{#if data.isMemberLoggedIn}
		<div class="status-row">
			<div>
				<h2 class="status-heading">Als Mitglied angemeldet</h2>
				<p class="card-subtitle">
					Du kannst auf jeder Route direkt deine UIAA-Einschätzung abgeben und jederzeit anpassen.
				</p>
			</div>
			<button
				id="member-logout-btn"
				type="button"
				class="btn btn-secondary"
				disabled={loggingOut}
				onclick={handleLogout}
			>
				{loggingOut ? 'Melde ab …' : 'Abmelden'}
			</button>
		</div>
	{:else}
		<div class="status-row">
			<div>
				<h2 class="status-heading">Eigene Bewertungen abgeben</h2>
				<p class="card-subtitle">
					Mitglieder unserer Sektion können sich mit der Mitgliedsnummer anmelden.
				</p>
			</div>
			<button
				id="toggle-home-login-btn"
				type="button"
				class="btn btn-secondary"
				aria-expanded={showLogin}
				onclick={() => {
					showLogin = !showLogin;
				}}
			>
				{showLogin ? 'Schließen' : 'Anmelden'}
			</button>
		</div>

		{#if showLogin}
			<div class="login-drawer">
				<MemberLoginForm
					normalization={data.normalization}
					sectionNumber={data.sectionNumber}
					onSuccess={async () => {
						showLogin = false;
						await invalidateAll();
					}}
				/>
			</div>
		{/if}
	{/if}
</section>

<style>
	.hero-card {
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
	}

	.hero-top {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.75rem;
	}

	.hero-title {
		margin: 0 0 0.3rem;
		font-size: 1.55rem;
		font-weight: 800;
		letter-spacing: -0.025em;
		line-height: 1.2;
	}

	.tag-form {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.tag-input-row {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 0.6rem;
	}

	.tag-input-wrap {
		position: relative;
		display: flex;
		align-items: center;
	}

	.tag-prefix {
		position: absolute;
		left: 0.9rem;
		font-size: 1.15rem;
		font-weight: 700;
		color: var(--text-muted);
		pointer-events: none;
	}

	.tag-input {
		padding-left: 2rem;
		font-size: 1.15rem;
		font-weight: 700;
	}

	.status-card {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.status-row {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.85rem;
	}

	@media (min-width: 520px) {
		.status-row {
			flex-direction: row;
			align-items: center;
			justify-content: space-between;
		}
	}

	.status-heading {
		margin: 0 0 0.2rem;
		font-size: 1.02rem;
		font-weight: 700;
	}

	.login-drawer {
		padding-top: 0.85rem;
		border-top: 1px solid var(--border-subtle);
	}
</style>
