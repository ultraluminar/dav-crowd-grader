<script lang="ts">
	import {
		buildPreHashFromRaw,
		isWebCryptoAvailable,
		type MemberNormalizationConfig
	} from '#lib/shared/member-hash.js';

	interface Props {
		normalization: MemberNormalizationConfig;
		onSuccess: () => void | Promise<void>;
		compact?: boolean;
	}

	let { normalization, onSuccess, compact = false }: Props = $props();

	let memberNumber = $state('');
	let lastName = $state('');
	let submitting = $state(false);
	let errorMessage = $state<string | null>(null);

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		errorMessage = null;

		if (!isWebCryptoAvailable()) {
			errorMessage =
				'Dein Browser unterstützt kein lokales Hashing auf dieser Verbindung. Bitte öffne die Seite über HTTPS.';
			return;
		}

		const hashed = await buildPreHashFromRaw(memberNumber, lastName, normalization);
		if (!hashed.ok) {
			if (hashed.error === 'invalid_number') {
				errorMessage = 'Bitte gib die letzten Ziffern deiner DAV-Mitgliedsnummer ein.';
			} else if (hashed.error === 'invalid_lastname') {
				errorMessage = 'Bitte gib deinen Nachnamen ein.';
			} else {
				errorMessage = 'Lokales Hashing nicht verfügbar (HTTPS erforderlich).';
			}
			return;
		}

		submitting = true;
		try {
			const response = await fetch('/api/auth/login', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ preHash: hashed.preHash })
			});

			const payload = (await response.json().catch(() => ({}))) as { error?: string };

			if (!response.ok) {
				errorMessage =
					payload.error ??
					'Anmeldung fehlgeschlagen. Bitte prüfe deine Angaben und versuche es erneut.';
				return;
			}

			memberNumber = '';
			lastName = '';
			await onSuccess();
		} catch {
			errorMessage = 'Verbindung fehlgeschlagen. Bitte prüfe deinen Empfang in der Halle.';
		} finally {
			submitting = false;
		}
	}
</script>

<form class="login-form" class:compact onsubmit={handleSubmit} novalidate>
	<div class="fields-grid">
		<div class="field">
			<label for="member-number-input">DAV-Mitgliedsnummer (letzte Ziffern)</label>
			<input
				id="member-number-input"
				name="memberNumber"
				type="text"
				inputmode="text"
				autocomplete="off"
				class="input mono"
				placeholder="z. B. 4512 oder 123-00-004512"
				bind:value={memberNumber}
				disabled={submitting}
				required
			/>
		</div>

		<div class="field">
			<label for="member-lastname-input">Nachname</label>
			<input
				id="member-lastname-input"
				name="lastName"
				type="text"
				autocomplete="family-name"
				class="input"
				placeholder="z. B. Müller"
				bind:value={lastName}
				disabled={submitting}
				required
			/>
		</div>
	</div>

	{#if errorMessage}
		<div class="banner banner-danger" role="alert">
			{errorMessage}
		</div>
	{/if}

	<button
		id="member-login-submit"
		type="submit"
		class="btn btn-primary btn-block"
		disabled={submitting}
	>
		{submitting ? 'Prüfe Mitgliedschaft …' : 'Als Mitglied anmelden'}
	</button>

	<p class="field-hint privacy-note">
		Deine Eingabe wird lokal im Browser gehasht – dein Name verlässt dieses Gerät nicht im Klartext.
		Die Anmeldung bleibt langfristig im Browser gespeichert.
	</p>
</form>

<style>
	.login-form {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}

	.fields-grid {
		display: grid;
		grid-template-columns: 1fr;
		gap: 0.85rem;
	}

	@media (min-width: 520px) {
		.fields-grid {
			grid-template-columns: 1fr 1fr;
		}
	}

	.privacy-note {
		line-height: 1.45;
	}
</style>
