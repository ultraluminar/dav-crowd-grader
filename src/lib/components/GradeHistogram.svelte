<script lang="ts">
	import type { GradeDistributionBucket } from '#lib/shared/uiaa.js';

	interface Props {
		distribution: readonly GradeDistributionBucket[];
		userGradeIndex: number | null;
	}

	let { distribution, userGradeIndex }: Props = $props();
</script>

<div class="histogram" role="list" aria-label="Verteilung der abgegebenen Bewertungen">
	{#each distribution as bucket (bucket.index)}
		{@const isMine = userGradeIndex === bucket.index}
		{@const voteWord = bucket.count === 1 ? 'Bewertung' : 'Bewertungen'}
		<div
			class="hist-row"
			class:is-mine={isMine}
			class:is-empty={bucket.count === 0}
			role="listitem"
			aria-label={`Grad ${bucket.label}: ${bucket.count} ${voteWord}${isMine ? ' (Deine Bewertung)' : ''}`}
		>
			<span class="hist-grade mono" aria-hidden="true">{bucket.label}</span>
			<div class="hist-track" aria-hidden="true">
				<div class="hist-bar" class:is-mine={isMine} style="width: {bucket.barWidthPercent}%"></div>
			</div>
			<span class="hist-count mono" aria-hidden="true">
				{bucket.count}
				{#if isMine}
					<span class="mine-tag" title="Deine Bewertung">Du</span>
				{/if}
			</span>
		</div>
	{/each}
</div>

<style>
	.histogram {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.hist-row {
		display: grid;
		grid-template-columns: 3.1rem 1fr 4.4rem;
		align-items: center;
		gap: 0.65rem;
		padding: 0.2rem 0.35rem;
		border-radius: var(--radius-sm);
		transition: background-color 140ms ease;
	}

	.hist-row.is-mine {
		background: var(--brand-soft);
	}

	.hist-row.is-empty {
		opacity: 0.55;
	}

	.hist-grade {
		font-weight: 700;
		font-size: 0.92rem;
		text-align: right;
		color: var(--text-primary);
	}

	.hist-track {
		height: 14px;
		border-radius: var(--radius-pill);
		background: var(--bg-subtle);
		overflow: hidden;
	}

	.hist-bar {
		height: 100%;
		border-radius: var(--radius-pill);
		background: var(--brand-bar);
		min-width: 0;
		transition: width 260ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.hist-bar.is-mine {
		background: var(--brand);
	}

	.hist-count {
		display: inline-flex;
		align-items: center;
		justify-content: flex-end;
		gap: 0.35rem;
		font-size: 0.86rem;
		font-weight: 600;
		color: var(--text-secondary);
	}

	.mine-tag {
		font-family: var(--font-sans);
		font-size: 0.7rem;
		font-weight: 700;
		padding: 0.08rem 0.38rem;
		border-radius: var(--radius-pill);
		background: var(--brand);
		color: var(--text-on-brand);
	}
</style>
