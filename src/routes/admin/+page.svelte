<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import {
		decodeCsvBytes,
		guessMemberColumns,
		parseCsv,
		preHashCsvRows,
		type CsvPreHashSummary,
		type ParsedCsv
	} from '#lib/shared/csv.js';
	import {
		isCycleLabelTaken,
		MAX_CYCLE_LABEL_LENGTH,
		normalizeCycleLabel,
		suggestUniqueCycleLabel
	} from '#lib/shared/cycle.js';
	import { formatGermanDate } from '#lib/shared/format.js';
	import { isWebCryptoAvailable } from '#lib/shared/member-hash.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Admin login state
	let password = $state('');
	let loginBusy = $state(false);
	let loginError = $state<string | null>(null);

	// Admin tabs
	let activeTab = $state<'cycles' | 'members'>('cycles');
	let loggingOut = $state(false);

	// Cycle reset state (prefilled with seasonal automatic label)
	let cycleLabel = $derived(data.authenticated ? data.defaultCycleLabel : '');
	let cycleConfirm = $state(false);
	let cycleBusy = $state(false);
	let cycleFeedback = $state<{ type: 'success' | 'error'; text: string } | null>(null);

	const existingCycleLabels = $derived(data.authenticated ? data.cycles.map((c) => c.label) : []);
	const normalizedCycleLabel = $derived(normalizeCycleLabel(cycleLabel));
	const isCycleLabelEmpty = $derived(normalizedCycleLabel.length === 0);
	const hasCycleLabelCollision = $derived(
		!isCycleLabelEmpty && isCycleLabelTaken(normalizedCycleLabel, existingCycleLabels)
	);
	const suggestedCycleLabel = $derived(
		hasCycleLabelCollision
			? suggestUniqueCycleLabel(normalizedCycleLabel, existingCycleLabels)
			: null
	);

	// Local CSV pre-hash state (never leaves the browser in plaintext)
	let dragOver = $state(false);
	let csvFileName = $state<string | null>(null);
	let csvEncoding = $state<'utf-8' | 'windows-1252' | null>(null);
	let parsedCsv = $state<ParsedCsv | null>(null);
	let numberCol = $state(0);
	let lastNameCol = $state(1);
	let hashingCsv = $state(false);
	let hashSummary = $state<CsvPreHashSummary | null>(null);
	let syncBusy = $state(false);
	let syncFeedback = $state<{ type: 'success' | 'error'; text: string } | null>(null);

	async function handleAdminLogin(event: SubmitEvent) {
		event.preventDefault();
		loginError = null;
		loginBusy = true;
		try {
			const res = await fetch('/api/admin/login', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ password })
			});
			const payload = (await res.json().catch(() => ({}))) as { error?: string };
			if (!res.ok) {
				loginError = payload.error ?? 'Anmeldung fehlgeschlagen.';
				return;
			}
			password = '';
			await invalidateAll();
		} catch {
			loginError = 'Verbindung fehlgeschlagen.';
		} finally {
			loginBusy = false;
		}
	}

	async function handleAdminLogout() {
		loggingOut = true;
		try {
			await fetch('/api/admin/logout', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: '{}'
			});
			await invalidateAll();
		} finally {
			loggingOut = false;
		}
	}

	async function handleStartCycle(event: SubmitEvent) {
		event.preventDefault();
		if (!cycleConfirm || cycleBusy || isCycleLabelEmpty || hasCycleLabelCollision) return;
		cycleBusy = true;
		cycleFeedback = null;
		try {
			const res = await fetch('/api/admin/cycles', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ label: normalizedCycleLabel, confirm: true })
			});
			const payload = (await res.json().catch(() => ({}))) as {
				error?: string;
				activeCycle?: { label: string };
			};
			if (!res.ok) {
				if (res.status === 401) {
					await invalidateAll();
				}
				cycleFeedback = {
					type: 'error',
					text: payload.error ?? 'Zyklus konnte nicht gestartet werden.'
				};
				return;
			}
			cycleConfirm = false;
			cycleFeedback = {
				type: 'success',
				text: `Neuer Umschraub-Zyklus „${payload.activeCycle?.label ?? ''}“ gestartet. Alle Schilder stehen wieder auf 0 Bewertungen.`
			};
			await invalidateAll();
		} catch {
			cycleFeedback = { type: 'error', text: 'Verbindung fehlgeschlagen.' };
		} finally {
			cycleBusy = false;
		}
	}

	let hashRunId = 0;

	async function recomputeLocalHashes(csv: ParsedCsv, numIdx: number, nameIdx: number) {
		const runId = ++hashRunId;
		if (!isWebCryptoAvailable()) {
			syncFeedback = {
				type: 'error',
				text: 'Web Crypto API nicht verfügbar. Bitte Admin-Panel über HTTPS öffnen.'
			};
			return;
		}
		hashingCsv = true;
		syncFeedback = null;
		try {
			const summary = await preHashCsvRows(csv.rows, numIdx, nameIdx, data.normalization);
			if (runId !== hashRunId) return;
			hashSummary = summary;
		} catch {
			if (runId !== hashRunId) return;
			syncFeedback = { type: 'error', text: 'Fehler beim lokalen Hashen der CSV-Daten.' };
			hashSummary = null;
		} finally {
			if (runId === hashRunId) {
				hashingCsv = false;
			}
		}
	}

	async function loadCsvFile(file: File) {
		hashRunId++;
		syncFeedback = null;
		hashSummary = null;
		try {
			const buffer = await file.arrayBuffer();
			const decoded = decodeCsvBytes(buffer);
			const parsed = parseCsv(decoded.text);

			if (parsed.headers.length < 2 || parsed.rows.length === 0) {
				syncFeedback = {
					type: 'error',
					text: 'Die Datei enthält keine gültige CSV-Tabelle mit mindestens 2 Spalten und einer Datenzeile.'
				};
				parsedCsv = null;
				return;
			}

			const guessed = guessMemberColumns(parsed.headers);
			csvFileName = file.name;
			csvEncoding = decoded.encoding;
			parsedCsv = parsed;
			numberCol = guessed.numberColumnIndex;
			lastNameCol = guessed.lastNameColumnIndex;

			await recomputeLocalHashes(parsed, numberCol, lastNameCol);
		} catch {
			syncFeedback = { type: 'error', text: 'CSV-Datei konnte nicht gelesen werden.' };
		}
	}

	function handleFileInputChange(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (file) {
			void loadCsvFile(file);
		}
	}

	function handleDrop(event: DragEvent) {
		event.preventDefault();
		dragOver = false;
		const file = event.dataTransfer?.files?.[0];
		if (file) {
			void loadCsvFile(file);
		}
	}

	async function handleSyncHashes() {
		if (!hashSummary || hashSummary.preHashes.length === 0 || syncBusy) return;
		syncBusy = true;
		syncFeedback = null;
		try {
			const res = await fetch('/api/admin/members/sync', {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ preHashes: hashSummary.preHashes })
			});
			const payload = (await res.json().catch(() => ({}))) as {
				error?: string;
				count?: number;
			};
			if (!res.ok) {
				if (res.status === 401) {
					await invalidateAll();
				}
				syncFeedback = {
					type: 'error',
					text: payload.error ?? 'Synchronisation fehlgeschlagen.'
				};
				return;
			}

			syncFeedback = {
				type: 'success',
				text: `${payload.count ?? hashSummary.uniqueHashCount} Mitglieder-Hashes erfolgreich synchronisiert. Bitte lösche die Klartext-CSV anschließend von deinem Rechner.`
			};
			parsedCsv = null;
			hashSummary = null;
			csvFileName = null;
			await invalidateAll();
		} catch {
			syncFeedback = { type: 'error', text: 'Verbindung zum Server fehlgeschlagen.' };
		} finally {
			syncBusy = false;
		}
	}
