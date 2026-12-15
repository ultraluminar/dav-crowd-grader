<script lang="ts">
	import { resolve } from '$app/paths';
	import WallPosterSvg from '#lib/components/WallPosterSvg.svelte';
	import {
		buildTagUrl,
		formatTagDisplayNumber,
		generateQrSvgPath,
		MAX_QR_BASE_URL_LENGTH
	} from '#lib/shared/qr.js';
	import {
		clampHoldClearanceMm,
		MAX_HOLD_CLEARANCE_MM,
		MAX_ROUTE_SIGN_CAPTION_LENGTH,
		MAX_ROUTE_SIGN_SECTION_LENGTH,
		MIN_HOLD_CLEARANCE_MM
	} from '#lib/shared/route-sign.js';
	import { clampSampleTagId, WALL_POSTER_PDF_FILENAME } from '#lib/shared/wall-poster.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let baseUrl = $derived(data.initialBaseUrl);
	let sectionSubtitle = $derived(data.initialSectionSubtitle);
	let sampleTagId = $derived(data.initialSampleTagId);
	let caption = $derived(data.initialCaption);
	let holdClearanceMm = $derived(data.initialHoldClearanceMm);

	let pdfBusy = $state(false);
	let pdfError = $state<string | null>(null);

	// Scope @page to DIN A4 portrait while this route is mounted and restore on navigation.
	$effect(() => {
		const styleEl = document.createElement('style');
		styleEl.dataset.printPageSize = 'a4-poster';
		styleEl.textContent = '@media print { @page { size: 210mm 297mm; margin: 0; } }';
		document.head.appendChild(styleEl);
		return () => {
			styleEl.remove();
		};
	});

	const validHoldClearance = $derived(clampHoldClearanceMm(holdClearanceMm));
	const validSampleTagId = $derived(clampSampleTagId(sampleTagId, data.maxTagId));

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

	const routeTagUrl = $derived(cleanBaseUrl ? buildTagUrl(cleanBaseUrl, validSampleTagId) : null);

	const qrData = $derived.by(() => {
		if (!cleanBaseUrl || !routeTagUrl) return null;
		try {
			return {
				homeQrSvg: generateQrSvgPath(cleanBaseUrl, 2),
				routeQrSvg: generateQrSvgPath(routeTagUrl, 3)
			};
		} catch {
			return null;
		}
	});

	async function handleDownloadPdf() {
		if (!cleanBaseUrl || pdfBusy) return;
		pdfBusy = true;
		pdfError = null;
		try {
			const { generateWallPosterPdf } = await import('#lib/shared/wall-poster-pdf.js');
			const pdfBytes = await generateWallPosterPdf({
				baseUrl: cleanBaseUrl,
				sectionSubtitle,
				sampleTagId: validSampleTagId,
				maxTagId: data.maxTagId,
				caption,
				holdClearanceMm: validHoldClearance,
				memberIdDigits: data.memberIdDigits,
				sessionTtlDays: data.sessionTtlDays,
				minConfidenceVotes: data.minConfidenceVotes
			});

			const copy = new Uint8Array(pdfBytes.byteLength);
			copy.set(pdfBytes);
			const blob = new Blob([copy.buffer], { type: 'application/pdf' });
			const objectUrl = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = objectUrl;
			link.download = WALL_POSTER_PDF_FILENAME;
			document.body.appendChild(link);
			link.click();
			link.remove();
			setTimeout(() => {
				URL.revokeObjectURL(objectUrl);
			}, 10_000);
		} catch {
			pdfError = 'Das A4-PDF konnte nicht erzeugt werden. Bitte prüfe die Eingaben.';
		} finally {
			pdfBusy = false;
		}
	}
</script>

<svelte:head>
	<title>A4-Aushang (Anleitung) · {data.sectionName}</title>
</svelte:head>

