import { defineConfig } from '@playwright/test';

const port = Number(process.env.E2E_PORT || '4173');
const baseURL = `http://127.0.0.1:${port}`;
const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH;

export default defineConfig({
	testDir: './e2e',
	fullyParallel: false,
	workers: 1,
	// Serial suite shares one live SQLite webServer DB, so retries would run against mutated state.
	retries: 0,
	reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
	use: {
		baseURL,
		trace: 'retain-on-failure',
		...(executablePath ? { launchOptions: { executablePath } } : {})
	},
	webServer: {
		command: 'node e2e/start-server.mjs',
		url: `${baseURL}/health`,
		reuseExistingServer: false,
		timeout: 30_000
	}
});
