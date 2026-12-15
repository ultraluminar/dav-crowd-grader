<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import WallDistributionChart from '#lib/components/WallDistributionChart.svelte';
	import type { TagResetStatus } from '#lib/server/db/repository.js';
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
	import {
		DEFAULT_QR_PRESET_ID,
		formatTagDisplayNumber,
		getQrPreset,
		MAX_QR_BASE_URL_LENGTH,
		MAX_QR_PRINT_BATCH,
		QR_PRINT_PRESETS,
		type QrPresetId
	} from '#lib/shared/qr.js';
	import {
		buildTagRange,
		clampHoldClearanceMm,
		DEFAULT_HOLD_CLEARANCE_MM,
		DEFAULT_ROUTE_SIGN_CAPTION,
		deriveRouteSignSectionSubtitle,
		MAX_HOLD_CLEARANCE_MM,
		MAX_ROUTE_SIGN_BATCH,
		MAX_ROUTE_SIGN_CAPTION_LENGTH,
		MAX_ROUTE_SIGN_SECTION_LENGTH,
		MIN_HOLD_CLEARANCE_MM,
		parseTagSelectionInput,
		type RouteSignSelectionMode
	} from '#lib/shared/route-sign.js';
	import { clampSampleTagId, DEFAULT_POSTER_SAMPLE_TAG_ID } from '#lib/shared/wall-poster.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Admin login state
	let password = $state('');
	let loginBusy = $state(false);
	let loginError = $state<string | null>(null);

	// Admin tabs
	const ADMIN_TABS = ['cycles', 'members', 'qr'] as const;
	let activeTab = $state<(typeof ADMIN_TABS)[number]>('cycles');
	let loggingOut = $state(false);

	function handleTabKeydown(event: KeyboardEvent, index: number) {
		let nextIndex: number;
		if (event.key === 'ArrowRight') nextIndex = (index + 1) % ADMIN_TABS.length;
		else if (event.key === 'ArrowLeft')
			nextIndex = (index - 1 + ADMIN_TABS.length) % ADMIN_TABS.length;
		else if (event.key === 'Home') nextIndex = 0;
		else if (event.key === 'End') nextIndex = ADMIN_TABS.length - 1;
		else return;

		event.preventDefault();
		const nextTab = ADMIN_TABS[nextIndex];
		activeTab = nextTab;
		document.getElementById(`tab-${nextTab}`)?.focus();
	}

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

	// Archive stats expansion & cycle reactivation (Undo) state
	let expandedCycleId = $state<number | null>(null);
	let confirmReactivateId = $state<number | null>(null);
	let reactivateBusy = $state(false);
	let archiveFeedback = $state<{ type: 'success' | 'error'; text: string } | null>(null);

	// Emergency single-tag reset state
	let tagResetInput = $state('');
	let tagLookupBusy = $state(false);
	let inspectedTag = $state<TagResetStatus | null>(null);
	let tagResetConfirm = $state(false);
	let tagResetBusy = $state(false);
	let tagUndoBusyId = $state<number | null>(null);
	let tagResetFeedback = $state<{ type: 'success' | 'error'; text: string } | null>(null);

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

	// Print & signs tab sub-mode
	let printTool = $state<'signs' | 'poster' | 'stickers'>('signs');

	// A4 wall-poster quick-launch state
	let posterSampleTagId = $derived(clampSampleTagId(DEFAULT_POSTER_SAMPLE_TAG_ID, data.maxTagId));
	let posterSectionSubtitle = $derived(deriveRouteSignSectionSubtitle(data.sectionName));
	let posterBaseUrl = $derived(data.authenticated ? data.publicBaseUrl : '');
	let posterClearanceMm = $state(DEFAULT_HOLD_CLEARANCE_MM);
	let posterCaption = $state(DEFAULT_ROUTE_SIGN_CAPTION);

	const posterTagValid = $derived(
		Number.isFinite(posterSampleTagId) &&
			Math.floor(posterSampleTagId) >= 1 &&
			Math.floor(posterSampleTagId) <= data.maxTagId
	);

	// A6 route signs quick-launch state
	let signMode = $state<RouteSignSelectionMode>('range');
	let signFrom = $state(1);
	let signTo = $derived(Math.min(data.maxTagId, 20));
	let signTagsInput = $state('');
	let signSectionSubtitle = $derived(deriveRouteSignSectionSubtitle(data.sectionName));
	let signBaseUrl = $derived(data.authenticated ? data.publicBaseUrl : '');
	let signCaption = $state(DEFAULT_ROUTE_SIGN_CAPTION);
	let signClearanceMm = $state(DEFAULT_HOLD_CLEARANCE_MM);

	const signRange = $derived.by(() => {
		if (!Number.isFinite(signFrom) || !Number.isFinite(signTo)) return null;
		const from = Math.floor(signFrom);
		const to = Math.floor(signTo);
		if (from < 1 || from > data.maxTagId || to < from || to > data.maxTagId) {
			return null;
		}
		const requestedCount = to - from + 1;
		const effectiveTo = Math.min(to, from + MAX_ROUTE_SIGN_BATCH - 1);
		const tagIds = buildTagRange(from, to, data.maxTagId, MAX_ROUTE_SIGN_BATCH);
		return {
			from,
			to,
			effectiveTo,
			requestedCount,
			tagIds,
			exceedsBatch: requestedCount > MAX_ROUTE_SIGN_BATCH
		};
	});
	const signListValidation = $derived(
		parseTagSelectionInput(signTagsInput, data.maxTagId, MAX_ROUTE_SIGN_BATCH)
	);
	const signSelectedCount = $derived(
		signMode === 'list' ? signListValidation.tagIds.length : (signRange?.tagIds.length ?? 0)
	);

	// QR sticker quick-launch state
	let qrFrom = $state(1);
	let qrTo = $derived(Math.min(data.maxTagId, 50));
	let qrPresetId = $state<QrPresetId>(DEFAULT_QR_PRESET_ID);
	let qrBaseUrl = $derived(data.authenticated ? data.publicBaseUrl : '');
	let qrCaption = $state('');

	const selectedQrPreset = $derived(getQrPreset(qrPresetId));
	const qrRange = $derived.by(() => {
		if (!Number.isFinite(qrFrom) || !Number.isFinite(qrTo)) return null;
		const from = Math.floor(qrFrom);
		const to = Math.floor(qrTo);
		if (from < 1 || from > data.maxTagId || to < from || to > data.maxTagId) {
			return null;
		}
		const requestedCount = to - from + 1;
		const effectiveTo = Math.min(to, from + MAX_QR_PRINT_BATCH - 1);
		const stickerCount = effectiveTo - from + 1;
		return {
			from,
			to,
			effectiveTo,
			requestedCount,
			stickerCount,
			exceedsBatch: requestedCount > MAX_QR_PRINT_BATCH
		};
	});
	const qrStickerCount = $derived(qrRange?.stickerCount ?? 0);
	const qrPageCount = $derived(
		qrStickerCount > 0
			? Math.ceil(qrStickerCount / (selectedQrPreset.cols * selectedQrPreset.rows))
			: 0
	);
	const cutPresets = QR_PRINT_PRESETS.filter((p) => p.category === 'cut');
	const labelPresets = QR_PRINT_PRESETS.filter((p) => p.category === 'label');

	function parseTagNumberInput(raw: string): number | null {
		const cleaned = raw
			.trim()
			.replace(/^#/, '')
			.replace(/^0+(?=\d)/, '');
		if (!/^[1-9]\d{0,4}$/.test(cleaned)) return null;
		const parsed = Number.parseInt(cleaned, 10);
		if (parsed < 1 || parsed > data.maxTagId) return null;
		return parsed;
	}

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
			inspectedTag = null;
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

	async function handleReactivateCycle(cycleId: number) {
		if (reactivateBusy) return;
		reactivateBusy = true;
		archiveFeedback = null;
		try {
			const res = await fetch(`/api/admin/cycles/${cycleId}/reactivate`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ confirm: true })
			});
			const payload = (await res.json().catch(() => ({}))) as {
				error?: string;
				reactivatedCycle?: { label: string };
				previousCycleAction?: 'deleted_empty' | 'archived';
				previousCycleLabel?: string;
			};
			if (!res.ok) {
				if (res.status === 401) {
					await invalidateAll();
				}
				archiveFeedback = {
					type: 'error',
					text: payload.error ?? 'Zyklus konnte nicht reaktiviert werden.'
				};
				return;
			}

			confirmReactivateId = null;
			inspectedTag = null;
			const prevNote =
				payload.previousCycleAction === 'deleted_empty'
					? `Der leere Zyklus „${payload.previousCycleLabel ?? ''}“ wurde entfernt und sein Name wieder freigegeben.`
					: `Der bisherige Zyklus „${payload.previousCycleLabel ?? ''}“ wurde ins Archiv verschoben.`;

			archiveFeedback = {
				type: 'success',
				text: `Zyklus „${payload.reactivatedCycle?.label ?? ''}“ ist wieder aktiv. ${prevNote}`
			};
			await invalidateAll();
		} catch {
			archiveFeedback = { type: 'error', text: 'Verbindung fehlgeschlagen.' };
		} finally {
			reactivateBusy = false;
		}
	}

	async function handleInspectTag(event: SubmitEvent) {
		event.preventDefault();
		tagResetFeedback = null;
		tagResetConfirm = false;
		inspectedTag = null;

		const tagId = parseTagNumberInput(tagResetInput);
		if (tagId === null) {
			tagResetFeedback = {
				type: 'error',
				text: `Bitte gib eine gültige Schild-Nummer zwischen 1 und ${data.maxTagId} ein.`
			};
			return;
		}

		tagLookupBusy = true;
		try {
			const res = await fetch(`/api/admin/tags/${tagId}/reset`);
			const payload = (await res.json().catch(() => ({}))) as {
				error?: string;
				status?: TagResetStatus;
			};
			if (!res.ok) {
				if (res.status === 401) {
					await invalidateAll();
				}
				tagResetFeedback = {
					type: 'error',
					text: payload.error ?? 'Schild-Status konnte nicht geladen werden.'
				};
				return;
			}
			inspectedTag = payload.status ?? null;
		} catch {
			tagResetFeedback = { type: 'error', text: 'Verbindung fehlgeschlagen.' };
		} finally {
			tagLookupBusy = false;
		}
	}

	async function handleResetTag() {
		if (!inspectedTag || inspectedTag.activeVoteCount === 0 || !tagResetConfirm || tagResetBusy) {
			return;
		}
		const targetTagId = inspectedTag.tagId;
		tagResetBusy = true;
		tagResetFeedback = null;
		try {
			const res = await fetch(`/api/admin/tags/${targetTagId}/reset`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ confirm: true })
			});
			const payload = (await res.json().catch(() => ({}))) as {
				error?: string;
				result?: { tagId: number; currentEpoch: number; archivedVoteCount: number };
			};
			if (!res.ok) {
				if (res.status === 401) {
					await invalidateAll();
				}
				tagResetFeedback = {
					type: 'error',
					text: payload.error ?? 'Einzel-Reset fehlgeschlagen.'
				};
				return;
			}

			inspectedTag = null;
			tagResetConfirm = false;
			tagResetInput = '';
			const archived = payload.result?.archivedVoteCount ?? 0;
			tagResetFeedback = {
				type: 'success',
				text: `Schild ${formatTagDisplayNumber(targetTagId)} wurde auf 0 Bewertungen zurückgesetzt (${archived} bisherige ${archived === 1 ? 'Bewertung' : 'Bewertungen'} archiviert).`
			};
			await invalidateAll();
		} catch {
			tagResetFeedback = { type: 'error', text: 'Verbindung fehlgeschlagen.' };
		} finally {
			tagResetBusy = false;
		}
	}

	async function handleUndoTagReset(tagId: number) {
		if (tagUndoBusyId !== null) return;
		tagUndoBusyId = tagId;
		tagResetFeedback = null;
		try {
			const res = await fetch(`/api/admin/tags/${tagId}/reset`, {
				method: 'DELETE',
				headers: { 'Content-Type': 'application/json' }
			});
			const payload = (await res.json().catch(() => ({}))) as {
				error?: string;
				result?: { restoredVoteCount: number };
			};
			if (!res.ok) {
				if (res.status === 401) {
					await invalidateAll();
				}
				tagResetFeedback = {
					type: 'error',
					text: payload.error ?? 'Einzel-Reset konnte nicht rückgängig gemacht werden.'
				};
				return;
			}
			if (inspectedTag?.tagId === tagId) {
				inspectedTag = null;
				tagResetConfirm = false;
			}
			const restored = payload.result?.restoredVoteCount ?? 0;
			tagResetFeedback = {
				type: 'success',
				text: `Einzel-Reset für Schild ${formatTagDisplayNumber(tagId)} rückgängig gemacht (${restored} ${restored === 1 ? 'Bewertung' : 'Bewertungen'} wiederhergestellt).`
			};
			await invalidateAll();
		} catch {
			tagResetFeedback = { type: 'error', text: 'Verbindung fehlgeschlagen.' };
		} finally {
			tagUndoBusyId = null;
		}
	}

	async function handleOpenRouteSigns(event: SubmitEvent) {
		event.preventDefault();
		if (signSelectedCount === 0) return;

		const entries: Array<[string, string]> = [['mode', signMode]];
		if (signMode === 'range' && signRange) {
			entries.push(['from', String(signRange.from)], ['to', String(signRange.effectiveTo)]);
		} else if (signMode === 'list') {
			entries.push(['tags', signListValidation.tagIds.join(',')]);
		}
		if (signBaseUrl.trim()) {
			entries.push(['baseUrl', signBaseUrl.trim()]);
		}
		entries.push(['section', signSectionSubtitle.trim()]);
		entries.push(['caption', signCaption.trim()]);
		entries.push(['clearance', String(clampHoldClearanceMm(signClearanceMm))]);

		const query = entries
			.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
			.join('&');
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		await goto(`${resolve('/admin/route-signs')}?${query}`);
	}

	async function handleOpenWallPoster(event: SubmitEvent) {
		event.preventDefault();
		if (!posterTagValid || !posterBaseUrl.trim()) return;

		const entries: Array<[string, string]> = [
			['tag', String(clampSampleTagId(posterSampleTagId, data.maxTagId))],
			['baseUrl', posterBaseUrl.trim()],
			['section', posterSectionSubtitle.trim()],
			['caption', posterCaption.trim()],
			['clearance', String(clampHoldClearanceMm(posterClearanceMm))]
		];

		const query = entries
			.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
			.join('&');
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		await goto(`${resolve('/admin/wall-poster')}?${query}`);
	}

	async function handleOpenQrPrint(event: SubmitEvent) {
		event.preventDefault();
		if (!qrRange) return;
		const entries: Array<[string, string]> = [
			['from', String(qrRange.from)],
			['to', String(qrRange.effectiveTo)],
			['preset', qrPresetId]
		];
		if (qrBaseUrl.trim()) {
			entries.push(['baseUrl', qrBaseUrl.trim()]);
		}
		if (qrCaption.trim()) {
			entries.push(['caption', qrCaption.trim()]);
		}
		const query = entries
			.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
			.join('&');
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		await goto(`${resolve('/admin/qr-print')}?${query}`);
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
			Für Umschraub-Resets, Routenschilder-, Aushang- &amp; QR-Sticker-Druck sowie die
			Aktualisierung der gehashten Mitgliederliste.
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
			aria-controls="panel-cycles"
			tabindex={activeTab === 'cycles' ? 0 : -1}
			class="tab-btn"
			class:active={activeTab === 'cycles'}
			onclick={() => {
				activeTab = 'cycles';
			}}
			onkeydown={(e) => handleTabKeydown(e, 0)}
		>
			Zyklen & Reset
		</button>
		<button
			id="tab-members"
			type="button"
			role="tab"
			aria-selected={activeTab === 'members'}
			aria-controls="panel-members"
			tabindex={activeTab === 'members' ? 0 : -1}
			class="tab-btn"
			class:active={activeTab === 'members'}
			onclick={() => {
				activeTab = 'members';
			}}
			onkeydown={(e) => handleTabKeydown(e, 1)}
		>
			Mitglieder ({data.memberSync.count})
		</button>
		<button
			id="tab-qr"
			type="button"
			role="tab"
			aria-selected={activeTab === 'qr'}
			aria-controls="panel-qr"
			tabindex={activeTab === 'qr' ? 0 : -1}
			class="tab-btn"
			class:active={activeTab === 'qr'}
			onclick={() => {
				activeTab = 'qr';
			}}
			onkeydown={(e) => handleTabKeydown(e, 2)}
		>
			Druck &amp; Schilder
		</button>
	</div>

	{#if activeTab === 'cycles'}
		<div id="panel-cycles" class="stack" role="tabpanel" aria-labelledby="tab-cycles">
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

					{#if activeCycleStats.voteCount > 0}
						<div class="dist-divider">
							<WallDistributionChart
								distribution={activeCycleStats.distribution}
								idPrefix="active-cycle"
							/>
						</div>
					{/if}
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

			<section class="card stack">
				<div>
					<h2 class="card-title">Notfall-Einzel-Reset</h2>
					<p class="card-subtitle">
						Falls außerhalb einer großen Umschraubaktion eine einzelne Route getauscht wurde: setzt
						nur dieses eine Schild auf 0 Bewertungen zurück.
					</p>
				</div>

				<form class="tag-lookup-row" onsubmit={handleInspectTag} novalidate>
					<div class="tag-input-wrap">
						<span class="tag-prefix mono" aria-hidden="true">#</span>
						<input
							id="single-reset-tag-input"
							type="text"
							inputmode="numeric"
							class="input mono tag-input"
							placeholder="z. B. 42"
							aria-label="Schild-Nummer für Einzel-Reset"
							bind:value={tagResetInput}
							disabled={tagLookupBusy || tagResetBusy}
						/>
					</div>
					<button
						id="single-reset-check-btn"
						type="submit"
						class="btn btn-secondary"
						disabled={tagLookupBusy || tagResetBusy}
					>
						{tagLookupBusy ? 'Prüfe …' : 'Schild prüfen'}
					</button>
				</form>

				{#if inspectedTag}
					<div class="inspect-box stack">
						<div class="row-between">
							<div>
								<strong class="mono">Schild {formatTagDisplayNumber(inspectedTag.tagId)}</strong>
								<p class="field-hint">
									Aktuell <strong class="mono">{inspectedTag.activeVoteCount}</strong>
									{inspectedTag.activeVoteCount === 1 ? 'Bewertung' : 'Bewertungen'} (Reset-Stand: Epoche
									{inspectedTag.currentEpoch})
								</p>
							</div>
						</div>

						{#if inspectedTag.activeVoteCount === 0}
							<p class="field-hint">
								Dieses Schild hat aktuell bereits 0 Bewertungen – ein Einzel-Reset ist nicht
								erforderlich.
							</p>
						{:else}
							<label class="checkbox-row" for="single-reset-confirm">
								<input
									id="single-reset-confirm"
									type="checkbox"
									bind:checked={tagResetConfirm}
									disabled={tagResetBusy}
								/>
								<span>
									Ja, Schild {formatTagDisplayNumber(inspectedTag.tagId)} im aktuellen Zyklus auf 0 Bewertungen
									zurücksetzen.
								</span>
							</label>

							<button
								id="single-reset-execute-btn"
								type="button"
								class="btn btn-danger"
								disabled={!tagResetConfirm || tagResetBusy}
								onclick={handleResetTag}
							>
								{tagResetBusy
									? 'Setze zurück …'
									: `Schild ${formatTagDisplayNumber(inspectedTag.tagId)} zurücksetzen`}
							</button>
						{/if}
					</div>
				{/if}

				{#if tagResetFeedback}
					<div
						class="banner"
						class:banner-success={tagResetFeedback.type === 'success'}
						class:banner-danger={tagResetFeedback.type === 'error'}
						role="status"
					>
						{tagResetFeedback.text}
					</div>
				{/if}

				{#if data.resetTags.length > 0}
					<div class="reset-history">
						<p class="sub-section-label">Einzeln zurückgesetzte Schilder in diesem Zyklus</p>
						<div class="cycle-list">
							{#each data.resetTags as item (item.tagId)}
								<div class="cycle-item">
									<div>
										<strong class="mono">{formatTagDisplayNumber(item.tagId)}</strong>
										<span class="field-hint">
											· Epoche {item.currentEpoch} · {item.activeVoteCount} neue
											{item.activeVoteCount === 1 ? 'Bewertung' : 'Bewertungen'}
										</span>
									</div>
									{#if item.canUndo}
										<button
											id={`undo-tag-reset-${item.tagId}`}
											type="button"
											class="btn btn-ghost compact-btn"
											disabled={tagUndoBusyId === item.tagId}
											onclick={() => {
												void handleUndoTagReset(item.tagId);
											}}
										>
											{tagUndoBusyId === item.tagId ? 'Stelle her …' : 'Rückgängig'}
										</button>
									{/if}
								</div>
							{/each}
						</div>
					</div>
				{/if}
			</section>

			{#if archiveFeedback}
				<div
					class="banner"
					class:banner-success={archiveFeedback.type === 'success'}
					class:banner-danger={archiveFeedback.type === 'error'}
					role="status"
				>
					{archiveFeedback.text}
				</div>
			{/if}

			{#if archivedCycles.length > 0}
				<section class="card stack">
					<div>
						<h2 class="card-title">Archivierte Zyklen</h2>
						<p class="card-subtitle">
							Anonyme Saison-Statistiken einsehen oder einen Zyklus bei versehentlichem Reset wieder
							reaktivieren.
						</p>
					</div>

					<div class="cycle-list">
						{#each archivedCycles as cycle (cycle.id)}
							{@const isExpanded = expandedCycleId === cycle.id}
							{@const isConfirming = confirmReactivateId === cycle.id}
							<div class="archive-card">
								<div class="archive-row">
									<div>
										<strong>{cycle.label}</strong>
										<p class="field-hint">
											{formatGermanDate(cycle.startedAt)} – {formatGermanDate(cycle.archivedAt)} ·
											<span class="mono">{cycle.voteCount} Votes</span> ·
											<span class="mono">{cycle.ratedTagCount} Schilder</span>
										</p>
									</div>
									<div class="archive-actions">
										{#if cycle.voteCount > 0}
											<button
												id={`toggle-stats-${cycle.id}`}
												type="button"
												class="btn btn-ghost compact-btn"
												aria-expanded={isExpanded}
												onclick={() => {
													expandedCycleId = isExpanded ? null : cycle.id;
												}}
											>
												{isExpanded ? 'Ausblenden' : 'Statistik'}
											</button>
										{/if}
										<button
											id={`reactivate-cycle-${cycle.id}`}
											type="button"
											class="btn btn-secondary compact-btn"
											onclick={() => {
												confirmReactivateId = isConfirming ? null : cycle.id;
												archiveFeedback = null;
											}}
										>
											Wieder aktivieren
										</button>
									</div>
								</div>

								{#if isConfirming}
									<div class="reactivate-confirm">
										<p class="confirm-text">
											<strong>„{cycle.label}“ wieder aktivieren?</strong>
											{#if (activeCycleStats?.storedVoteCount ?? 0) === 0}
												Der aktuell aktive, noch leere Zyklus „{data.activeCycle.label}“ (0
												Bewertungen) wird dabei entfernt und sein Name wieder freigegeben.
											{:else if (activeCycleStats?.voteCount ?? 0) === 0}
												Der aktuell aktive Zyklus „{data.activeCycle.label}“ enthält noch
												{activeCycleStats?.storedVoteCount}
												{activeCycleStats?.storedVoteCount === 1
													? 'archivierte Einzel-Reset-Bewertung'
													: 'archivierte Einzel-Reset-Bewertungen'} und wird daher sicher ins Archiv verschoben.
											{:else}
												Der aktuell aktive Zyklus „{data.activeCycle.label}“ ({activeCycleStats?.voteCount}
												{activeCycleStats?.voteCount === 1 ? 'Bewertung' : 'Bewertungen'}) wird
												dabei sicher ins Archiv verschoben.
											{/if}
										</p>
										<div class="confirm-buttons">
											<button
												id={`confirm-reactivate-${cycle.id}`}
												type="button"
												class="btn btn-primary compact-btn"
												disabled={reactivateBusy}
												onclick={() => {
													void handleReactivateCycle(cycle.id);
												}}
											>
												{reactivateBusy ? 'Aktiviere …' : 'Ja, wieder aktivieren'}
											</button>
											<button
												type="button"
												class="btn btn-ghost compact-btn"
												disabled={reactivateBusy}
												onclick={() => {
													confirmReactivateId = null;
												}}
											>
												Abbrechen
											</button>
										</div>
									</div>
								{/if}

								{#if isExpanded}
									<div class="archive-dist">
										<WallDistributionChart
											distribution={cycle.distribution}
											idPrefix={`archive-${cycle.id}`}
										/>
									</div>
								{/if}
							</div>
						{/each}
					</div>
				</section>
			{/if}
		</div>
	{:else if activeTab === 'members'}
		<div id="panel-members" class="stack" role="tabpanel" aria-labelledby="tab-members">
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
					<label class="btn btn-secondary file-btn" for="csv-file-input">
						CSV-Datei auswählen
					</label>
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
							Unterschiedliche Zeilen ergeben denselben normalisierten Hash (z. B. gleiche Endnummer &
							Nachname in verschiedenen Ortsgruppen). Prüfe ggf. <code>MEMBER_ID_DIGITS</code> oder die
							gewählten Spalten.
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
		</div>
	{:else}
		<div id="panel-qr" class="stack" role="tabpanel" aria-labelledby="tab-qr">
			<div class="sub-switch sub-switch-3" role="group" aria-label="Druckart wählen">
				<button
					id="print-tool-signs"
					type="button"
					class="sub-switch-btn"
					class:active={printTool === 'signs'}
					aria-pressed={printTool === 'signs'}
					onclick={() => {
						printTool = 'signs';
					}}
				>
					Routenschilder (A6)
				</button>
				<button
					id="print-tool-poster"
					type="button"
					class="sub-switch-btn"
					class:active={printTool === 'poster'}
					aria-pressed={printTool === 'poster'}
					onclick={() => {
						printTool = 'poster';
					}}
				>
					Aushang (A4)
				</button>
				<button
					id="print-tool-stickers"
					type="button"
					class="sub-switch-btn"
					class:active={printTool === 'stickers'}
					aria-pressed={printTool === 'stickers'}
					onclick={() => {
						printTool = 'stickers';
					}}
				>
					QR-Sticker (A4)
				</button>
			</div>

			{#if printTool === 'signs'}
				<section class="card stack">
					<div class="row-between">
						<div>
							<h2 class="card-title">Routenschild-Generator (DIN A6)</h2>
							<p class="card-subtitle">
								Erzeugt druckfertige DIN-A6-Routenschilder (1 Schild pro PDF-Seite) mit freiem
								Griffbereich oben, DAV-Logo, weißen Edding-Feldern (Einstieg, Schrauber,
								Schwierigkeit) und QR-Code.
							</p>
						</div>
						{#if signSelectedCount > 0}
							<span class="chip chip-brand mono">
								{signSelectedCount}
								{signSelectedCount === 1 ? 'Schild' : 'Schilder'} · {signSelectedCount}
								{signSelectedCount === 1 ? 'A6-Seite' : 'A6-Seiten'}
							</span>
						{/if}
					</div>

					<div class="sub-switch" role="group" aria-label="Auswahlart der Schild-Nummern">
						<button
							id="admin-sign-mode-range"
							type="button"
							class="sub-switch-btn"
							class:active={signMode === 'range'}
							aria-pressed={signMode === 'range'}
							onclick={() => {
								signMode = 'range';
							}}
						>
							Bereich (Von–Bis)
						</button>
						<button
							id="admin-sign-mode-list"
							type="button"
							class="sub-switch-btn"
							class:active={signMode === 'list'}
							aria-pressed={signMode === 'list'}
							onclick={() => {
								signMode = 'list';
							}}
						>
							Einzelnummern
						</button>
					</div>

					<form class="stack" onsubmit={handleOpenRouteSigns}>
						{#if signMode === 'range'}
							<div class="column-grid">
								<div class="field">
									<label for="admin-sign-from">Von Schild #</label>
									<input
										id="admin-sign-from"
										type="number"
										min="1"
										max={data.maxTagId}
										class="input mono"
										bind:value={signFrom}
										required
									/>
								</div>

								<div class="field">
									<label for="admin-sign-to">Bis Schild #</label>
									<input
										id="admin-sign-to"
										type="number"
										min={Number.isFinite(signFrom) && signFrom >= 1
											? Math.min(Math.floor(signFrom), data.maxTagId)
											: 1}
										max={data.maxTagId}
										class="input mono"
										bind:value={signTo}
										required
									/>
								</div>
							</div>

							{#if !signRange}
								<p class="field-error" role="alert">
									Bitte einen gültigen Bereich zwischen <span class="mono">#1</span> und
									<span class="mono">#{data.maxTagId}</span> angeben (Von ≤ Bis).
								</p>
							{:else if signRange.exceedsBatch}
								<div class="banner banner-amber" role="status">
									Pro Drucklauf werden maximal <strong>{MAX_ROUTE_SIGN_BATCH} Schilder</strong>
									erzeugt. Es werden zunächst die Schilder
									<strong class="mono">
										{formatTagDisplayNumber(signRange.from)}–{formatTagDisplayNumber(
											signRange.effectiveTo
										)}
									</strong>
									geöffnet.
								</div>
							{/if}
						{:else}
							<div class="field">
								<label for="admin-sign-tags">
									Schild-Nummern (Komma, Leerzeichen oder Bereiche)
								</label>
								<input
									id="admin-sign-tags"
									type="text"
									class="input mono"
									placeholder="z. B. 4, 17, 42 oder 3, 10-14, 28"
									bind:value={signTagsInput}
									required
								/>
								<p class="field-hint">
									Ideal zum gezielten Nachdruck einzelner beschädigter Schilder (<span class="mono">
										1–{data.maxTagId}
									</span>).
								</p>
								{#if signListValidation.invalidTokens.length > 0 || signListValidation.outOfRangeTokens.length > 0}
									<p class="field-error" role="alert">
										{#if signListValidation.invalidTokens.length > 0}
											Ungültige Einträge:
											<code class="mono">
												{signListValidation.invalidTokens.slice(0, 6).join(', ')}
											</code>.
										{/if}
										{#if signListValidation.outOfRangeTokens.length > 0}
											Außerhalb von 1–{data.maxTagId}:
											<code class="mono">
												{signListValidation.outOfRangeTokens.slice(0, 6).join(', ')}
											</code>.
										{/if}
									</p>
								{/if}
								{#if signListValidation.truncatedCount > 0}
									<div class="banner banner-amber" role="status">
										Pro Drucklauf werden maximal <strong>{MAX_ROUTE_SIGN_BATCH} Schilder</strong>
										erzeugt ({signListValidation.truncatedCount} weitere Nummern wurden abgeschnitten).
									</div>
								{/if}
							</div>
						{/if}

						<div class="column-grid">
							<div class="field">
								<label for="admin-sign-section">Sektionsname unter DAV-Logo</label>
								<input
									id="admin-sign-section"
									type="text"
									maxlength={MAX_ROUTE_SIGN_SECTION_LENGTH}
									class="input"
									placeholder="z. B. Sektion Musterstadt"
									bind:value={signSectionSubtitle}
								/>
							</div>

							<div class="field">
								<label for="admin-sign-clearance">Griff-Freiraum oben (mm)</label>
								<input
									id="admin-sign-clearance"
									type="number"
									min={MIN_HOLD_CLEARANCE_MM}
									max={MAX_HOLD_CLEARANCE_MM}
									step="1"
									class="input mono"
									bind:value={signClearanceMm}
								/>
							</div>
						</div>

						<div class="field">
							<label for="admin-sign-baseurl">Basis-URL im QR-Code</label>
							<input
								id="admin-sign-baseurl"
								type="url"
								maxlength={MAX_QR_BASE_URL_LENGTH}
								class="input mono"
								bind:value={signBaseUrl}
								required
							/>
						</div>

						<div class="field">
							<label for="admin-sign-caption">Hinweis unter QR-Code (optional)</label>
							<input
								id="admin-sign-caption"
								type="text"
								maxlength={MAX_ROUTE_SIGN_CAPTION_LENGTH}
								class="input"
								placeholder="z. B. Grad bewerten & ansehen"
								bind:value={signCaption}
							/>
						</div>

						<button
							id="open-route-signs-btn"
							type="submit"
							class="btn btn-primary btn-block"
							disabled={signSelectedCount === 0}
						>
							{signSelectedCount > 0
								? `A6-Vorschau & PDF öffnen (${signSelectedCount} ${signSelectedCount === 1 ? 'Schild' : 'Schilder'})`
								: 'A6-Vorschau & PDF öffnen'}
						</button>
					</form>
				</section>
			{:else if printTool === 'poster'}
				<section class="card stack">
					<div class="row-between">
						<div>
							<h2 class="card-title">Aushang-Generator (DIN A4)</h2>
							<p class="card-subtitle">
								Erzeugt eine druckfertige DIN-A4-Anleitung für die Kletterwand mit illustriertem
								Routenschild, 3-Schritte-Erklärung, Median-Grafik, Datenschutz-Hinweis und beiden
								scanbaren QR-Codes.
							</p>
						</div>
						<span class="chip chip-brand mono">DIN A4 · 1 Seite</span>
					</div>

					<form class="stack" onsubmit={handleOpenWallPoster}>
						<div class="column-grid">
							<div class="field">
								<label for="admin-poster-section">Sektionsname unter DAV-Logo</label>
								<input
									id="admin-poster-section"
									type="text"
									maxlength={MAX_ROUTE_SIGN_SECTION_LENGTH}
									class="input"
									placeholder="z. B. Sektion Musterstadt"
									bind:value={posterSectionSubtitle}
								/>
							</div>

							<div class="field">
								<label for="admin-poster-tag">Beispiel-Schild #</label>
								<input
									id="admin-poster-tag"
									type="number"
									min="1"
									max={data.maxTagId}
									step="1"
									class="input mono"
									bind:value={posterSampleTagId}
									required
								/>
							</div>
						</div>

						{#if !posterTagValid}
							<p class="field-error" role="alert">
								Bitte eine gültige Schild-Nummer zwischen <span class="mono">#1</span> und
								<span class="mono">#{data.maxTagId}</span> angeben.
							</p>
						{/if}

						<div class="field">
							<label for="admin-poster-baseurl">Basis-URL in beiden QR-Codes</label>
							<input
								id="admin-poster-baseurl"
								type="url"
								maxlength={MAX_QR_BASE_URL_LENGTH}
								class="input mono"
								bind:value={posterBaseUrl}
								required
							/>
							<p class="field-hint">
								Startseiten-QR zeigt auf die Basis-URL, der Schild-QR auf die gewählte
								Beispiel-Route (<span class="mono">
									/r/{clampSampleTagId(posterSampleTagId, data.maxTagId)}
								</span>).
							</p>
						</div>

						<div class="column-grid">
							<div class="field">
								<label for="admin-poster-clearance">Griff-Freiraum im Beispiel (mm)</label>
								<input
									id="admin-poster-clearance"
									type="number"
									min={MIN_HOLD_CLEARANCE_MM}
									max={MAX_HOLD_CLEARANCE_MM}
									step="1"
									class="input mono"
									bind:value={posterClearanceMm}
								/>
							</div>

							<div class="field">
								<label for="admin-poster-caption">Hinweis unter Schild-QR (optional)</label>
								<input
									id="admin-poster-caption"
									type="text"
									maxlength={MAX_ROUTE_SIGN_CAPTION_LENGTH}
									class="input"
									placeholder="z. B. Grad bewerten & ansehen"
									bind:value={posterCaption}
								/>
							</div>
						</div>

						<button
							id="open-wall-poster-btn"
							type="submit"
							class="btn btn-primary btn-block"
							disabled={!posterTagValid || !posterBaseUrl.trim()}
						>
							A4-Aushang &amp; PDF öffnen
						</button>
					</form>
				</section>
			{:else}
				<section class="card stack">
					<div class="row-between">
						<div>
							<h2 class="card-title">QR-Sticker-Generator (A4)</h2>
							<p class="card-subtitle">
								Erzeugt druckfertige A4-Bögen (PDF/Druck) mit QR-Code (Fehlerkorrektur H) und
								Schild-Nummer <span class="mono">#01…#{data.maxTagId}</span>.
							</p>
						</div>
						{#if qrStickerCount > 0}
							<span class="chip chip-brand mono">
								{qrStickerCount} Sticker · {qrPageCount}
								{qrPageCount === 1 ? 'Seite' : 'Seiten'}
							</span>
						{/if}
					</div>

					<form class="stack" onsubmit={handleOpenQrPrint}>
						<div class="column-grid">
							<div class="field">
								<label for="admin-qr-from">Von Schild #</label>
								<input
									id="admin-qr-from"
									type="number"
									min="1"
									max={data.maxTagId}
									class="input mono"
									bind:value={qrFrom}
									required
								/>
							</div>

							<div class="field">
								<label for="admin-qr-to">Bis Schild #</label>
								<input
									id="admin-qr-to"
									type="number"
									min={Number.isFinite(qrFrom) && qrFrom >= 1
										? Math.min(Math.floor(qrFrom), data.maxTagId)
										: 1}
									max={data.maxTagId}
									class="input mono"
									bind:value={qrTo}
									required
								/>
							</div>
						</div>

						{#if !qrRange}
							<p class="field-error" role="alert">
								Bitte einen gültigen Bereich zwischen <span class="mono">#1</span> und
								<span class="mono">#{data.maxTagId}</span> angeben (Von ≤ Bis).
							</p>
						{:else if qrRange.exceedsBatch}
							<div class="banner banner-amber" role="status">
								Pro Drucklauf werden maximal <strong>{MAX_QR_PRINT_BATCH} Sticker</strong> erzeugt.
								Es werden zunächst die Schilder
								<strong class="mono">
									{formatTagDisplayNumber(qrRange.from)}–{formatTagDisplayNumber(
										qrRange.effectiveTo
									)}
								</strong>
								geöffnet.
							</div>
						{/if}

						<div class="field">
							<label for="admin-qr-preset">Druckformat (A4)</label>
							<select id="admin-qr-preset" class="select" bind:value={qrPresetId}>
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
							<p class="field-hint">{selectedQrPreset.description}</p>
						</div>

						<div class="field">
							<label for="admin-qr-baseurl">Basis-URL</label>
							<input
								id="admin-qr-baseurl"
								type="url"
								maxlength={MAX_QR_BASE_URL_LENGTH}
								class="input mono"
								bind:value={qrBaseUrl}
								required
							/>
							<p class="field-hint">
								Möglichst kurze Domain verwenden – weniger QR-Pixel scannen bei Hallenlicht
								schneller.
							</p>
						</div>

						<div class="field">
							<label for="admin-qr-caption">Zusatzzeile auf Sticker (optional)</label>
							<input
								id="admin-qr-caption"
								type="text"
								maxlength="32"
								class="input"
								placeholder="z. B. Route bewerten (leer = maximale Lesbarkeit)"
								bind:value={qrCaption}
							/>
						</div>

						<button
							id="open-qr-print-btn"
							type="submit"
							class="btn btn-primary btn-block"
							disabled={!qrRange}
						>
							{qrStickerCount > 0
								? `Druckvorschau öffnen (${qrStickerCount} Sticker)`
								: 'Druckvorschau öffnen'}
						</button>
					</form>
				</section>
			{/if}
		</div>
	{/if}

	<p id="admin-app-version" class="admin-version">
		DAV Crowd Grader <span class="mono">{data.appVersion}</span>
	</p>
{/if}

<style>
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.95rem;
	}

	.admin-version {
		margin: 0.25rem 0 0;
		text-align: center;
		font-size: 0.8rem;
		color: var(--text-muted);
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
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.35rem;
		padding: 0.3rem;
		background: var(--bg-subtle);
		border: 1px solid var(--border-subtle);
		border-radius: var(--radius-md);
	}

	.tab-btn {
		min-height: 44px;
		padding: 0.35rem 0.4rem;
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

	.tab-btn.active {
		background: var(--bg-surface);
		color: var(--text-primary);
		box-shadow: var(--shadow-press);
	}

	.sub-switch {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.35rem;
		padding: 0.3rem;
		background: var(--bg-subtle);
		border: 1px solid var(--border-subtle);
		border-radius: var(--radius-md);
	}

	.sub-switch-3 {
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}

	.sub-switch-btn {
		min-height: 44px;
		padding: 0.4rem 0.45rem;
		border: none;
		border-radius: calc(var(--radius-md) - 4px);
		background: transparent;
		color: var(--text-secondary);
		font-weight: 600;
		font-size: 0.85rem;
		cursor: pointer;
		transition:
			background-color 140ms ease,
			color 140ms ease;
	}

	.sub-switch-btn.active {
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

	.dist-divider {
		padding-top: 0.85rem;
		border-top: 1px solid var(--border-subtle);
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

	.tag-lookup-row {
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
		font-size: 1.05rem;
		font-weight: 700;
		color: var(--text-muted);
		pointer-events: none;
	}

	.tag-input {
		padding-left: 1.9rem;
		font-weight: 700;
	}

	.inspect-box {
		padding: 0.9rem 1rem;
		border-radius: var(--radius-md);
		background: var(--bg-subtle);
		border: 1px solid var(--border-subtle);
	}

	.reset-history {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding-top: 0.5rem;
		border-top: 1px solid var(--border-subtle);
	}

	.sub-section-label {
		margin: 0;
		font-size: 0.82rem;
		font-weight: 700;
		color: var(--text-secondary);
	}

	.cycle-list {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}

	.cycle-item {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		flex-wrap: wrap;
		padding: 0.7rem 0.9rem;
		border-radius: var(--radius-md);
		background: var(--bg-subtle);
		border: 1px solid var(--border-subtle);
	}

	.archive-card {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		padding: 0.85rem 0.95rem;
		border-radius: var(--radius-md);
		background: var(--bg-subtle);
		border: 1px solid var(--border-subtle);
	}

	.archive-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		flex-wrap: wrap;
	}

	.archive-actions {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		flex-wrap: wrap;
	}

	.compact-btn {
		min-height: 44px;
		padding: 0.45rem 0.85rem;
		font-size: 0.84rem;
	}

	.reactivate-confirm {
		padding: 0.8rem 0.9rem;
		border-radius: var(--radius-sm);
		background: var(--bg-surface);
		border: 1px solid var(--border-strong);
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}

	.confirm-text {
		margin: 0;
		font-size: 0.88rem;
		line-height: 1.45;
		color: var(--text-secondary);
	}

	.confirm-buttons {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex-wrap: wrap;
	}

	.archive-dist {
		padding-top: 0.7rem;
		border-top: 1px solid var(--border-subtle);
		--wall-track-bg: var(--bg-surface);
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
