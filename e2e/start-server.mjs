import { randomBytes, scryptSync } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = process.env.E2E_PORT || '4173';
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DB_PATH = path.join(os.tmpdir(), `dav-crowd-grader-e2e-${PORT}.sqlite`);

for (const suffix of ['', '-wal', '-shm']) {
	fs.rmSync(`${DB_PATH}${suffix}`, { force: true });
}

/** @param {string} password */
function buildAdminHash(password) {
	const salt = randomBytes(16).toString('hex');
	const derived = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
	return `scrypt$16384$8$1$${salt}$${derived}`;
}

const adminPassword = process.env.E2E_ADMIN_PASSWORD || 'e2e-dav-admin-2026';

const child = spawn(process.execPath, ['build/index.js'], {
	stdio: 'inherit',
	env: {
		...process.env,
		NODE_ENV: 'production',
		HOST: '127.0.0.1',
		PORT,
		PUBLIC_BASE_URL: BASE_URL,
		ORIGIN: BASE_URL,
		SECTION_NAME: 'DAV Sektion Musterstadt',
		SECTION_NUMBER: process.env.E2E_SECTION_NUMBER || '314',
		DATABASE_PATH: DB_PATH,
		MEMBER_PEPPER: '1'.repeat(64),
		VOTE_PEPPER: '2'.repeat(64),
		ADMIN_PASSWORD_HASH: buildAdminHash(adminPassword),
		MAX_TAG_ID: '150',
		MIN_CONFIDENCE_VOTES: '3',
		TRUST_PROXY: 'false',
		IMPRINT_URL: 'https://example.org/impressum',
		PRIVACY_URL: 'https://example.org/datenschutz'
	}
});

/** @param {NodeJS.Signals} signal */
const shutdown = (signal) => {
	child.kill(signal);
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

child.on('exit', (code) => {
	for (const suffix of ['', '-wal', '-shm']) {
		fs.rmSync(`${DB_PATH}${suffix}`, { force: true });
	}
	process.exit(code ?? 0);
});
