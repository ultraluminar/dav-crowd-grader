<script lang="ts">
	interface Props {
		open: boolean;
		onClose: () => void;
	}

	let { open, onClose }: Props = $props();

	let dialogEl: HTMLDialogElement | undefined;

	$effect(() => {
		if (!dialogEl) return;
		if (open && !dialogEl.open) {
			dialogEl.showModal();
		} else if (!open && dialogEl.open) {
			dialogEl.close();
		}
	});

	function handleBackdropClick(event: MouseEvent) {
		if (event.target === dialogEl) {
			onClose();
		}
	}
</script>

<dialog
	bind:this={dialogEl}
	id="median-info-dialog"
	class="median-dialog"
	aria-labelledby="median-modal-title"
	aria-describedby="median-modal-desc"
	oncancel={(event) => {
		event.preventDefault();
		onClose();
	}}
	onclick={handleBackdropClick}
>
	<div class="modal-card">
		<div class="modal-head">
			<h2 id="median-modal-title" class="modal-title">Was ist der Median?</h2>
			<button
				id="median-modal-close-btn"
				type="button"
				class="modal-close-btn"
				aria-label="Erklärung schließen"
				onclick={onClose}
			>
				<svg class="close-icon" viewBox="0 0 20 20" aria-hidden="true">
					<path
						d="M5.5 5.5l9 9M14.5 5.5l-9 9"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
					/>
				</svg>
			</button>
		</div>

		<p id="median-modal-desc" class="modal-text">
			Stell dir vor, alle Bewertungen werden <strong>der Reihe nach sortiert</strong> – von leicht
			nach schwer. Der <strong>Median</strong> ist einfach der Wert
			<strong>genau in der Mitte</strong>.
		</p>

		<figure class="graphic-box">
			<svg
				class="median-svg"
				viewBox="0 0 340 136"
				role="img"
				aria-label="Beispiel mit 5 sortierten Bewertungen: 6, 6+, 7-, 7 und 9+. Der mittlere Wert 7- ist der Median; der einzelne Ausreißer 9+ verändert die Mitte nicht."
			>
				<!-- Top axis labels -->
				<text x="11" y="16" class="svg-muted" text-anchor="start">← leichter</text>
				<text x="170" y="16" class="svg-sub" text-anchor="middle">5 Bewertungen sortiert</text>
				<text x="329" y="16" class="svg-muted" text-anchor="end">schwerer →</text>

				<!-- Connecting baseline -->
				<line
					x1="38"
					y1="52"
					x2="302"
					y2="52"
					stroke="var(--border-strong)"
					stroke-width="1.5"
					stroke-dasharray="3 3"
				/>

				<!-- Grade 1: 6 -->
				<rect
					x="11"
					y="32"
					width="54"
					height="40"
					rx="10"
					fill="var(--bg-surface)"
					stroke="var(--border-subtle)"
					stroke-width="1.5"
				/>
				<text x="38" y="57" class="svg-grade" text-anchor="middle">6</text>

				<!-- Grade 2: 6+ -->
				<rect
					x="77"
					y="32"
					width="54"
					height="40"
					rx="10"
					fill="var(--bg-surface)"
					stroke="var(--border-subtle)"
					stroke-width="1.5"
				/>
				<text x="104" y="57" class="svg-grade" text-anchor="middle">6+</text>

				<!-- Grade 3 (CENTER): 7- -> MEDIAN -->
				<rect x="142" y="27" width="56" height="50" rx="12" fill="var(--brand)" />
				<text x="170" y="58" class="svg-grade-median" text-anchor="middle">7-</text>

				<!-- Grade 4: 7 -->
				<rect
					x="209"
					y="32"
					width="54"
					height="40"
					rx="10"
					fill="var(--bg-surface)"
					stroke="var(--border-subtle)"
					stroke-width="1.5"
				/>
				<text x="236" y="57" class="svg-grade" text-anchor="middle">7</text>

				<!-- Grade 5 (OUTLIER): 9+ -->
				<rect
					x="275"
					y="32"
					width="54"
					height="40"
					rx="10"
					fill="var(--amber-bg)"
					stroke="var(--amber-border)"
					stroke-width="1.5"
					stroke-dasharray="4 3"
				/>
				<text x="302" y="57" class="svg-grade-outlier" text-anchor="middle">9+</text>

				<!-- Median callout arrow & pill -->
				<path
					d="M170 92V82M165.5 86.5L170 81.5L174.5 86.5"
					fill="none"
					stroke="var(--brand)"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
				<rect
					x="104"
					y="96"
					width="132"
					height="28"
					rx="14"
					fill="var(--brand-soft)"
					stroke="var(--brand-border)"
					stroke-width="1.25"
				/>
				<text x="170" y="114" class="svg-pill-text" text-anchor="middle">Mitte = Median</text>

				<!-- Outlier callout -->
				<line
					x1="302"
					y1="77"
					x2="302"
					y2="89"
					stroke="var(--amber-border)"
					stroke-width="1.5"
					stroke-linecap="round"
				/>
				<text x="302" y="103" class="svg-outlier-label" text-anchor="middle">Ausreißer</text>
				<text x="302" y="117" class="svg-muted" text-anchor="middle">stört nicht</text>
			</svg>
		</figure>

		<p class="modal-note">
			<strong>Warum ist das fair?</strong> Selbst wenn sich jemand vertippt oder eine Route viel zu
			schwer findet (wie die <span class="mono">9+</span>), bleibt die Mitte trotzdem stabil. Bei
			einer geraden Anzahl liegt der Median genau zwischen den beiden mittleren Werten.
		</p>
	</div>
