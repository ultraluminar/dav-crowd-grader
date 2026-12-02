import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { suggestUniqueCycleLabel } from '#lib/shared/cycle.js';
import { getConfig } from '../config.js';
import { buildDefaultCycleLabel, SCHEMA_SQL } from './schema.js';
import { ensureSessionCleanupStarted, stopSessionCleanupForTests } from './cleanup.js';
import { CrowdGraderRepository } from './repository.js';

const CURRENT_SCHEMA_VERSION = 2;

function deduplicateLegacyCycleLabels(db: Database.Database): void {
	const rows = db
		.prepare<[], { id: number; label: string }>('SELECT id, label FROM cycles ORDER BY id ASC')
		.all();
	const seen: string[] = [];
	const update = db.prepare('UPDATE cycles SET label = ? WHERE id = ?');

	for (const row of rows) {
		const unique = suggestUniqueCycleLabel(row.label, seen);
		if (unique !== row.label) {
			update.run(unique, row.id);
		}
		seen.push(unique);
	}
}

export function openDatabase(dbPath: string): Database.Database {
	if (dbPath !== ':memory:') {
		const dir = path.dirname(dbPath);
		fs.mkdirSync(dir, { recursive: true });
	}

	const db = new Database(dbPath);
	db.pragma('journal_mode = WAL');
	db.pragma('foreign_keys = ON');
	db.pragma('busy_timeout = 5000');

	const currentVersion = db.pragma('user_version', { simple: true }) as number;
	if (currentVersion === 0) {
		db.exec(SCHEMA_SQL);
		db.pragma(`user_version = ${CURRENT_SCHEMA_VERSION}`);
	} else if (currentVersion < 2) {
		db.transaction(() => {
			deduplicateLegacyCycleLabels(db);
			db.exec(
				'CREATE UNIQUE INDEX IF NOT EXISTS idx_cycles_unique_label ON cycles(label COLLATE NOCASE);'
			);
			db.pragma(`user_version = ${CURRENT_SCHEMA_VERSION}`);
		})();
	}

	const activeCount = db
		.prepare<[], { count: number }>('SELECT COUNT(*) AS count FROM cycles WHERE is_active = 1')
		.get();

	if (!activeCount || activeCount.count === 0) {
		const anyCycle = db
			.prepare<[], { id: number }>('SELECT id FROM cycles ORDER BY id DESC LIMIT 1')
			.get();
		if (anyCycle) {
			db.prepare('UPDATE cycles SET is_active = 1, archived_at = NULL WHERE id = ?').run(
				anyCycle.id
			);
		} else {
			db.prepare('INSERT INTO cycles (label, is_active) VALUES (?, 1)').run(
				buildDefaultCycleLabel()
			);
		}
	}

	return db;
}

let dbInstance: Database.Database | null = null;
let repoInstance: CrowdGraderRepository | null = null;

export function getRepository(): CrowdGraderRepository {
	if (!repoInstance) {
		const config = getConfig();
		dbInstance = openDatabase(config.databasePath);
		repoInstance = new CrowdGraderRepository(dbInstance);
		if (config.nodeEnv !== 'test') {
			ensureSessionCleanupStarted(repoInstance);
		}
	}
	return repoInstance;
}

export function closeDatabaseForTests(): void {
	stopSessionCleanupForTests();
	if (dbInstance) {
		dbInstance.close();
		dbInstance = null;
	}
	repoInstance = null;
}
