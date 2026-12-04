<script lang="ts">
	import {
		buildPreHashFromRaw,
		isWebCryptoAvailable,
		type MemberNormalizationConfig
	} from '#lib/shared/member-hash.js';

	interface Props {
		normalization: MemberNormalizationConfig;
		sectionNumber?: string;
		onSuccess: () => void | Promise<void>;
		compact?: boolean;
	}

	let { normalization, sectionNumber = '123', onSuccess, compact = false }: Props = $props();

	const EXAMPLE_MEMBER_SUFFIX = '137264';
	const exampleFullMemberNumber = $derived(`${sectionNumber}-00-${EXAMPLE_MEMBER_SUFFIX}`);

	let memberNumber = $state('');
	let lastName = $state('');
	let submitting = $state(false);
	let errorMessage = $state<string | null>(null);
	let invalidField = $state<'number' | 'lastname' | 'both' | null>(null);
	let helpOpen = $state(false);

	let numberInputEl: HTMLInputElement | undefined;
	let lastNameInputEl: HTMLInputElement | undefined;

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		errorMessage = null;
		invalidField = null;

		if (!isWebCryptoAvailable()) {
			errorMessage =
				'Dein Browser unterstützt kein lokales Hashing auf dieser Verbindung. Bitte öffne die Seite über HTTPS.';
			return;
		}

		const hashed = await buildPreHashFromRaw(memberNumber, lastName, normalization);
		if (!hashed.ok) {
			if (hashed.error === 'invalid_number') {
				invalidField = 'number';
				errorMessage = `Bitte gib die letzten Ziffern deiner DAV-Mitgliedsnummer ein (z. B. ${EXAMPLE_MEMBER_SUFFIX} oder ${exampleFullMemberNumber}).`;
				numberInputEl?.focus();
			} else if (hashed.error === 'invalid_lastname') {
				invalidField = 'lastname';
				errorMessage = 'Bitte gib deinen Nachnamen genau wie auf dem DAV-Mitgliedsausweis ein.';
				lastNameInputEl?.focus();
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
				if (response.status === 401) {
					invalidField = 'both';
					helpOpen = true;
				}
				errorMessage =
					payload.error ??
					'Anmeldung fehlgeschlagen. Bitte prüfe deine Angaben und versuche es erneut.';
				return;
			}

			memberNumber = '';
			lastName = '';
			helpOpen = false;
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
				bind:this={numberInputEl}
				id="member-number-input"
				name="memberNumber"
				type="text"
				inputmode="text"
				autocomplete="off"
				class="input mono"
				class:input-invalid={invalidField === 'number' || invalidField === 'both'}
				placeholder={`z. B. ${EXAMPLE_MEMBER_SUFFIX} oder ${exampleFullMemberNumber}`}
				aria-invalid={invalidField === 'number' || invalidField === 'both'}
				aria-describedby={errorMessage ? 'member-login-error' : undefined}
				bind:value={memberNumber}
				disabled={submitting}
				required
			/>
		</div>

		<div class="field">
			<label for="member-lastname-input">Nachname</label>
			<input
				bind:this={lastNameInputEl}
				id="member-lastname-input"
				name="lastName"
				type="text"
				autocomplete="family-name"
				class="input"
				class:input-invalid={invalidField === 'lastname' || invalidField === 'both'}
				placeholder="z. B. Müller"
				aria-invalid={invalidField === 'lastname' || invalidField === 'both'}
				aria-describedby={errorMessage ? 'member-login-error' : undefined}
				bind:value={lastName}
				disabled={submitting}
				required
			/>
		</div>
	</div>

	{#if errorMessage}
		<div id="member-login-error" class="banner banner-danger" role="alert">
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

	<details class="login-help" bind:open={helpOpen}>
		<summary>
			<span>Hilfe bei der Anmeldung?</span>
			<svg class="help-chevron" viewBox="0 0 20 20" aria-hidden="true">
				<path
					d="M6 8l4 4 4-4"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				/>
			</svg>
		</summary>
		<ul>
			<li>
				<strong>Mitgliedsnummer:</strong> Es reichen die letzten Ziffern (z. B.
				<code class="mono">{EXAMPLE_MEMBER_SUFFIX}</code> statt
				<code class="mono">{exampleFullMemberNumber}</code> – führende Nullen werden ignoriert).
			</li>
			<li>
				<strong>Schreibweise:</strong> Umlaute (<code class="mono">ü</code>/<code class="mono">
					ue
				</code>, <code class="mono">ß</code>/<code class="mono">ss</code>) und Groß-/Kleinschreibung
				werden automatisch angeglichen. Bei Doppelnamen bitte exakt wie auf dem Ausweis eingeben.
			</li>
			<li>
				<strong>Gerade erst eingetreten oder Namensänderung?</strong> Die Mitgliederliste wird regelmäßig
				aktualisiert – sprich im Zweifel kurz das Trainer-Team oder die Geschäftsstelle an.
			</li>
		</ul>
	</details>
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

	.input-invalid {
		border-color: var(--danger-border);
	}

	.input-invalid:focus {
		border-color: var(--danger-text);
		box-shadow: 0 0 0 3px hsl(0 68% 46% / 0.24);
	}

	.privacy-note {
		line-height: 1.45;
	}

	.login-help {
		font-size: 0.84rem;
		color: var(--text-secondary);
		border-top: 1px solid var(--border-subtle);
		padding-top: 0.35rem;
	}

	.login-help summary {
		cursor: pointer;
		font-weight: 600;
		color: var(--text-primary);
		min-height: 44px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		list-style: none;
		user-select: none;
	}

	.login-help summary::-webkit-details-marker {
		display: none;
	}

	.help-chevron {
		width: 18px;
		height: 18px;
		flex-shrink: 0;
		color: var(--text-secondary);
		transition: transform 160ms ease;
	}

	.login-help[open] .help-chevron {
		transform: rotate(180deg);
	}

	.login-help ul {
		margin: 0.25rem 0 0.25rem;
		padding-left: 1.15rem;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		line-height: 1.45;
	}
</style>
