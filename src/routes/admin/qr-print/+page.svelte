<script lang="ts">
	import { resolve } from '$app/paths';
	import {
		buildTagUrl,
		formatTagDisplayNumber,
		generateQrSvgPath,
		getQrPreset,
		MAX_QR_BASE_URL_LENGTH,
		paginateQrStickers,
		QR_PRINT_PRESETS,
		type QrPresetId
	} from '#lib/shared/qr.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let fromTag = $derived(data.initialFrom);
	let toTag = $derived(data.initialTo);
	let presetId = $derived<QrPresetId>(data.initialPresetId);
	let baseUrl = $derived(data.initialBaseUrl);
	let caption = $derived(data.initialCaption);
	let skipLabels = $derived(data.initialSkip);
	let offsetXmm = $state(0);
	let offsetYmm = $state(0);

	const preset = $derived(getQrPreset(presetId));
	const perPage = $derived(preset.cols * preset.rows);

	const validFrom = $derived(
		Number.isFinite(fromTag) ? Math.min(data.maxTagId, Math.max(1, Math.floor(fromTag))) : 1
	);
	const validTo = $derived(
		Number.isFinite(toTag)
			? Math.min(
					data.maxTagId,
					validFrom + data.maxPrintBatch - 1,
					Math.max(validFrom, Math.floor(toTag))
				)
			: validFrom
	);
	const validSkip = $derived(
		Number.isFinite(skipLabels)
			? Math.min(Math.max(0, perPage - 1), Math.max(0, Math.floor(skipLabels)))
			: 0
	);
	const validOffsetX = $derived(
		Number.isFinite(offsetXmm) ? Math.min(8, Math.max(-8, offsetXmm)) : 0
	);
	const validOffsetY = $derived(
		Number.isFinite(offsetYmm) ? Math.min(8, Math.max(-8, offsetYmm)) : 0
	);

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

	const stickerCount = $derived(cleanBaseUrl ? validTo - validFrom + 1 : 0);

	const pages = $derived.by(() => {
		if (!cleanBaseUrl) return [];
		const rawPages = paginateQrStickers(validFrom, validTo, perPage, validSkip);
		try {
			return rawPages.map((slots) =>
				slots.map((slot) => {
					if (slot.tagId === null) return null;
					const url = buildTagUrl(cleanBaseUrl, slot.tagId);
					return {
						tagId: slot.tagId,
						displayNumber: formatTagDisplayNumber(slot.tagId),
						url,
						svg: generateQrSvgPath(url, 3)
					};
				})
			);
		} catch {
			return [];
		}
	});

	const cutPresets = QR_PRINT_PRESETS.filter((p) => p.category === 'cut');
	const labelPresets = QR_PRINT_PRESETS.filter((p) => p.category === 'label');
</script>

