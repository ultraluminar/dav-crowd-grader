import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || 'e2e-dav-admin-2026';
const PACKAGE_VERSION = (
	JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
		version: string;
	}
).version;

async function gotoHydrated(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await page.waitForSelector('html[data-hydrated="true"]');
}

async function reloadHydrated(page: Page): Promise<void> {
	await page.reload();
	await page.waitForSelector('html[data-hydrated="true"]');
}

test.describe.serial('DAV Crowd Grader E2E', () => {
	test('admin hashes CSV locally in browser without leaking plaintext PII and syncs members', async ({
		page
	}) => {
		const capturedSyncPayloads: string[] = [];
		page.on('request', (req) => {
			if (req.url().includes('/api/admin/members/sync') && req.method() === 'PUT') {
				capturedSyncPayloads.push(req.postData() ?? '');
			}
		});

		await gotoHydrated(page, '/admin');
		await expect(page.locator('#admin-app-version')).toHaveCount(0);
		await page.fill('#admin-password-input', ADMIN_PASSWORD);
		await page.click('#admin-login-submit');
		await expect(page.getByRole('heading', { name: 'Verwaltung', exact: true })).toBeVisible();
		await expect(page.locator('#admin-app-version')).toContainText(`v${PACKAGE_VERSION}`);

		await page.click('#tab-members');
		await expect(page.locator('#panel-members')).toBeVisible();

		const csvContent = [
			'Mitgliedsnummer;Vorname;Nachname',
			'123-00-004512;Max;Müller',
			'123-00-008811;Anna;Weiß',
			'123-00-004512;Max;Müller',
			';;'
		].join('\r\n');

		await page.setInputFiles('#csv-file-input', {
			name: 'mitglieder.csv',
			mimeType: 'text/csv',
			buffer: Buffer.from(csvContent, 'utf8')
		});

		await expect(page.locator('#sync-hashes-btn')).toBeEnabled();
		await expect(page.locator('#sync-hashes-btn')).toContainText('2 Hashes');
		await page.click('#sync-hashes-btn');
		await expect(page.locator('[role="status"].banner-success')).toContainText(
			'2 Mitglieder-Hashes'
		);

		// Zero-PII network verification: plaintext names and member numbers never left the browser
		expect(capturedSyncPayloads).toHaveLength(1);
		const rawPayload = capturedSyncPayloads[0];
		expect(rawPayload).not.toContain('Müller');
		expect(rawPayload).not.toContain('Weiß');
		expect(rawPayload).not.toContain('4512');
		expect(rawPayload).not.toContain('8811');
		const parsed = JSON.parse(rawPayload) as { preHashes: string[] };
		expect(parsed.preHashes).toHaveLength(2);
		for (const hash of parsed.preHashes) {
			expect(hash).toMatch(/^[a-f0-9]{64}$/);
		}
	});

	test('guest opens route, logs in via Zero-PII Web Crypto, votes via keyboard, edits and withdraws', async ({
		page
	}) => {
		const loginPayloads: string[] = [];
		page.on('request', (req) => {
			if (req.url().includes('/api/auth/login') && req.method() === 'POST') {
				loginPayloads.push(req.postData() ?? '');
			}
		});

		await gotoHydrated(page, '/');
		await page.fill('#tag-id-input', '42');
		await page.click('#tag-open-btn');
		await expect(page).toHaveURL(/\/r\/42$/);
		await expect(page.getByText('Noch keine Bewertungen')).toBeVisible();
		await expect(page.locator('#member-number-input')).toHaveAttribute(
			'placeholder',
			'z. B. 137264 oder 314-00-137264'
		);

		// Invalid login triggers clear German error & opens login help automatically
		await page.fill('#member-number-input', '4512');
		await page.fill('#member-lastname-input', 'Falschname');
		await page.click('#member-login-submit');
		await expect(page.locator('#member-login-error')).toBeVisible();
		await expect(page.locator('details.login-help')).toHaveAttribute('open', '');

		// Valid login with ASCII umlaut variant & short suffix ("Mueller" matches "Müller")
		await page.fill('#member-number-input', '4512');
		await page.fill('#member-lastname-input', 'Mueller');
		await page.click('#member-login-submit');
		await expect(page.locator('#vote-save-btn')).toBeVisible();

		// Verify login payload contained only SHA-256 preHash, no plaintext PII
		expect(loginPayloads.length).toBeGreaterThanOrEqual(2);
		for (const payload of loginPayloads) {
			expect(payload).not.toContain('Mueller');
			expect(payload).not.toContain('4512');
			const obj = JSON.parse(payload) as { preHash: string };
			expect(obj.preHash).toMatch(/^[a-f0-9]{64}$/);
		}

		// Select grade 7- (index 11) via WAI-ARIA radiogroup keyboard ArrowRight from 6+ (index 10)
		const grade10 = page.locator('#grade-btn-10');
		await grade10.focus();
		await grade10.press('ArrowRight');
		await expect(page.locator('#grade-btn-11')).toHaveAttribute('aria-checked', 'true');
		await page.click('#vote-save-btn');

		await expect(page.locator('#median-value')).toHaveText('7-');
		await expect(page.locator('#mean-value')).toHaveText('7-');
		await expect(page.getByText('Vorläufige Einschätzung:')).toBeVisible();

		// Open & close kid-friendly Median info modal via info button, Escape key, and X button
		await page.click('#median-info-btn');
		await expect(page.locator('#median-info-dialog')).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Was ist der Median?' })).toBeVisible();
		await expect(page.locator('#median-info-dialog svg.median-svg')).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(page.locator('#median-info-dialog')).toBeHidden();
		await page.click('#median-info-btn');
		await expect(page.locator('#median-info-dialog')).toBeVisible();
		await page.click('#median-modal-close-btn');
		await expect(page.locator('#median-info-dialog')).toBeHidden();

		// Reload verifies persistent session cookie & saved vote
		await reloadHydrated(page);
		await expect(page.locator('#median-value')).toHaveText('7-');
		await expect(page.locator('#grade-btn-11')).toHaveAttribute('aria-checked', 'true');

		// Change vote to 7 (index 12)
		await page.click('#grade-btn-12');
		await page.click('#vote-save-btn');
		await expect(page.locator('#median-value')).toHaveText('7');

		// Withdraw vote -> empty state returns
		await page.click('#vote-delete-btn');
		await expect(page.getByText('Noch keine Bewertungen')).toBeVisible();

		// Re-vote 7- so the admin test can verify single-tag reset and cycle archiving
		await page.click('#grade-btn-11');
		await page.click('#vote-save-btn');
		await expect(page.locator('#median-value')).toHaveText('7-');
	});

	test('admin executes single-tag reset/undo, cycle switch/undo, and QR print edge-case checks', async ({
		page
	}) => {
		// Unauthenticated access to /admin/route-signs and /admin/wall-poster redirects cleanly to /admin login
		await page.goto('/admin/route-signs');
		await expect(page).toHaveURL(/\/admin$/);
		await page.goto('/admin/wall-poster');
		await expect(page).toHaveURL(/\/admin$/);

		await gotoHydrated(page, '/admin');
		await page.fill('#admin-password-input', ADMIN_PASSWORD);
		await page.click('#admin-login-submit');
		await expect(page.getByRole('heading', { name: 'Verwaltung', exact: true })).toBeVisible();

		// Inspect unrated tag #99 -> no-op reset button is hidden
		await page.fill('#single-reset-tag-input', '99');
		await page.click('#single-reset-check-btn');
		await expect(page.getByText('ein Einzel-Reset ist nicht erforderlich')).toBeVisible();
		await expect(page.locator('#single-reset-execute-btn')).toHaveCount(0);

		// Inspect rated tag #42 -> reset -> verify /r/42 is empty -> undo restores vote & clears stale box
		await page.fill('#single-reset-tag-input', '42');
		await page.click('#single-reset-check-btn');
		await expect(page.locator('#single-reset-execute-btn')).toBeVisible();
		await page.check('#single-reset-confirm');
		await page.click('#single-reset-execute-btn');
		await expect(page.locator('#undo-tag-reset-42')).toBeVisible();

		// Inspect #42 again, then click Undo -> inspected stale box should clear cleanly
		await page.fill('#single-reset-tag-input', '42');
		await page.click('#single-reset-check-btn');
		await expect(page.locator('.inspect-box')).toBeVisible();
		await page.click('#undo-tag-reset-42');
		await expect(page.locator('.inspect-box')).toHaveCount(0);
		await expect(page.locator('#undo-tag-reset-42')).toHaveCount(0);

		// Start new cycle -> confirm seasonal default is prefilled, start custom cycle, then reactivate old cycle
		const prefilledLabel = await page.inputValue('#cycle-label-input');
		expect(prefilledLabel.length).toBeGreaterThan(3);

		await page.fill('#cycle-label-input', 'Umschrauben E2E 2027');
		await page.check('#cycle-confirm-checkbox');
		await page.click('#start-cycle-btn');
		await expect(
			page.getByRole('heading', { name: /Aktiver Zyklus: Umschrauben E2E 2027/ })
		).toBeVisible();

		// Reactivate initial archived cycle (auto-deletes the empty E2E cycle)
		await page.click('#reactivate-cycle-1');
		await page.click('#confirm-reactivate-1');
		await expect(page.getByText(/wurde entfernt und sein Name wieder freigegeben/)).toBeVisible();

		// Print & Signs tab: A6 Route Signs (custom list + live SVG preview + real DIN A6 PDF download)
		await page.click('#tab-qr');
		await expect(page.locator('#print-tool-signs')).toHaveAttribute('aria-pressed', 'true');

		await page.click('#admin-sign-mode-list');
		await page.fill('#admin-sign-tags', '4, 17, 42');
		await page.fill('#admin-sign-section', 'Sektion Worms');
		await expect(page.locator('#open-route-signs-btn')).toBeEnabled();
		await expect(page.locator('#open-route-signs-btn')).toContainText('3 Schilder');
		await page.click('#open-route-signs-btn');

		await expect(page).toHaveURL(/\/admin\/route-signs/);
		await expect(page.locator('#sign-clearance-input')).toHaveValue('30');
		await expect(page.locator('svg.route-sign-svg')).toHaveCount(3);
		await expect(page.locator('svg.route-sign-svg').first()).toContainText('Deutscher Alpenverein');
		await expect(page.locator('svg.route-sign-svg').first()).toContainText('Sektion Worms');
		await expect(page.locator('svg.route-sign-svg').first()).toContainText('#04');
		await expect(page.locator('svg.route-sign-svg').first()).not.toContainText('SCHILD');
		await expect(page.locator('svg.route-sign-svg').first()).toContainText('EINSTIEG');
		await expect(page.locator('svg.route-sign-svg').first()).toContainText('SCHRAUBER');
		await expect(page.locator('svg.route-sign-svg').first()).toContainText('SCHWIERIGKEIT (UIAA)');
		await expect(page.locator('svg.route-sign-svg').first()).not.toContainText('Name');

		// Download real A6 vector PDF & verify %PDF header
		const [download] = await Promise.all([
			page.waitForEvent('download'),
			page.click('#route-signs-pdf-btn')
		]);
		expect(download.suggestedFilename()).toBe('routenschilder-a6-4-17-42.pdf');
		const downloadedPath = await download.path();
		expect(downloadedPath).toBeTruthy();
		if (downloadedPath) {
			const header = fs.readFileSync(downloadedPath).subarray(0, 5).toString('utf8');
			expect(header).toBe('%PDF-');
		}

		// Navigate back to Admin -> switch to Aushang (A4) -> verify live SVG preview & real DIN A4 PDF download
		await page.click('.back-btn');
		await expect(page).toHaveURL(/\/admin$/);
		await page.click('#tab-qr');
		await page.click('#print-tool-poster');
		await page.fill('#admin-poster-section', 'Sektion Worms');
		await page.fill('#admin-poster-tag', '42');
		await expect(page.locator('#open-wall-poster-btn')).toBeEnabled();
		await page.click('#open-wall-poster-btn');

		await expect(page).toHaveURL(/\/admin\/wall-poster/);
		await expect(page.locator('svg.wall-poster-svg')).toHaveCount(1);
		await expect(page.locator('svg.wall-poster-svg')).toContainText('So funktionieren');
		await expect(page.locator('svg.wall-poster-svg')).toContainText('unsere Routenschilder');
		await expect(page.locator('svg.wall-poster-svg')).not.toContainText('neuen Routenschilder');
		await expect(page.locator('svg.wall-poster-svg')).toContainText('Sektion Worms');
		await expect(page.locator('svg.wall-poster-svg')).toContainText('#42');
		await expect(page.locator('svg.wall-poster-svg')).toContainText('Warum der Median?');
		await expect(page.locator('#poster-base-url-input')).toBeVisible();
		await expect(page.locator('.controls-card')).toContainText('/r/42');

		const [posterDownload] = await Promise.all([
			page.waitForEvent('download'),
			page.click('#wall-poster-pdf-btn')
		]);
		expect(posterDownload.suggestedFilename()).toBe('anleitung-routenschilder-a4.pdf');
		const posterPath = await posterDownload.path();
		expect(posterPath).toBeTruthy();
		if (posterPath) {
			const posterHeader = fs.readFileSync(posterPath).subarray(0, 5).toString('utf8');
			expect(posterHeader).toBe('%PDF-');
		}

		// Navigate back to Admin -> switch to QR-Sticker (A4) -> verify edge-case checks still pass
		await page.click('.back-btn');
		await expect(page).toHaveURL(/\/admin$/);
		await page.click('#tab-qr');
		await page.click('#print-tool-stickers');
		await page.fill('#admin-qr-from', '200');
		await page.fill('#admin-qr-to', '210');
		await expect(page.locator('#open-qr-print-btn')).toBeDisabled();
		await expect(page.locator('#open-qr-print-btn')).not.toContainText('-');

		// Valid QR range -> opens A4 print preview with vector SVGs & NaN-safe offset inputs
		await page.fill('#admin-qr-from', '1');
		await page.fill('#admin-qr-to', '12');
		await page.selectOption('#admin-qr-preset', 'avery-45x25');
		await expect(page.locator('#open-qr-print-btn')).toBeEnabled();
		await page.click('#open-qr-print-btn');

		await expect(page).toHaveURL(/\/admin\/qr-print/);
		await expect(page.locator('svg.qr-svg')).toHaveCount(12);

		// Clearing offset field must never produce NaNmm in inline style
		await page.fill('#qr-offset-x', '');
		const sheetStyle = await page.locator('.a4-sheet').first().getAttribute('style');
		expect(sheetStyle).not.toContain('NaN');
	});

	test('theme toggle persists across reloads without CSP/console errors and passes mobile a11y checks', async ({
		page
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });

		const runtimeErrors: string[] = [];
		page.on('pageerror', (err) => runtimeErrors.push(err.message));
		page.on('console', (msg) => {
			if (msg.type() === 'error') {
				runtimeErrors.push(msg.text());
			}
		});

		await gotoHydrated(page, '/');

		// Single H1, skip link, and zero horizontal overflow on mobile
		await expect(page.locator('h1')).toHaveCount(1);
		await expect(page.locator('a.skip-link')).toHaveAttribute('href', '#main-content');
		const homeOverflow = await page.evaluate(
			() => document.documentElement.scrollWidth > window.innerWidth
		);
		expect(homeOverflow).toBe(false);

		// Touch target audit (>= 44px height for primary controls)
		const controlHeights = await page.evaluate(() => {
			const selectors = [
				'#tag-id-input',
				'#tag-open-btn',
				'#toggle-home-login-btn',
				'#theme-toggle-btn'
			];
			return selectors.map((sel) => {
				const el = document.querySelector(sel);
				return el ? el.getBoundingClientRect().height : 0;
			});
		});
		for (const h of controlHeights) {
			expect(h).toBeGreaterThanOrEqual(44);
		}

		// Theme toggle cycle: Auto -> Hell -> Dunkel, persists across reload via /theme-init.js
		await page.click('#theme-toggle-btn');
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
		await page.click('#theme-toggle-btn');
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

		// Manual theme-color meta tag must precede the media-query defaults so mobile browsers apply it
		const firstMetaBeforeReload = await page.evaluate(() => {
			const first = document.head.querySelector('meta[name="theme-color"]');
			return first
				? { content: first.getAttribute('content'), media: first.getAttribute('media') }
				: null;
		});
		expect(firstMetaBeforeReload).toEqual({ content: '#111715', media: null });

		await reloadHydrated(page);
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
		const firstMetaAfterReload = await page.evaluate(() => {
			const first = document.head.querySelector('meta[name="theme-color"]');
			return first
				? { content: first.getAttribute('content'), media: first.getAttribute('media') }
				: null;
		});
		expect(firstMetaAfterReload).toEqual({ content: '#111715', media: null });

		// Verify route view on mobile in dark mode also has zero overflow and single H1
		await gotoHydrated(page, '/r/42');
		await expect(page.locator('h1')).toHaveCount(1);
		const routeOverflow = await page.evaluate(
			() => document.documentElement.scrollWidth > window.innerWidth
		);
		expect(routeOverflow).toBe(false);

		expect(runtimeErrors).toEqual([]);
	});
});
