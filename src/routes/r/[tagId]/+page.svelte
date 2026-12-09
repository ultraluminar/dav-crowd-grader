<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import GradeHistogram from '#lib/components/GradeHistogram.svelte';
	import GradePicker from '#lib/components/GradePicker.svelte';
	import MedianInfoModal from '#lib/components/MedianInfoModal.svelte';
	import MemberLoginForm from '#lib/components/MemberLoginForm.svelte';
	import { formatGermanDate } from '#lib/shared/format.js';
	import type { GradeStats } from '#lib/shared/uiaa.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let stats = $derived(data.stats);
	let userGradeIndex = $derived(data.userGradeIndex);
	let busy = $state(false);
	let feedback = $state<{ type: 'success' | 'error'; text: string } | null>(null);
	let medianModalOpen = $state(false);

	$effect(() => {
		void data.tagId;
		feedback = null;
		medianModalOpen = false;
	});

	async function handleSaveVote(gradeIndex: number) {
		busy = true;
		feedback = null;
		try {
			const response = await fetch(`/api/routes/${data.tagId}/vote`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ gradeIndex })
			});

			const payload = (await response.json().catch(() => ({}))) as {
				error?: string;
				stats?: GradeStats;
				userGradeIndex?: number | null;
			};

			if (!response.ok) {
				if (response.status === 401) {
					await invalidateAll();
				}
				feedback = {
					type: 'error',
					text: payload.error ?? 'Bewertung konnte nicht gespeichert werden.'
				};
				return;
			}

			if (payload.stats) stats = payload.stats;
			if (payload.userGradeIndex !== undefined) userGradeIndex = payload.userGradeIndex;
			feedback = {
				type: 'success',
				text: `Deine Bewertung (${data.grades[gradeIndex]}) wurde gespeichert.`
			};
		} catch {
			feedback = {
				type: 'error',
				text: 'Verbindung fehlgeschlagen. Bitte prüfe deinen Empfang.'
			};
		} finally {
			busy = false;
		}
	}

	async function handleDeleteVote() {
		busy = true;
		feedback = null;
		try {
			const response = await fetch(`/api/routes/${data.tagId}/vote`, {
				method: 'DELETE',
				headers: { 'Content-Type': 'application/json' }
			});

			const payload = (await response.json().catch(() => ({}))) as {
				error?: string;
				stats?: GradeStats;
				userGradeIndex?: number | null;
			};

			if (!response.ok) {
				if (response.status === 401) {
					await invalidateAll();
				}
				feedback = {
					type: 'error',
					text: payload.error ?? 'Bewertung konnte nicht zurückgezogen werden.'
				};
				return;
			}

			if (payload.stats) stats = payload.stats;
			userGradeIndex = null;
			feedback = {
				type: 'success',
				text: 'Deine Bewertung wurde zurückgezogen.'
			};
		} catch {
			feedback = {
				type: 'error',
				text: 'Verbindung fehlgeschlagen. Bitte prüfe deinen Empfang.'
			};
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>Schild #{data.tagId} · {data.sectionName}</title>
	<meta
		name="description"
		content="UIAA-Routenbewertung für Schild #{data.tagId} ({data.activeCycle
			.label}) – {data.sectionName}."
	/>
</svelte:head>

<div class="route-topbar">
	<a href={resolve('/')} class="btn btn-ghost back-link">← Andere Route</a>
	<div class="route-ident">
		<span class="tag-pill mono">#{data.tagId}</span>
		<span class="cycle-caption">Seit {formatGermanDate(data.activeCycle.startedAt)}</span>
	</div>
</div>