<div class="no-print controls-shell">
	<div class="controls-topbar">
		<a href={resolve('/admin')} class="btn btn-ghost back-btn">← Zurück zur Verwaltung</a>
		<div class="action-buttons">
			<button
				id="wall-poster-print-btn"
				type="button"
				class="btn btn-secondary"
				disabled={!qrData}
				onclick={() => {
					window.print();
				}}
			>
				Browser-Druck (A4)
			</button>
			<button
				id="wall-poster-pdf-btn"
				type="button"
				class="btn btn-primary"
				disabled={!qrData || pdfBusy}
				onclick={() => {
					void handleDownloadPdf();
				}}
			>
				{pdfBusy ? 'Erzeuge A4-PDF …' : 'Als A4-PDF herunterladen'}
			</button>
		</div>
	</div>

	<section class="card controls-card">
		<div class="controls-head">
			<div>
				<h1 class="card-title">Aushang-Generator (DIN A4)</h1>
				<p class="card-subtitle">
					Druckfertige DIN-A4-Anleitung (210 × 297 mm) für die Kletterwand – erklärt Aufbau der
					Routenschilder, 3-Schritte-Bewertung, Median und Zero-PII-Datenschutz mit beiden scanbaren
					QR-Codes.
				</p>
			</div>
			<span class="chip chip-brand mono">DIN A4 · 1 Seite</span>
		</div>

		{#if pdfError}
			<div class="banner banner-danger" role="alert">{pdfError}</div>
		{/if}

		<div class="controls-grid">
			<div class="field">
				<label for="poster-section-input">Sektionsname unter DAV-Logo</label>
				<input
					id="poster-section-input"
					type="text"
					maxlength={MAX_ROUTE_SIGN_SECTION_LENGTH}
					class="input"
					placeholder="z. B. Sektion Musterstadt"
					bind:value={sectionSubtitle}
				/>
			</div>

			<div class="field">
				<label for="poster-tag-input">Beispiel-Schild # auf dem Aushang</label>
				<input
					id="poster-tag-input"
					type="number"
					min="1"
					max={data.maxTagId}
					step="1"
					class="input mono"
					bind:value={sampleTagId}
				/>
				<p class="field-hint">
					Wird als Beispiel-Nummer ({formatTagDisplayNumber(validSampleTagId)}) und im
					Routenschild-QR-Code verwendet.
				</p>
			</div>

			<div class="field field-wide">
				<label for="poster-base-url-input">Basis-URL in beiden QR-Codes</label>
				<input
					id="poster-base-url-input"
					type="url"
					maxlength={MAX_QR_BASE_URL_LENGTH}
					class="input mono"
					placeholder="https://grad.dav-beispiel.de"
					bind:value={baseUrl}
				/>
				{#if cleanBaseUrl && routeTagUrl}
					<p class="field-hint">
						Startseite: <code class="mono">{cleanBaseUrl}</code> · Routenschild:
						<code class="mono">{routeTagUrl}</code>
					</p>
				{:else}
					<p class="field-hint error-text" role="alert">
						Bitte eine gültige http://- oder https://-URL (max. {MAX_QR_BASE_URL_LENGTH} Zeichen) eingeben.
					</p>
				{/if}
			</div>

			<div class="field">
				<label for="poster-clearance-input">Griff-Freiraum im Beispielschild (mm)</label>
				<input
					id="poster-clearance-input"
					type="number"
					min={MIN_HOLD_CLEARANCE_MM}
					max={MAX_HOLD_CLEARANCE_MM}
					step="1"
					class="input mono"
					bind:value={holdClearanceMm}
				/>
				<p class="field-hint">
					Standard 30 mm ({MIN_HOLD_CLEARANCE_MM}–{MAX_HOLD_CLEARANCE_MM} mm), passend zu den gedruckten
					A6-Schildern.
				</p>
			</div>

			<div class="field">
				<label for="poster-caption-input">Hinweis unter Schild-QR (optional)</label>
				<input
					id="poster-caption-input"
					type="text"
					maxlength={MAX_ROUTE_SIGN_CAPTION_LENGTH}
					class="input"
					placeholder="z. B. Grad bewerten & ansehen"
					bind:value={caption}
				/>
			</div>
		</div>

		<div class="banner banner-amber">
			<strong>Druck-Hinweis:</strong> Das PDF ist exakt im Format
			<strong>DIN A4 (210 × 297 mm)</strong> mit 12 mm druckersicherem Rand angelegt. Beim Ausdruck
			<strong>100 % (Tatsächliche Größe)</strong> wählen und im Schaukasten oder laminiert neben den Einstiegen
			aushängen.
		</div>
	</section>
</div>

{#if cleanBaseUrl && qrData}
	<div class="a4-poster-viewport" aria-label="DIN A4 Druckvorschau des Aushangs">
		<section class="a4-poster-sheet">
			<WallPosterSvg
				baseUrl={cleanBaseUrl}
				homeQrSvg={qrData.homeQrSvg}
				routeQrSvg={qrData.routeQrSvg}
				{sectionSubtitle}
				sampleTagId={validSampleTagId}
				{caption}
				holdClearanceMm={validHoldClearance}
				memberIdDigits={data.memberIdDigits}
				sessionTtlDays={data.sessionTtlDays}
				minConfidenceVotes={data.minConfidenceVotes}
			/>
		</section>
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

	/* Screen preview shows crisp DIN A4 sheet */
	.a4-poster-viewport {
		width: min(96vw, 820px);
		margin-left: 50%;
		transform: translateX(-50%);
		display: flex;
		justify-content: center;
		padding: 0.5rem 0 2.5rem;
	}

	.a4-poster-sheet {
		width: min(100%, 210mm);
		aspect-ratio: 210 / 297;
		background: #ffffff;
		color: #000000;
		box-shadow: 0 12px 34px hsl(156 24% 10% / 0.16);
		border: 1px solid var(--border-subtle);
		border-radius: 3px;
		overflow: hidden;
		flex-shrink: 0;
	}

	@media print {
		.a4-poster-viewport {
			width: auto;
			margin: 0;
			transform: none;
			display: block;
			padding: 0;
		}

		.a4-poster-sheet {
			width: 210mm;
			/* 0.5mm safety margin prevents blank trailing pages from browser subpixel rounding */
			height: 296.5mm;
			aspect-ratio: auto;
			box-shadow: none;
			border: none;
			border-radius: 0;
			page-break-after: auto;
			break-after: auto;
		}
	}
</style>
