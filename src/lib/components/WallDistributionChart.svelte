<script lang="ts">
	import type { WallGradeDistribution } from '#lib/shared/uiaa.js';

	interface Props {
		distribution: WallGradeDistribution;
		idPrefix: string;
	}

	let { distribution, idPrefix }: Props = $props();

	let mode = $state<'routes' | 'votes'>('routes');

	const activeBuckets = $derived(
		mode === 'routes' ? distribution.byRouteMedian : distribution.byRawVotes
	);
	const unitLabel = $derived(mode === 'routes' ? 'Routen' : 'Stimmen');
	const totalCount = $derived(
		mode === 'routes' ? distribution.ratedTagCount : distribution.totalVotes
	);
</script>

{#if distribution.ratedTagCount === 0}
	<p class="field-hint">In diesem Zyklus liegen noch keine Bewertungen vor.</p>
{:else}
	<div class="wall-dist">
		<div class="wall-dist-head">
			<span class="wall-dist-caption">
				Gradverteilung ({totalCount}
				{totalCount === 1 ? (mode === 'routes' ? 'Route' : 'Stimme') : unitLabel})
			</span>
			<div class="mode-toggle" role="tablist" aria-label="Darstellungsmodus Gradverteilung">
				<button
					id={`${idPrefix}-mode-routes`}
					type="button"
					role="tab"
					aria-selected={mode === 'routes'}
					class="mode-btn"
					class:active={mode === 'routes'}
					onclick={() => {
						mode = 'routes';
					}}
				>
					Routen (Median)
				</button>
				<button
					id={`${idPrefix}-mode-votes`}
					type="button"
					role="tab"
					aria-selected={mode === 'votes'}
					class="mode-btn"
					class:active={mode === 'votes'}
					onclick={() => {
						mode = 'votes';
					}}
				>
					Alle Stimmen
				</button>
			</div>
		</div>

		<div class="wall-bars" role="list" aria-label="Wand-Gradverteilung">
			{#each activeBuckets as bucket (bucket.sortKey)}
				<div
					class="wall-row"
					class:is-empty={bucket.count === 0}
					class:is-split={bucket.isSplitMidpoint}
					role="listitem"
				>
					<span class="wall-grade mono">{bucket.label}</span>
					<div class="wall-track" aria-hidden="true">
						<div class="wall-bar" style="width: {bucket.barWidthPercent}%"></div>
					</div>
					<span class="wall-count mono">
						{bucket.count}
						<span class="wall-pct">({bucket.percentage}%)</span>
					</span>
				</div>
			{/each}
		</div>
	</div>
{/if}

<style>
	.wall-dist {
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}

	.wall-dist-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		flex-wrap: wrap;
	}

	.wall-dist-caption {
		font-size: 0.82rem;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--text-secondary);
	}

	.mode-toggle {
		display: inline-flex;
		padding: 0.2rem;
		gap: 0.2rem;
		border-radius: var(--radius-sm);
		background: var(--bg-subtle);
		border: 1px solid var(--border-subtle);
	}

	.mode-btn {
		border: none;
		background: transparent;
		color: var(--text-secondary);
		font-size: 0.78rem;
		font-weight: 600;
		padding: 0.3rem 0.6rem;
		border-radius: 6px;
		cursor: pointer;
		transition:
			background-color 120ms ease,
			color 120ms ease;
	}

	.mode-btn.active {
		background: var(--bg-surface);
		color: var(--text-primary);
		box-shadow: var(--shadow-press);
	}

	.wall-bars {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	.wall-row {
		display: grid;
		grid-template-columns: 3.8rem 1fr 4.8rem;
		align-items: center;
		gap: 0.55rem;
		padding: 0.12rem 0.25rem;
	}

	.wall-row.is-empty {
		opacity: 0.45;
	}

	.wall-grade {
		font-size: 0.84rem;
		font-weight: 700;
		text-align: right;
		color: var(--text-primary);
	}

	.wall-row.is-split .wall-grade {
		font-size: 0.78rem;
		color: var(--text-secondary);
	}

	.wall-track {
		height: 12px;
		border-radius: var(--radius-pill);
		background: var(--wall-track-bg, var(--bg-subtle));
		overflow: hidden;
	}

	.wall-bar {
		height: 100%;
		border-radius: var(--radius-pill);
		background: var(--brand-bar);
		transition: width 220ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.wall-count {
		font-size: 0.82rem;
		font-weight: 600;
		text-align: right;
		color: var(--text-secondary);
	}

	.wall-pct {
		font-weight: 400;
		color: var(--text-muted);
	}
</style>
