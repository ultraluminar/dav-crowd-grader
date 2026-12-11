<script lang="ts">
	import { resolve } from '$app/paths';
	import RouteSignSvg from '#lib/components/RouteSignSvg.svelte';
	import {
		buildTagUrl,
		formatTagDisplayNumber,
		generateQrSvgPath,
		MAX_QR_BASE_URL_LENGTH
	} from '#lib/shared/qr.js';
	import {
		buildRouteSignsPdfFilename,
		buildTagRange,
		clampHoldClearanceMm,
		formatTagSelectionSummary,
		MAX_HOLD_CLEARANCE_MM,
		MAX_ROUTE_SIGN_CAPTION_LENGTH,
		MAX_ROUTE_SIGN_SECTION_LENGTH,
		MIN_HOLD_CLEARANCE_MM,
		parseTagSelectionInput,
		type RouteSignSelectionMode
	} from '#lib/shared/route-sign.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let selectionMode = $derived<RouteSignSelectionMode>(data.initialMode);
	let fromTag = $derived(data.initialFrom);
	let toTag = $derived(data.initialTo);
	let tagsInput = $derived(data.initialTagsInput);
	let baseUrl = $derived(data.initialBaseUrl);
	let sectionSubtitle = $derived(data.initialSectionSubtitle);
	let caption = $derived(data.initialCaption);
	let holdClearanceMm = $derived(data.initialHoldClearanceMm);
	let showHoldGuide = $state(true);

	let pdfBusy = $state(false);
	let pdfError = $state<string | null>(null);

	// Dynamically scope @page to DIN A6 portrait while this route is mounted so browser
	// printing produces exact 105×148 mm pages and reverts cleanly to A4 on navigation.
	$effect(() => {
		const styleEl = document.createElement('style');
		styleEl.dataset.printPageSize = 'a6';
		styleEl.textContent = '@media print { @page { size: 105mm 148mm; margin: 0; } }';
		document.head.appendChild(styleEl);
		return () => {
			styleEl.remove();
		};
	});

	const validHoldClearance = $derived(clampHoldClearanceMm(holdClearanceMm));

	const cleanBaseUrl = $derived.by(() => {
		const trimmed = baseUrl.trim().replace(/\/+$/, '');
		if (trimmed.length === 0 || trimmed.length > MAX_QR_BASE_URL_LENGTH) {
			return null;
		}
		try {
			const parsed = new URL(trimmed);
			if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
				return trimmed;
			}
		} catch {
			// invalid URL
		}
		return null;
	});

	const rangeValidation = $derived.by(() => {
		if (!Number.isFinite(fromTag) || !Number.isFinite(toTag)) {
			return { valid: false, tagIds: [] as number[], exceededBatch: false };
		}
		const from = Math.floor(fromTag);
		const to = Math.floor(toTag);
		if (from < 1 || from > data.maxTagId || to < from || to > data.maxTagId) {
			return { valid: false, tagIds: [] as number[], exceededBatch: false };
		}
		const requested = to - from + 1;
		return {
			valid: true,
			tagIds: buildTagRange(from, to, data.maxTagId, data.maxPrintBatch),
			exceededBatch: requested > data.maxPrintBatch
		};
	});

	const listValidation = $derived(
		parseTagSelectionInput(tagsInput, data.maxTagId, data.maxPrintBatch)
	);

	const selectedTagIds = $derived(
		selectionMode === 'list' ? listValidation.tagIds : rangeValidation.tagIds
	);

	const signs = $derived.by(() => {
		if (!cleanBaseUrl || selectedTagIds.length === 0) return [];
		try {
			return selectedTagIds.map((tagId) => {
				const url = buildTagUrl(cleanBaseUrl, tagId);
				return {
					tagId,
					displayNumber: formatTagDisplayNumber(tagId),
					url,
					qrSvg: generateQrSvgPath(url, 3)
				};
			});
		} catch {
			return [];
		}
	});

	const summaryLabel = $derived(formatTagSelectionSummary(selectedTagIds));

	async function handleDownloadPdf() {
		if (!cleanBaseUrl || selectedTagIds.length === 0 || pdfBusy) return;
		pdfBusy = true;
		pdfError = null;
		try {
			const { generateRouteSignsPdf } = await import('#lib/shared/route-sign-pdf.js');
			const pdfBytes = await generateRouteSignsPdf({
				tagIds: selectedTagIds,
				baseUrl: cleanBaseUrl,
				sectionSubtitle,
				caption,
				holdClearanceMm: validHoldClearance
			});

			const copy = new Uint8Array(pdfBytes.byteLength);
			copy.set(pdfBytes);
			const blob = new Blob([copy.buffer], { type: 'application/pdf' });
			const objectUrl = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = objectUrl;
			link.download = buildRouteSignsPdfFilename(selectedTagIds);
			document.body.appendChild(link);
			link.click();
			link.remove();
			setTimeout(() => {
				URL.revokeObjectURL(objectUrl);
			}, 10_000);
		} catch {
			pdfError = 'Das A6-PDF konnte nicht erzeugt werden. Bitte prüfe die Eingaben.';
		} finally {
			pdfBusy = false;
		}
	}