<section class="card stats-card" aria-labelledby="route-heading">
	<h1 id="route-heading" class="sr-only">Bewertung für Route mit Schild #{data.tagId}</h1>

	{#if stats.count === 0}
		<div class="empty-state">
			<p class="empty-title">Noch keine Bewertungen</p>
			<p class="card-subtitle">
				Diese Route wurde seit dem Umschrauben ({data.activeCycle.label}) noch nicht bewertet.
				Kletterst du sie? Gib unten die erste Einschätzung ab!
			</p>
		</div>
	{:else}
		<div class="metrics-grid">
			<div class="metric-tile metric-primary">
				<div class="metric-label-row">
					<span class="metric-label">Median</span>
					<button
						id="median-info-btn"
						type="button"
						class="info-dot-btn"
						aria-label="Was ist der Median? Erklärung öffnen"
						aria-haspopup="dialog"
						aria-controls="median-info-dialog"
						onclick={() => {
							medianModalOpen = true;
						}}
					>
						<svg class="info-dot-icon" viewBox="0 0 18 18" aria-hidden="true">
							<circle cx="9" cy="9" r="7.75" fill="none" stroke="currentColor" stroke-width="1.5" />
							<circle cx="9" cy="5.5" r="1.05" fill="currentColor" />
							<path
								d="M9 8.2v4.3"
								fill="none"
								stroke="currentColor"
								stroke-width="1.6"
								stroke-linecap="round"
							/>
						</svg>
					</button>
				</div>
				<span id="median-value" class="metric-value mono">{stats.medianLabel}</span>
				<span class="metric-foot">
					{stats.medianTendency ?? 'Robuster Mittelwert'}
				</span>
			</div>

			<div class="metric-tile">
				<span class="metric-label">Durchschnitt</span>
				<span id="mean-value" class="metric-value mono">{stats.meanLabel}</span>
				<span class="metric-foot" aria-hidden={!stats.meanTendency}>
					{stats.meanTendency ?? ''}
				</span>
			</div>
		</div>

		<p class="vote-count">
			Basierend auf <strong class="mono">{stats.count}</strong>
			{stats.count === 1 ? 'Bewertung' : 'Bewertungen'}
		</p>

		{#if stats.isPreliminary}
			<div class="banner banner-amber" role="status">
				<strong>Vorläufige Einschätzung:</strong> Bisher
				{stats.count === 1 ? 'liegt erst 1 Bewertung' : `liegen erst ${stats.count} Bewertungen`} vor
				(stabil ab {stats.minConfidenceVotes}).
			</div>
		{/if}

		<div class="distribution-section">
			<h2 class="section-label">Verteilung</h2>
			<GradeHistogram distribution={stats.distribution} {userGradeIndex} />
		</div>
	{/if}
</section>

<section class="card vote-card" aria-labelledby="vote-heading">
	<div class="vote-header">
		<h2 id="vote-heading" class="card-title">
			{data.isMemberLoggedIn ? 'Deine Bewertung' : 'Eigene Bewertung abgeben'}
		</h2>
		{#if data.isMemberLoggedIn && userGradeIndex !== null}
			<span class="chip chip-brand mono">Aktuell: {data.grades[userGradeIndex]}</span>
		{/if}
	</div>

	{#if data.isMemberLoggedIn}
		<p class="card-subtitle">
			Wie schwer hast du die Route empfunden? Du kannst deine Einschätzung jederzeit anpassen.
		</p>

		{#if feedback}
			<div
				class="banner"
				class:banner-success={feedback.type === 'success'}
				class:banner-danger={feedback.type === 'error'}
				role="status"
				aria-live="polite"
			>
				{feedback.text}
			</div>
		{/if}

		<GradePicker
			grades={data.grades}
			currentGradeIndex={userGradeIndex}
			{busy}
			onSave={handleSaveVote}
			onDelete={handleDeleteVote}
		/>
	{:else}
		<p class="card-subtitle">
			Melde dich einmalig als Mitglied unserer DAV-Sektion an, um diese Route zu bewerten.
		</p>
		<MemberLoginForm
			normalization={data.normalization}
			sectionNumber={data.sectionNumber}
			onSuccess={async () => {
				await invalidateAll();
			}}
		/>
	{/if}
</section>

<MedianInfoModal
	open={medianModalOpen}
	onClose={() => {
		medianModalOpen = false;
	}}
/>

<style>
	.route-topbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.back-link {
		padding-left: 0.4rem;
		padding-right: 0.75rem;
	}

	.route-ident {
		display: inline-flex;
		align-items: center;
		gap: 0.6rem;
	}

	.tag-pill {
		font-size: 1.05rem;
		font-weight: 800;
		padding: 0.3rem 0.75rem;
		border-radius: var(--radius-pill);
		background: var(--bg-surface);
		border: 1px solid var(--border-strong);
		color: var(--text-primary);
	}

	.cycle-caption {
		font-size: 0.82rem;
		color: var(--text-muted);
	}

	.stats-card {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.empty-state {
		text-align: center;
		padding: 1.25rem 0.5rem;
	}

	.empty-title {
		margin: 0 0 0.4rem;
		font-size: 1.25rem;
		font-weight: 800;
		letter-spacing: -0.02em;
	}

	.metrics-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.75rem;
	}

	.metric-tile {
		display: grid;
		grid-template-rows: auto 1fr minmax(1.25em, auto);
		align-items: center;
		justify-items: center;
		text-align: center;
		padding: 1rem 0.65rem;
		border-radius: var(--radius-md);
		background: var(--bg-subtle);
		border: 1px solid var(--border-subtle);
		gap: 0.3rem;
	}

	.metric-primary {
		background: var(--brand-soft);
		border-color: var(--brand-border);
	}

	.metric-label-row {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.3rem;
	}

	.metric-label {
		font-size: 0.78rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--text-secondary);
	}

	.metric-primary .metric-label {
		color: var(--brand);
	}

	.info-dot-btn {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 18px;
		height: 18px;
		padding: 0;
		border: 0;
		border-radius: var(--radius-pill);
		background: transparent;
		color: var(--brand);
		cursor: pointer;
		flex-shrink: 0;
		transition:
			background-color 140ms ease,
			color 140ms ease,
			transform 100ms ease;
		-webkit-tap-highlight-color: transparent;
	}

	.info-dot-btn::after {
		content: '';
		position: absolute;
		inset: -13px;
		border-radius: var(--radius-pill);
	}

	.info-dot-btn:hover {
		background: var(--bg-surface);
		color: var(--brand-hover);
	}

	.info-dot-btn:active {
		transform: scale(0.92);
	}

	.info-dot-icon {
		width: 16px;
		height: 16px;
		display: block;
	}

	.metric-value {
		font-size: clamp(1.55rem, 5.8vw, 2.25rem);
		font-weight: 800;
		line-height: 1.1;
		letter-spacing: -0.02em;
		white-space: nowrap;
		color: var(--text-primary);
	}

	.metric-primary .metric-value {
		color: var(--brand);
	}

	.metric-foot {
		font-size: 0.78rem;
		line-height: 1.25;
		min-height: 1.25em;
		color: var(--text-muted);
	}

	.vote-count {
		margin: 0;
		text-align: center;
		font-size: 0.9rem;
		color: var(--text-secondary);
	}

	.distribution-section {
		padding-top: 0.65rem;
		border-top: 1px solid var(--border-subtle);
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
	}

	.section-label {
		margin: 0;
		font-size: 0.82rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--text-secondary);
	}

	.vote-card {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}

	.vote-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
</style>