</script>

<svelte:head>
	<title>Admin · {data.sectionName}</title>
</svelte:head>

{#if !data.authenticated}
	<section class="card admin-login-card">
		<h1 class="card-title">Admin-Verwaltung</h1>
		<p class="card-subtitle">
			Für Umschraub-Resets und die Aktualisierung der gehashten Mitgliederliste.
		</p>

		<form class="stack" onsubmit={handleAdminLogin}>
			<div class="field">
				<label for="admin-password-input">Admin-Passwort</label>
				<input
					id="admin-password-input"
					name="password"
					type="password"
					autocomplete="current-password"
					class="input"
					bind:value={password}
					disabled={loginBusy}
					required
				/>
			</div>

			{#if loginError}
				<div class="banner banner-danger" role="alert">{loginError}</div>
			{/if}

			<button
				id="admin-login-submit"
				type="submit"
				class="btn btn-primary btn-block"
				disabled={loginBusy}
			>
				{loginBusy ? 'Prüfe …' : 'Anmelden'}
			</button>
		</form>
	</section>
{:else}
	{@const activeCycleStats = data.cycles.find((c) => c.isActive)}
	{@const archivedCycles = data.cycles.filter((c) => !c.isActive)}

	<div class="admin-topbar">
		<h1 class="admin-title">Verwaltung</h1>
		<button
			id="admin-logout-btn"
			type="button"
			class="btn btn-secondary"
			disabled={loggingOut}
			onclick={handleAdminLogout}
		>
			Abmelden
		</button>
	</div>

	<div class="tab-bar" role="tablist" aria-label="Admin-Bereiche">
		<button
			id="tab-cycles"
			type="button"
			role="tab"
			aria-selected={activeTab === 'cycles'}
			class="tab-btn"
			class:active={activeTab === 'cycles'}
			onclick={() => {
				activeTab = 'cycles';
			}}
		>
			Umschrauben & Zyklen
		</button>
		<button
			id="tab-members"
			type="button"
			role="tab"
			aria-selected={activeTab === 'members'}
			class="tab-btn"
			class:active={activeTab === 'members'}
			onclick={() => {
				activeTab = 'members';
			}}
		>
			Mitglieder-Sync ({data.memberSync.count})
		</button>
	</div>

	{#if activeTab === 'cycles'}
		<section class="card stack">
			<div class="row-between">
				<div>
					<h2 class="card-title">Aktiver Zyklus: {data.activeCycle.label}</h2>
					<p class="card-subtitle">
						Gestartet am {formatGermanDate(data.activeCycle.startedAt, true)}
					</p>
				</div>
				<span class="chip chip-brand">Aktiv</span>
			</div>

			{#if activeCycleStats}
				<div class="kpi-row">
					<div class="kpi-box">
						<span class="kpi-num mono">{activeCycleStats.voteCount}</span>
						<span class="kpi-label">Bewertungen gesamt</span>
					</div>
					<div class="kpi-box">
						<span class="kpi-num mono">{activeCycleStats.ratedTagCount}</span>
						<span class="kpi-label">Bewertete Schilder</span>
					</div>
				</div>
			{/if}
		</section>

		<section class="card stack">
			<div>
				<h2 class="card-title">Neuen Umschraub-Zyklus starten</h2>
				<p class="card-subtitle">
					Archiviert den aktuellen Zyklus und setzt alle QR-Schilder sauber auf 0 Bewertungen
					zurück.
				</p>
			</div>

			<form class="stack" onsubmit={handleStartCycle} novalidate>
				<div class="field">
					<label for="cycle-label-input">Bezeichnung</label>
					<input
						id="cycle-label-input"
						type="text"
						class="input"
						class:input-invalid={hasCycleLabelCollision || isCycleLabelEmpty}
						maxlength={MAX_CYCLE_LABEL_LENGTH}
						aria-invalid={hasCycleLabelCollision || isCycleLabelEmpty}
						aria-describedby="cycle-label-status"
						bind:value={cycleLabel}
						disabled={cycleBusy}
						required
					/>
					{#if hasCycleLabelCollision}
						<p id="cycle-label-status" class="field-error" role="alert">
							Ein Zyklus mit dem Namen „{normalizedCycleLabel}“ existiert bereits. Der Name muss
							eindeutig sein.
							{#if suggestedCycleLabel}
								<button
									type="button"
									class="suggestion-btn"
									onclick={() => {
										cycleLabel = suggestedCycleLabel;
									}}
								>
									„{suggestedCycleLabel}“ übernehmen
								</button>
							{/if}
						</p>
					{:else if isCycleLabelEmpty}
						<p id="cycle-label-status" class="field-error" role="alert">
							Bitte gib eine eindeutige Bezeichnung für den Umschraub-Zyklus ein.
						</p>
					{:else}
						<p id="cycle-label-status" class="field-hint">
							Automatisch nach Jahreszeit vorausgefüllt – bei Bedarf frei anpassbar.
						</p>
					{/if}
				</div>

				<label class="checkbox-row" for="cycle-confirm-checkbox">
					<input
						id="cycle-confirm-checkbox"
						type="checkbox"
						bind:checked={cycleConfirm}
						disabled={cycleBusy}
					/>
					<span>
						Ja, der aktuelle Zyklus soll archiviert werden und alle Routen starten bei 0
						Bewertungen.
					</span>
				</label>

				{#if cycleFeedback}
					<div
						class="banner"
						class:banner-success={cycleFeedback.type === 'success'}
						class:banner-danger={cycleFeedback.type === 'error'}
						role="status"
					>
						{cycleFeedback.text}
					</div>
				{/if}

				<button
					id="start-cycle-btn"
					type="submit"
					class="btn btn-primary"
					disabled={!cycleConfirm || cycleBusy || isCycleLabelEmpty || hasCycleLabelCollision}
				>
					{cycleBusy ? 'Starte neuen Zyklus …' : 'Neuen Umschraub-Zyklus starten'}
				</button>
			</form>
		</section>

		{#if archivedCycles.length > 0}
			<section class="card stack">
				<h2 class="card-title">Archivierte Zyklen</h2>
				<div class="cycle-list">
					{#each archivedCycles as cycle (cycle.id)}
						<div class="cycle-item">
							<div>
								<strong>{cycle.label}</strong>
								<p class="field-hint">
									{formatGermanDate(cycle.startedAt)} – {formatGermanDate(cycle.archivedAt)}
								</p>
							</div>
							<div class="cycle-item-stats mono">
								<span>{cycle.voteCount} Votes</span>
								<span>·</span>
								<span>{cycle.ratedTagCount} Schilder</span>
							</div>
						</div>
					{/each}
				</div>
			</section>
		{/if}
	{:else}
		<section class="card stack">
			<div class="row-between">
				<div>
					<h2 class="card-title">Mitglieder-Sync (Zero-PII)</h2>
					<p class="card-subtitle">
						Aktuell gespeichert: <strong class="mono">{data.memberSync.count}</strong> Hashes
						{#if data.memberSync.lastSyncedAt}
							(Stand: {formatGermanDate(data.memberSync.lastSyncedAt, true)})
						{/if}
					</p>
				</div>
			</div>

			<div class="banner banner-success">
				<strong>Lokale Verarbeitung im Browser:</strong> Die CSV-Datei wird direkt auf deinem Rechner
				normalisiert und mit SHA-256 vorgehasht. Klartext-Namen und Mitgliedsnummern verlassen deinen
				Browser niemals.
			</div>

			<div
				class="dropzone"
				class:drag-over={dragOver}
				role="region"
				aria-label="CSV-Datei hier ablegen"
				ondragover={(e) => {
					e.preventDefault();
					dragOver = true;
				}}
				ondragleave={() => {
					dragOver = false;
				}}
				ondrop={handleDrop}
			>
				<p class="dropzone-title">
					{csvFileName ? `Geladen: ${csvFileName}` : 'CSV-Export aus DAV-Verwaltung hier ablegen'}
				</p>
				<p class="field-hint">Unterstützt Semikolon (;), Komma (,), UTF-8 und Windows-1252.</p>
				<label class="btn btn-secondary file-btn" for="csv-file-input"> CSV-Datei auswählen </label>
				<input
					id="csv-file-input"
					type="file"
					accept=".csv,.txt,text/csv"
					class="sr-only"
					onchange={handleFileInputChange}
				/>
			</div>

			{#if parsedCsv}
				<div class="column-grid">
					<div class="field">
						<label for="col-number-select">Spalte: Mitgliedsnummer</label>
						<select
							id="col-number-select"
							class="select"
							bind:value={numberCol}
							onchange={() => {
								if (parsedCsv) void recomputeLocalHashes(parsedCsv, numberCol, lastNameCol);
							}}
						>
							{#each parsedCsv.headers as header, idx (idx)}
								<option value={idx}>{header || `Spalte ${idx + 1}`}</option>
							{/each}
						</select>
					</div>

					<div class="field">
						<label for="col-lastname-select">Spalte: Nachname</label>
						<select
							id="col-lastname-select"
							class="select"
							bind:value={lastNameCol}
							onchange={() => {
								if (parsedCsv) void recomputeLocalHashes(parsedCsv, numberCol, lastNameCol);
							}}
						>
							{#each parsedCsv.headers as header, idx (idx)}
								<option value={idx}>{header || `Spalte ${idx + 1}`}</option>
							{/each}
						</select>
					</div>
				</div>

				<p class="field-hint">
					Erkanntes Format: <strong class="mono">{csvEncoding}</strong>, Trennzeichen
					<strong class="mono">
						{parsedCsv.delimiter === '\t' ? 'TAB' : parsedCsv.delimiter}
					</strong>, Normalisierung: <strong class="mono">{data.normalization.mode}</strong> (max.
					{data.normalization.digits} Endziffern).
				</p>
			{/if}

			{#if hashingCsv}
				<p class="card-subtitle">Berechne Hashes lokal im Browser …</p>
			{:else if hashSummary}
				<div class="kpi-row">
					<div class="kpi-box">
						<span class="kpi-num mono">{hashSummary.uniqueHashCount}</span>
						<span class="kpi-label">Eindeutige Hashes</span>
					</div>
					<div class="kpi-box">
						<span class="kpi-num mono">{hashSummary.skippedRows.length}</span>
						<span class="kpi-label">Übersprungene Zeilen</span>
					</div>
				</div>

				{#if hashSummary.exactDuplicateCount > 0}
					<p class="field-hint">
						{hashSummary.exactDuplicateCount} doppelte Zeile(n) wurden automatisch zusammengeführt.
					</p>
				{/if}

				{#if hashSummary.normalizationCollisionCount > 0}
					<div class="banner banner-amber" role="alert">
						<strong>Achtung ({hashSummary.normalizationCollisionCount} Kollision(en)):</strong>
						Unterschiedliche Zeilen ergeben denselben normalisierten Hash (z. B. gleiche Endnummer & Nachname
						in verschiedenen Ortsgruppen). Prüfe ggf. <code>MEMBER_ID_DIGITS</code> oder die gewählten
						Spalten.
					</div>
				{/if}

				{#if hashSummary.skippedRows.length > 0}
					<details class="skipped-details">
						<summary>
							Übersprungene Zeilennummern anzeigen ({hashSummary.skippedRows.length})
						</summary>
						<p class="field-hint mono">
							{hashSummary.skippedRows
								.slice(0, 50)
								.map((r) => `Zeile ${r.rowNumber} (${r.reason})`)
								.join(', ')}
							{hashSummary.skippedRows.length > 50 ? ' …' : ''}
						</p>
					</details>
				{/if}

				<button
					id="sync-hashes-btn"
					type="button"
					class="btn btn-primary btn-block"
					disabled={syncBusy || hashSummary.uniqueHashCount === 0}
					onclick={handleSyncHashes}
				>
					{syncBusy
						? 'Synchronisiere Hashes …'
						: `${hashSummary.uniqueHashCount} Hashes jetzt synchronisieren`}
				</button>
			{/if}

			{#if syncFeedback}
				<div
					class="banner"
					class:banner-success={syncFeedback.type === 'success'}
					class:banner-danger={syncFeedback.type === 'error'}
					role="status"
				>
					{syncFeedback.text}
				</div>
			{/if}
		</section>
	{/if}
{/if}

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.95rem;
	}

	.admin-login-card {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.admin-topbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.admin-title {
		margin: 0;
		font-size: 1.45rem;
		font-weight: 800;
		letter-spacing: -0.02em;
	}

	.tab-bar {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.4rem;
		padding: 0.3rem;
		background: var(--bg-subtle);
		border: 1px solid var(--border-subtle);
		border-radius: var(--radius-md);
	}

	.tab-btn {
		min-height: 44px;
		border: none;
		border-radius: calc(var(--radius-md) - 4px);
		background: transparent;
		color: var(--text-secondary);
		font-weight: 600;
		font-size: 0.92rem;
		cursor: pointer;
		transition:
			background-color 140ms ease,
			color 140ms ease;
	}

	.tab-btn.active {
		background: var(--bg-surface);
		color: var(--text-primary);
		box-shadow: var(--shadow-press);
	}

	.row-between {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.75rem;
		flex-wrap: wrap;
	}

	.kpi-row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.7rem;
	}

	.kpi-box {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		padding: 0.85rem 1rem;
		border-radius: var(--radius-md);
		background: var(--bg-subtle);
		border: 1px solid var(--border-subtle);
	}

	.kpi-num {
		font-size: 1.55rem;
		font-weight: 800;
		color: var(--text-primary);
	}

	.kpi-label {
		font-size: 0.82rem;
		color: var(--text-secondary);
	}

	.checkbox-row {
		display: flex;
		align-items: flex-start;
		gap: 0.65rem;
		font-size: 0.92rem;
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

	.cycle-list {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
	}

	.cycle-item {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		flex-wrap: wrap;
		padding: 0.75rem 0.9rem;
		border-radius: var(--radius-md);
		background: var(--bg-subtle);
		border: 1px solid var(--border-subtle);
	}

	.cycle-item-stats {
		display: inline-flex;
		gap: 0.4rem;
		font-size: 0.85rem;
		color: var(--text-secondary);
	}

	.dropzone {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 0.6rem;
		padding: 1.5rem 1rem;
		border-radius: var(--radius-md);
		border: 2px dashed var(--border-strong);
		background: var(--bg-subtle);
		transition:
			border-color 140ms ease,
			background-color 140ms ease;
	}

	.dropzone.drag-over {
		border-color: var(--brand);
		background: var(--brand-soft);
	}

	.dropzone-title {
		margin: 0;
		font-weight: 700;
		font-size: 0.98rem;
	}

	.file-btn {
		margin-top: 0.25rem;
	}

	.column-grid {
		display: grid;
		grid-template-columns: 1fr;
		gap: 0.75rem;
	}

	@media (min-width: 520px) {
		.column-grid {
			grid-template-columns: 1fr 1fr;
		}
	}

	.skipped-details {
		font-size: 0.86rem;
		color: var(--text-secondary);
	}

	.skipped-details summary {
		cursor: pointer;
		font-weight: 600;
		margin-bottom: 0.35rem;
	}

	.input-invalid {
		border-color: var(--danger-border);
	}

	.input-invalid:focus {
		border-color: var(--danger-text);
		box-shadow: 0 0 0 3px hsl(0 68% 46% / 0.22);
	}

	.field-error {
		margin: 0.15rem 0 0;
		font-size: 0.85rem;
		line-height: 1.45;
		color: var(--danger-text);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem 0.55rem;
	}

	.suggestion-btn {
		border: 1px solid var(--danger-border);
		background: var(--danger-bg);
		color: var(--danger-text);
		border-radius: var(--radius-pill);
		padding: 0.15rem 0.6rem;
		font-size: 0.8rem;
		font-weight: 600;
		cursor: pointer;
		transition: filter 120ms ease;
	}

	.suggestion-btn:hover {
		filter: brightness(0.95);
	}
</style>