</dialog>

<style>
	.median-dialog {
		width: min(calc(100vw - 2rem), 430px);
		max-height: calc(100dvh - 2rem);
		margin: auto;
		padding: 0;
		border: 1px solid var(--border-subtle);
		border-radius: var(--radius-lg);
		background: var(--bg-surface);
		color: var(--text-primary);
		box-shadow: var(--shadow-card);
		overflow-y: auto;
	}

	.median-dialog::backdrop {
		background: hsl(160 22% 6% / 0.56);
		backdrop-filter: blur(2px);
	}

	.modal-card {
		padding: 1.15rem 1.2rem 1.3rem;
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}

	.modal-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.modal-title {
		margin: 0;
		font-size: 1.15rem;
		font-weight: 800;
		letter-spacing: -0.015em;
		color: var(--text-primary);
	}

	.modal-close-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		margin: -0.4rem -0.45rem -0.4rem 0;
		padding: 0;
		border: 1px solid transparent;
		border-radius: var(--radius-md);
		background: transparent;
		color: var(--text-secondary);
		cursor: pointer;
		flex-shrink: 0;
		transition:
			background-color 140ms ease,
			color 140ms ease;
		-webkit-tap-highlight-color: transparent;
	}

	.modal-close-btn:hover {
		background: var(--bg-subtle);
		color: var(--text-primary);
	}

	.close-icon {
		width: 20px;
		height: 20px;
	}

	.modal-text,
	.modal-note {
		margin: 0;
		font-size: 0.92rem;
		line-height: 1.5;
		color: var(--text-secondary);
	}

	.modal-text strong,
	.modal-note strong {
		color: var(--text-primary);
	}

	.graphic-box {
		margin: 0;
		padding: 0.75rem 0.45rem 0.6rem;
		border-radius: var(--radius-md);
		background: var(--bg-subtle);
		border: 1px solid var(--border-subtle);
	}

	.median-svg {
		display: block;
		width: 100%;
		height: auto;
	}

	.svg-muted {
		font-family: var(--font-sans);
		font-size: 10.5px;
		font-weight: 500;
		fill: var(--text-muted);
	}

	.svg-sub {
		font-family: var(--font-sans);
		font-size: 11px;
		font-weight: 600;
		fill: var(--text-secondary);
	}

	.svg-grade {
		font-family: var(--font-mono);
		font-size: 15px;
		font-weight: 700;
		fill: var(--text-primary);
	}

	.svg-grade-median {
		font-family: var(--font-mono);
		font-size: 18px;
		font-weight: 800;
		fill: var(--text-on-brand);
	}

	.svg-grade-outlier {
		font-family: var(--font-mono);
		font-size: 15px;
		font-weight: 700;
		fill: var(--amber-text);
	}

	.svg-pill-text {
		font-family: var(--font-sans);
		font-size: 12px;
		font-weight: 700;
		fill: var(--brand);
	}

	.svg-outlier-label {
		font-family: var(--font-sans);
		font-size: 10.5px;
		font-weight: 700;
		fill: var(--amber-text);
	}
</style>