</script>

<svelte:head>
	<title>A6-Routenschilder ({summaryLabel}) · {data.sectionName}</title>
</svelte:head>

<div class="no-print controls-shell">
	<div class="controls-topbar">
		<a href={resolve('/admin')} class="btn btn-ghost back-btn">← Zurück zur Verwaltung</a>
		<div class="action-buttons">
			<button
				id="route-signs-print-btn"
				type="button"
				class="btn btn-secondary"
				disabled={signs.length === 0}
				onclick={() => {
					window.print();
				}}
			>
				Browser-Druck (A6)
			</button>
			<button
				id="route-signs-pdf-btn"
				type="button"
				class="btn btn-primary"
				disabled={signs.length === 0 || pdfBusy}
				onclick={() => {
					void handleDownloadPdf();
				}}
			>
				{pdfBusy ? 'Erzeuge A6-PDF …' : 'Als A6-PDF herunterladen'}
			</button>
		</div>
	</div>

	<section class="card controls-card">
		<div class="controls-head">
			<div>
				<h1 class="card-title">Routenschild-Generator (DIN A6)</h1>
				<p class="card-subtitle">
					1 Schild pro A6-Seite (105 × 148 mm) mit freiem Griffbereich oben, DAV-Logo, weißen
					Edding-Feldern (Einstieg, Schrauber, Schwierigkeit) und Vektor-QR-Code (Stufe H).
				</p>
			</div>
			{#if signs.length > 0}
				<span id="route-signs-count-chip" class="chip chip-brand mono">
					{signs.length}
					{signs.length === 1 ? 'Schild' : 'Schilder'} · {signs.length}
					{signs.length === 1 ? 'A6-Seite' : 'A6-Seiten'}
				</span>
			{/if}
		</div>

		{#if pdfError}
			<div class="banner banner-danger" role="alert">{pdfError}</div>
		{/if}

		<div class="mode-switch" role="group" aria-label="Auswahlart der Schild-Nummern">
			<button
				id="sign-mode-range"
				type="button"
				class="mode-btn"
				class:active={selectionMode === 'range'}
				aria-pressed={selectionMode === 'range'}
				onclick={() => {
					selectionMode = 'range';
				}}
			>
				Bereich (Von–Bis)
			</button>
			<button
				id="sign-mode-list"
				type="button"
				class="mode-btn"
				class:active={selectionMode === 'list'}
				aria-pressed={selectionMode === 'list'}
				onclick={() => {
					selectionMode = 'list';
				}}
			>
				Einzelnummern
			</button>
		</div>

		<div class="controls-grid">
			{#if selectionMode === 'range'}
				<div class="field">
					<label for="sign-from-input">Von Schild #</label>
					<input
						id="sign-from-input"
						type="number"
						min="1"
						max={data.maxTagId}
						class="input mono"
						bind:value={fromTag}
					/>
				</div>

				<div class="field">
					<label for="sign-to-input">Bis Schild #</label>
					<input
						id="sign-to-input"
						type="number"
						min={Number.isFinite(fromTag) && fromTag >= 1
							? Math.min(Math.floor(fromTag), data.maxTagId)
							: 1}
						max={data.maxTagId}
						class="input mono"
						bind:value={toTag}
					/>
				</div>

				{#if !rangeValidation.valid}
					<p class="field-hint error-text field-wide" role="alert">
						Bitte einen gültigen Bereich zwischen <span class="mono">#1</span> und
						<span class="mono">#{data.maxTagId}</span> angeben (Von ≤ Bis).
					</p>
				{:else if rangeValidation.exceededBatch}
					<div class="banner banner-amber field-wide" role="status">
						Pro PDF-Lauf werden maximal <strong>{data.maxPrintBatch} Schilder</strong> erzeugt.
						Aktuell sind <strong>{selectedTagIds.length} Schilder</strong> ausgewählt.
					</div>
				{/if}
			{:else}
				<div class="field field-wide">
					<label for="sign-tags-input">Schild-Nummern (Komma, Leerzeichen oder Bereiche)</label>
					<input
						id="sign-tags-input"
						type="text"
						class="input mono"
						placeholder="z. B. 4, 17, 42 oder 3, 10-14, 28"
						bind:value={tagsInput}
					/>
					<p class="field-hint">
						Ideal zum Nachdruck einzelner beschädigter Schilder (Bereich <span class="mono">
							1–{data.maxTagId}
						</span>, Duplikate werden automatisch entfernt).
					</p>
					{#if listValidation.invalidTokens.length > 0 || listValidation.outOfRangeTokens.length > 0}
						<p class="field-hint error-text" role="alert">
							{#if listValidation.invalidTokens.length > 0}
								Ungültige Einträge ignoriert:
								<code class="mono">{listValidation.invalidTokens.slice(0, 6).join(', ')}</code>.
							{/if}
							{#if listValidation.outOfRangeTokens.length > 0}
								Außerhalb von 1–{data.maxTagId}:
								<code class="mono">{listValidation.outOfRangeTokens.slice(0, 6).join(', ')}</code>.
							{/if}
						</p>
					{/if}
					{#if listValidation.truncatedCount > 0}
						<p class="field-hint error-text" role="status">
							Maximal {data.maxPrintBatch} Schilder pro Lauf – {listValidation.truncatedCount}
							weitere Nummern wurden abgeschnitten.
						</p>
					{/if}
				</div>
			{/if}

			<div class="field">
				<label for="sign-section-input">Sektionsname unter DAV-Logo</label>
				<input
					id="sign-section-input"
					type="text"
					maxlength={MAX_ROUTE_SIGN_SECTION_LENGTH}
					class="input"
					placeholder="z. B. Sektion Musterstadt"
					bind:value={sectionSubtitle}
				/>
			</div>

			<div class="field">
				<label for="sign-clearance-input">Griff-Freiraum oben (mm)</label>
				<input
					id="sign-clearance-input"
					type="number"
					min={MIN_HOLD_CLEARANCE_MM}
					max={MAX_HOLD_CLEARANCE_MM}
					step="1"
					class="input mono"
					bind:value={holdClearanceMm}
				/>
				<p class="field-hint">
					Standard 30 mm ({MIN_HOLD_CLEARANCE_MM}–{MAX_HOLD_CLEARANCE_MM} mm) – bleibt beim Druck komplett
					leer.
				</p>
			</div>

			<div class="field field-wide">
				<label for="sign-base-url-input">Basis-URL im QR-Code</label>
				<input
					id="sign-base-url-input"
					type="url"
					maxlength={MAX_QR_BASE_URL_LENGTH}
					class="input mono"
					placeholder="https://grad.dav-beispiel.de"
					bind:value={baseUrl}
				/>
				{#if cleanBaseUrl && selectedTagIds.length > 0}
					<p class="field-hint">
						Beispiel-Ziel: <code class="mono">{buildTagUrl(cleanBaseUrl, selectedTagIds[0])}</code>
					</p>
				{:else if !cleanBaseUrl}
					<p class="field-hint error-text" role="alert">
						Bitte eine gültige http://- oder https://-URL (max. {MAX_QR_BASE_URL_LENGTH} Zeichen) eingeben.
					</p>
				{/if}
			</div>

			<div class="field field-wide">
				<label for="sign-caption-input">Hinweis unter QR-Code (optional)</label>
				<input
					id="sign-caption-input"
					type="text"
					maxlength={MAX_ROUTE_SIGN_CAPTION_LENGTH}
					class="input"
					placeholder="z. B. Grad bewerten & ansehen"
					bind:value={caption}
				/>
			</div>
		</div>

		<label class="checkbox-row" for="sign-hold-guide-toggle">
			<input id="sign-hold-guide-toggle" type="checkbox" bind:checked={showHoldGuide} />
			<span>
				Griff-Schutzzone ({validHoldClearance} mm) in der Vorschau markieren (wird weder im PDF noch im
				Druck ausgegeben)
			</span>
		</label>

		<div class="banner banner-amber">
			<strong>Druck- &amp; Laminier-Hinweis:</strong> Das heruntergeladene PDF ist exakt auf
			<strong>DIN A6 (105 × 148 mm)</strong> mit 4,5 mm druckersicherem Rand angelegt (1 Schild pro
			Seite). Beim Druck direkt auf A6-Papier <strong>100 % (Tatsächliche Größe)</strong> wählen und anschließend
			dick laminieren, damit Edding-Einträge sauber abwischbar bleiben.
		</div>
	</section>
</div>

{#if signs.length > 0}
	<div class="a6-viewport" aria-label="DIN A6 Druckvorschau der Routenschilder">
		{#each signs as sign (sign.tagId)}
			<section class="a6-sheet" data-tag-id={sign.tagId}>
				<RouteSignSvg
					tagId={sign.tagId}
					qrSvg={sign.qrSvg}
					{sectionSubtitle}
					{caption}
					holdClearanceMm={validHoldClearance}
					{showHoldGuide}
				/>
			</section>
		{/each}
	</div>
{/if}

<style>
	.controls-shell {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}

	.controls-topbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		flex-wrap: wrap;
	}

	.action-buttons {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		flex-wrap: wrap;
	}

	.back-btn {
		padding-left: 0.4rem;
		padding-right: 0.75rem;
	}

	.controls-card {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.controls-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.75rem;
		flex-wrap: wrap;
	}

	.mode-switch {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.35rem;
		padding: 0.3rem;
		background: var(--bg-subtle);
		border: 1px solid var(--border-subtle);
		border-radius: var(--radius-md);
	}

	.mode-btn {
		min-height: 44px;
		padding: 0.4rem 0.65rem;
		border: none;
		border-radius: calc(var(--radius-md) - 4px);
		background: transparent;
		color: var(--text-secondary);
		font-weight: 600;
		font-size: 0.88rem;
		cursor: pointer;
		transition:
			background-color 140ms ease,
			color 140ms ease;
	}

	.mode-btn.active {
		background: var(--bg-surface);
		color: var(--text-primary);
		box-shadow: var(--shadow-press);
	}

	.controls-grid {
		display: grid;
		grid-template-columns: 1fr;
		gap: 0.75rem;
	}

	@media (min-width: 520px) {
		.controls-grid {
			grid-template-columns: 1fr 1fr;
		}
	}

	.field-wide {
		grid-column: 1 / -1;
	}

	.error-text {
		color: var(--danger-text);
	}

	.checkbox-row {
		display: flex;
		align-items: flex-start;
		gap: 0.65rem;
		font-size: 0.9rem;
		color: var(--text-primary);
		cursor: pointer;
	}

	.checkbox-row input {
		width: 20px;
		height: 20px;
		margin-top: 2px;
		flex-shrink: 0;
		accent-color: var(--brand);
	}

	/* Screen preview grid displays crisp 105 × 148 mm A6 cards */
	.a6-viewport {
		width: min(96vw, 900px);
		margin-left: 50%;
		transform: translateX(-50%);
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 1.5rem;
		padding: 0.5rem 0 2rem;
	}

	.a6-sheet {
		width: min(100%, 105mm);
		aspect-ratio: 105 / 148;
		background: #ffffff;
		color: #000000;
		box-shadow: 0 10px 30px hsl(156 24% 10% / 0.16);
		border: 1px solid var(--border-subtle);
		border-radius: 3px;
		overflow: hidden;
		flex-shrink: 0;
	}

	@media print {
		.a6-viewport {
			width: auto;
			margin: 0;
			transform: none;
			display: block;
			padding: 0;
			gap: 0;
		}

		.a6-sheet {
			width: 105mm;
			/* 0.5mm safety margin prevents blank trailing pages from browser/driver subpixel rounding */
			height: 147.5mm;
			aspect-ratio: auto;
			box-shadow: none;
			border: none;
			border-radius: 0;
			page-break-after: always;
			break-after: page;
		}

		.a6-sheet:last-child {
			page-break-after: auto;
			break-after: auto;
		}
	}
</style>
