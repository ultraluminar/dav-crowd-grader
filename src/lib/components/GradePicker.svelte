<script lang="ts">
	interface Props {
		grades: readonly string[];
		currentGradeIndex: number | null;
		busy: boolean;
		onSave: (gradeIndex: number) => void | Promise<void>;
		onDelete: () => void | Promise<void>;
	}

	let { grades, currentGradeIndex, busy, onSave, onDelete }: Props = $props();

	let selectedIndex = $derived(currentGradeIndex);

	const hasSelection = $derived(selectedIndex !== null);
	const isUnchanged = $derived(selectedIndex === currentGradeIndex);

	async function handleSave() {
		if (selectedIndex === null || busy) return;
		await onSave(selectedIndex);
	}
</script>

<div class="picker-wrap">
	<div class="grade-grid" role="radiogroup" aria-label="UIAA-Schwierigkeitsgrad auswählen">
		{#each grades as label, index (label)}
			{@const isSelected = selectedIndex === index}
			{@const isSaved = currentGradeIndex === index}
			<button
				id={`grade-btn-${index}`}
				type="button"
				role="radio"
				aria-checked={isSelected}
				class="grade-chip mono"
				class:selected={isSelected}
				class:saved={isSaved && !isSelected}
				disabled={busy}
				onclick={() => {
					selectedIndex = index;
				}}
			>
				{label}
			</button>
		{/each}
	</div>

	<div class="picker-actions">
		<button
			id="vote-save-btn"
			type="button"
			class="btn btn-primary btn-block"
			disabled={busy || !hasSelection || isUnchanged}
			onclick={handleSave}
		>
			{#if busy}
				Speichere …
			{:else if currentGradeIndex === null}
				{selectedIndex !== null ? `Mit ${grades[selectedIndex]} bewerten` : 'Grad auswählen'}
			{:else if isUnchanged}
				Bewertung gespeichert ({grades[currentGradeIndex]})
			{:else if selectedIndex !== null}
				Auf {grades[selectedIndex]} ändern
			{/if}
		</button>

		{#if currentGradeIndex !== null}
			<button
				id="vote-delete-btn"
				type="button"
				class="btn btn-ghost btn-block"
				disabled={busy}
				onclick={onDelete}
			>
				Meine Bewertung zurückziehen
			</button>
		{/if}
	</div>
</div>

<style>
	.picker-wrap {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.grade-grid {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 0.45rem;
	}

	@media (min-width: 460px) {
		.grade-grid {
			grid-template-columns: repeat(5, minmax(0, 1fr));
			gap: 0.5rem;
		}
	}

	.grade-chip {
		min-height: 48px;
		border-radius: var(--radius-md);
		border: 1px solid var(--border-subtle);
		background: var(--bg-subtle);
		color: var(--text-primary);
		font-size: 0.98rem;
		font-weight: 700;
		cursor: pointer;
		transition:
			background-color 120ms ease,
			border-color 120ms ease,
			color 120ms ease,
			transform 90ms ease;
		user-select: none;
		-webkit-tap-highlight-color: transparent;
	}

	.grade-chip:hover:not(:disabled) {
		border-color: var(--brand-border);
		background: var(--bg-interactive-hover);
	}

	.grade-chip:active:not(:disabled) {
		transform: scale(0.96);
	}

	.grade-chip.selected {
		background: var(--brand);
		border-color: var(--brand);
		color: var(--text-on-brand);
	}

	.grade-chip.saved {
		border-color: var(--brand-border);
		background: var(--brand-soft);
		color: var(--brand);
	}

	.picker-actions {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}
</style>