<svelte:head>
	<title>QR-Sticker-Druck (#{validFrom}–#{validTo}) · {data.sectionName}</title>
</svelte:head>

<div class="no-print controls-shell">
	<div class="controls-topbar">
		<a href={resolve('/admin')} class="btn btn-ghost back-btn">← Zurück zur Verwaltung</a>
		<button
			id="qr-print-btn"
			type="button"
			class="btn btn-primary"
			disabled={pages.length === 0}
			onclick={() => {
				window.print();
			}}
		>
			Drucken / Als PDF speichern
		</button>
	</div>

	<section class="card controls-card">
		<div class="controls-head">
			<div>
				<h1 class="card-title">QR-Sticker-Generator (A4)</h1>
				<p class="card-subtitle">
					Fehlerkorrekturstufe <strong>H</strong> (30 % Beschädigungstoleranz) mit kurzer URL und klarschriftlicher
					Schild-Nummer.
				</p>
			</div>
			{#if pages.length > 0}
				<span class="chip chip-brand mono">
					{stickerCount} Sticker · {pages.length}
					{pages.length === 1 ? 'A4-Seite' : 'A4-Seiten'}
				</span>
			{/if}
		</div>

		<div class="controls-grid">
			<div class="field">
				<label for="qr-from-input">Von Schild #</label>
				<input
					id="qr-from-input"
					type="number"
					min="1"
					max={data.maxTagId}
					class="input mono"
					bind:value={fromTag}
				/>
			</div>

			<div class="field">
				<label for="qr-to-input">Bis Schild #</label>
				<input
					id="qr-to-input"
					type="number"
					min={validFrom}
					max={Math.min(data.maxTagId, validFrom + data.maxPrintBatch - 1)}
					class="input mono"
					bind:value={toTag}
				/>
			</div>

			<div class="field field-wide">
				<label for="qr-preset-select">Druckformat (A4 Hochformat)</label>
				<select id="qr-preset-select" class="select" bind:value={presetId}>
					<optgroup label="Selbst-Zuschnitt & Laminieren">
						{#each cutPresets as p (p.id)}
							<option value={p.id}>{p.name}</option>
						{/each}
					</optgroup>
					<optgroup label="A4-Klebeetiketten-Bögen">
						{#each labelPresets as p (p.id)}
							<option value={p.id}>{p.name}</option>
						{/each}
					</optgroup>
				</select>
				<p class="field-hint">{preset.description}</p>
			</div>

			<div class="field field-wide">
				<label for="qr-base-url-input">Basis-URL im QR-Code</label>
				<input
					id="qr-base-url-input"
					type="url"
					maxlength={MAX_QR_BASE_URL_LENGTH}
					class="input mono"
					placeholder="https://grad.dav-beispiel.de"
					bind:value={baseUrl}
				/>
				{#if cleanBaseUrl}
					<p class="field-hint">
						Beispiel-Ziel: <code class="mono">{buildTagUrl(cleanBaseUrl, validFrom)}</code>
					</p>
				{:else}
					<p class="field-hint error-text">
						Bitte eine gültige http://- oder https://-URL (max. {MAX_QR_BASE_URL_LENGTH} Zeichen) eingeben.
					</p>
				{/if}
			</div>

			<div class="field">
				<label for="qr-caption-input">Zusatzzeile (optional)</label>
				<input
					id="qr-caption-input"
					type="text"
					maxlength="32"
					class="input"
					placeholder="z. B. Route bewerten"
					bind:value={caption}
				/>
			</div>

			<div class="field">
				<label for="qr-skip-input">Leere Plätze überspringen</label>
				<input
					id="qr-skip-input"
					type="number"
					min="0"
					max={perPage - 1}
					class="input mono"
					bind:value={skipLabels}
				/>
				<p class="field-hint">Für angefangene Etikettenbögen (0–{perPage - 1}).</p>
			</div>

			<div class="field">
				<label for="qr-offset-x">Drucker-Offset X (mm)</label>
				<input
					id="qr-offset-x"
					type="number"
					step="0.5"
					min="-8"
					max="8"
					class="input mono"
					bind:value={offsetXmm}
				/>
			</div>

			<div class="field">
				<label for="qr-offset-y">Drucker-Offset Y (mm)</label>
				<input
					id="qr-offset-y"
					type="number"
					step="0.5"
					min="-8"
					max="8"
					class="input mono"
					bind:value={offsetYmm}
				/>
			</div>
		</div>

		<div class="banner banner-amber">
			<strong>Druck-Hinweis:</strong> Im Druckdialog die Skalierung unbedingt auf
			<strong>100 % (Tatsächliche Größe)</strong> stellen und die Seitenränder auf
			<strong>Keine</strong> setzen. Für die Kletterwand wetterfeste Polyester-Etiketten oder Laminierung
			verwenden.
		</div>
	</section>
</div>

{#if pages.length > 0}
	<div class="sheet-viewport" aria-label="A4-Druckvorschau der QR-Sticker">
		{#each pages as pageSlots, pageIndex (pageIndex)}
			<section
				class="a4-sheet"
				style="
					--pad-top: {Math.max(0, preset.marginTopMm + validOffsetY)}mm;
					--pad-left: {Math.max(0, preset.marginLeftMm + validOffsetX)}mm;
					--col-w: {preset.widthMm}mm;
					--row-h: {preset.heightMm}mm;
					--cols: {preset.cols};
					--col-gap: {preset.colGapMm}mm;
					--row-gap: {preset.rowGapMm}mm;
					--qr-size: {preset.qrSizeMm}mm;
				"
			>
				<div class="sheet-grid">
					{#each pageSlots as item, slotIndex (slotIndex)}
						{#if item === null}
							<div class="sticker sticker-empty" aria-hidden="true"></div>
						{:else}
							<article
								class="sticker"
								class:sticker-vertical={preset.orientation === 'vertical'}
								class:sticker-horizontal={preset.orientation === 'horizontal'}
								class:sticker-cut={preset.showCutMarks}
								class:sticker-compact={preset.id === 'avery-38x21'}
							>
								<svg
									class="qr-svg"
									viewBox="0 0 {item.svg.viewBoxSize} {item.svg.viewBoxSize}"
									shape-rendering="crispEdges"
									role="img"
									aria-label="QR-Code für Schild {item.displayNumber}"
								>
									<rect width="100%" height="100%" fill="#ffffff" />
									<path d={item.svg.pathData} fill="#000000" />
								</svg>
								<div class="sticker-meta">
									<span class="sticker-num mono">{item.displayNumber}</span>
									{#if caption.trim().length > 0}
										<span class="sticker-caption">{caption.trim()}</span>
									{/if}
								</div>
							</article>
						{/if}
					{/each}
				</div>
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

	.controls-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.75rem;
	}

	.field-wide {
		grid-column: 1 / -1;
	}

	.error-text {
		color: var(--danger-text);
	}

	/* Screen Preview Container breaks out cleanly so full 210mm A4 sheet is visible */
	.sheet-viewport {
		width: min(96vw, 840px);
		margin-left: 50%;
		transform: translateX(-50%);
		overflow-x: auto;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1.5rem;
		padding: 0.5rem 0 1.5rem;
	}

	.a4-sheet {
		width: 210mm;
		height: 297mm;
		background: #ffffff;
		color: #000000;
		padding-top: var(--pad-top);
		padding-left: var(--pad-left);
		box-shadow: 0 10px 34px hsl(156 24% 10% / 0.16);
		border: 1px solid var(--border-subtle);
		flex-shrink: 0;
		overflow: hidden;
	}

	.sheet-grid {
		display: grid;
		grid-template-columns: repeat(var(--cols), var(--col-w));
		grid-auto-rows: var(--row-h);
		column-gap: var(--col-gap);
		row-gap: var(--row-gap);
	}

	.sticker {
		width: var(--col-w);
		height: var(--row-h);
		display: flex;
		align-items: center;
		justify-content: center;
		overflow: hidden;
		background: #ffffff;
		color: #000000;
		padding: 1.5mm;
	}

	.sticker-empty {
		border: 1px dashed #e2e5e2;
		background: #fafbfa;
	}

	.sticker-cut {
		border: 0.25mm dashed #9aa39d;
	}

	.sticker-vertical {
		flex-direction: column;
		justify-content: center;
		gap: 1.2mm;
	}

	.sticker-horizontal {
		flex-direction: row;
		justify-content: flex-start;
		gap: 2.2mm;
		padding: 1.2mm 2mm;
	}

	.qr-svg {
		width: var(--qr-size);
		height: var(--qr-size);
		flex-shrink: 0;
		display: block;
	}

	.sticker-meta {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		min-width: 0;
		line-height: 1.05;
	}

	.sticker-horizontal .sticker-meta {
		align-items: flex-start;
		flex: 1;
	}

	.sticker-num {
		font-weight: 800;
		font-size: 13pt;
		letter-spacing: -0.02em;
		color: #000000;
	}

	.sticker-horizontal .sticker-num {
		font-size: 14pt;
	}

	.sticker-compact .sticker-num {
		font-size: 11.5pt;
	}

	.sticker-caption {
		margin-top: 0.6mm;
		font-size: 6.5pt;
		font-weight: 600;
		color: #2b352f;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.sticker-compact .sticker-caption {
		font-size: 5.5pt;
	}

	@media print {
		.sheet-viewport {
			width: auto;
			margin: 0;
			transform: none;
			overflow: visible;
			padding: 0;
			gap: 0;
			display: block;
		}

		.a4-sheet {
			width: 210mm;
			/* 0.5mm safety margin prevents blank trailing pages from browser/driver subpixel rounding */
			height: 296.5mm;
			box-shadow: none;
			border: none;
			page-break-after: always;
			break-after: page;
		}

		.a4-sheet:last-child {
			page-break-after: auto;
			break-after: auto;
		}

		.sticker-empty {
			border: none;
			background: transparent;
		}
	}
</style>
