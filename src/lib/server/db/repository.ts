import type Database from 'better-sqlite3';
import {
	buildDefaultCycleLabel,
	isCycleLabelTaken,
	MAX_CYCLE_LABEL_LENGTH,
	normalizeCycleLabel
} from '#lib/shared/cycle.js';

export class DuplicateCycleLabelError extends Error {
	constructor(public readonly label: string) {
		super(`Ein Umschraub-Zyklus mit dem Namen „${label}“ existiert bereits.`);
		this.name = 'DuplicateCycleLabelError';
	}
}

export interface Cycle {
	id: number;
	label: string;
	startedAt: string;
	archivedAt: string | null;
	isActive: boolean;
}

export interface CycleWithStats extends Cycle {
	voteCount: number;
	ratedTagCount: number;
}

export interface MemberSessionRecord {
	sessionIdHash: string;
	memberHash: string;
	createdAt: string;
	lastSeenAt: string;
	expiresAt: string;
}

export interface MemberSyncInfo {
	count: number;
	lastSyncedAt: string | null;
}

interface RawCycleRow {
	id: number;
	label: string;
	started_at: string;
	archived_at: string | null;
	is_active: number;
}

interface RawCycleStatsRow extends RawCycleRow {
	vote_count: number;
	rated_tag_count: number;
}

function mapCycle(row: RawCycleRow): Cycle {
	return {
		id: row.id,
		label: row.label,
		startedAt: row.started_at,
		archivedAt: row.archived_at,
		isActive: row.is_active === 1
	};
}

export class CrowdGraderRepository {
	constructor(private readonly db: Database.Database) {}

	ping(): boolean {
		const row = this.db.prepare<[], { ok: number }>('SELECT 1 AS ok').get();
		return row?.ok === 1;
	}

	getActiveCycle(): Cycle {
		const row = this.db
			.prepare<[], RawCycleRow>(
				'SELECT id, label, started_at, archived_at, is_active FROM cycles WHERE is_active = 1 LIMIT 1'
			)
			.get();

		if (!row) {
			throw new Error('Kein aktiver Umschraub-Zyklus in der Datenbank vorhanden.');
		}
		return mapCycle(row);
	}

	listCyclesWithStats(): CycleWithStats[] {
		const rows = this.db
			.prepare<[], RawCycleStatsRow>(
				`
				SELECT
					c.id,
					c.label,
					c.started_at,
					c.archived_at,
					c.is_active,
					COUNT(v.id) AS vote_count,
					COUNT(DISTINCT v.tag_id) AS rated_tag_count
				FROM cycles c
				LEFT JOIN votes v
					ON v.cycle_id = c.id
					AND v.tag_epoch = COALESCE(
						(SELECT te.current_epoch FROM tag_epochs te WHERE te.cycle_id = v.cycle_id AND te.tag_id = v.tag_id),
						0
					)
				GROUP BY c.id
				ORDER BY c.is_active DESC, c.id DESC
				`
			)
			.all();

		return rows.map((row) => ({
			...mapCycle(row),
			voteCount: row.vote_count,
			ratedTagCount: row.rated_tag_count
		}));
	}

	startNewCycle(rawLabel?: string): Cycle {
		const normalized = rawLabel !== undefined ? normalizeCycleLabel(rawLabel) : '';
		const label = (normalized.length > 0 ? normalized : buildDefaultCycleLabel()).slice(
			0,
			MAX_CYCLE_LABEL_LENGTH
		);

		const run = this.db.transaction(() => {
			// Check with shared de-DE locale-aware helper so German umlaut case variants
			// (e.g. "Frühjahr" vs "FRÜHJAHR") match frontend validation consistently.
			const existingLabels = this.db
				.prepare<[], { label: string }>('SELECT label FROM cycles')
				.all()
				.map((row) => row.label);

			if (isCycleLabelTaken(label, existingLabels)) {
				throw new DuplicateCycleLabelError(label);
			}

			this.db
				.prepare(
					"UPDATE cycles SET is_active = 0, archived_at = datetime('now') WHERE is_active = 1"
				)
				.run();

			let result;
			try {
				result = this.db.prepare('INSERT INTO cycles (label, is_active) VALUES (?, 1)').run(label);
			} catch (err) {
				if (
					err instanceof Error &&
					'code' in err &&
					(err as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE'
				) {
					throw new DuplicateCycleLabelError(label);
				}
				throw err;
			}

			const created = this.db
				.prepare<[number | bigint], RawCycleRow>(
					'SELECT id, label, started_at, archived_at, is_active FROM cycles WHERE id = ?'
				)
				.get(result.lastInsertRowid);

			if (!created) {
				throw new Error('Neuer Zyklus konnte nicht angelegt werden.');
			}
			return mapCycle(created);
		});

		return run();
	}

	getTagEpoch(cycleId: number, tagId: number): number {
		const row = this.db
			.prepare<[number, number], { current_epoch: number }>(
				'SELECT current_epoch FROM tag_epochs WHERE cycle_id = ? AND tag_id = ?'
			)
			.get(cycleId, tagId);
		return row?.current_epoch ?? 0;
	}

	getTagGrades(cycleId: number, tagId: number, tagEpoch: number): number[] {
		const rows = this.db
			.prepare<[number, number, number], { grade_index: number }>(
				'SELECT grade_index FROM votes WHERE cycle_id = ? AND tag_id = ? AND tag_epoch = ?'
			)
			.all(cycleId, tagId, tagEpoch);
		return rows.map((r) => r.grade_index);
	}

	getUserVote(cycleId: number, tagId: number, tagEpoch: number, voterKey: string): number | null {
		const row = this.db
			.prepare<[number, number, number, string], { grade_index: number }>(
				'SELECT grade_index FROM votes WHERE cycle_id = ? AND tag_id = ? AND tag_epoch = ? AND voter_key = ?'
			)
			.get(cycleId, tagId, tagEpoch, voterKey);
		return row ? row.grade_index : null;
	}

	upsertVote(
		cycleId: number,
		tagId: number,
		tagEpoch: number,
		voterKey: string,
		gradeIndex: number
	): void {
		this.db
			.prepare(
				`
				INSERT INTO votes (cycle_id, tag_id, tag_epoch, voter_key, grade_index, created_at, updated_at)
				VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))
				ON CONFLICT(cycle_id, tag_id, tag_epoch, voter_key)
				DO UPDATE SET
					grade_index = excluded.grade_index,
					updated_at = datetime('now')
				`
			)
			.run(cycleId, tagId, tagEpoch, voterKey, gradeIndex);
	}

	deleteVote(cycleId: number, tagId: number, tagEpoch: number, voterKey: string): boolean {
		const result = this.db
			.prepare(
				'DELETE FROM votes WHERE cycle_id = ? AND tag_id = ? AND tag_epoch = ? AND voter_key = ?'
			)
			.run(cycleId, tagId, tagEpoch, voterKey);
		return result.changes > 0;
	}

	isMemberAllowed(memberHash: string): boolean {
		const row = this.db
			.prepare<[string], { found: number }>(
				'SELECT 1 AS found FROM allowed_members WHERE member_hash = ? LIMIT 1'
			)
			.get(memberHash);
		return row?.found === 1;
	}

	getMemberSyncInfo(): MemberSyncInfo {
		const row = this.db
			.prepare<[], { count: number; last_synced_at: string | null }>(
				'SELECT COUNT(*) AS count, MAX(synced_at) AS last_synced_at FROM allowed_members'
			)
			.get();
		return {
			count: row?.count ?? 0,
			lastSyncedAt: row?.last_synced_at ?? null
		};
	}

	syncAllowedMembers(memberHashes: readonly string[]): { count: number; syncedAt: string } {
		const uniqueHashes = Array.from(new Set(memberHashes));

		const run = this.db.transaction(() => {
			const nowRow = this.db.prepare<[], { now: string }>("SELECT datetime('now') AS now").get();
			const syncedAt = nowRow?.now ?? new Date().toISOString();

			this.db.prepare('DELETE FROM allowed_members').run();
			const insert = this.db.prepare(
				'INSERT INTO allowed_members (member_hash, synced_at) VALUES (?, ?)'
			);
			for (const hash of uniqueHashes) {
				insert.run(hash, syncedAt);
			}

			return { count: uniqueHashes.length, syncedAt };
		});

		return run();
	}

	createMemberSession(sessionIdHash: string, memberHash: string, ttlDays: number): void {
		this.db
			.prepare(
				`
				INSERT INTO member_sessions (session_id_hash, member_hash, created_at, last_seen_at, expires_at)
				VALUES (?, ?, datetime('now'), datetime('now'), datetime('now', '+' || ? || ' days'))
				`
			)
			.run(sessionIdHash, memberHash, ttlDays);
	}

	getMemberSession(sessionIdHash: string): MemberSessionRecord | null {
		const row = this.db
			.prepare<
				[string],
				{
					session_id_hash: string;
					member_hash: string;
					created_at: string;
					last_seen_at: string;
					expires_at: string;
				}
			>(
				`
				SELECT session_id_hash, member_hash, created_at, last_seen_at, expires_at
				FROM member_sessions
				WHERE session_id_hash = ? AND expires_at > datetime('now')
				LIMIT 1
				`
			)
			.get(sessionIdHash);

		if (!row) return null;
		return {
			sessionIdHash: row.session_id_hash,
			memberHash: row.member_hash,
			createdAt: row.created_at,
			lastSeenAt: row.last_seen_at,
			expiresAt: row.expires_at
		};
	}

	touchMemberSessionIfStale(sessionIdHash: string, ttlDays: number): boolean {
		const result = this.db
			.prepare(
				`
				UPDATE member_sessions
				SET last_seen_at = datetime('now'),
					expires_at = datetime('now', '+' || ? || ' days')
				WHERE session_id_hash = ?
					AND last_seen_at < datetime('now', '-1 day')
				`
			)
			.run(ttlDays, sessionIdHash);
		return result.changes > 0;
	}

	deleteMemberSession(sessionIdHash: string): void {
		this.db.prepare('DELETE FROM member_sessions WHERE session_id_hash = ?').run(sessionIdHash);
	}

	createAdminSession(sessionIdHash: string, ttlMinutes: number): void {
		this.db
			.prepare(
				`
				INSERT INTO admin_sessions (session_id_hash, created_at, expires_at)
				VALUES (?, datetime('now'), datetime('now', '+' || ? || ' minutes'))
				`
			)
			.run(sessionIdHash, ttlMinutes);
	}

	hasValidAdminSession(sessionIdHash: string): boolean {
		const row = this.db
			.prepare<[string], { found: number }>(
				`
				SELECT 1 AS found
				FROM admin_sessions
				WHERE session_id_hash = ? AND expires_at > datetime('now')
				LIMIT 1
				`
			)
			.get(sessionIdHash);
		return row?.found === 1;
	}

	deleteAdminSession(sessionIdHash: string): void {
		this.db.prepare('DELETE FROM admin_sessions WHERE session_id_hash = ?').run(sessionIdHash);
	}

	cleanupExpiredSessions(): { deletedMemberSessions: number; deletedAdminSessions: number } {
		const m = this.db
			.prepare("DELETE FROM member_sessions WHERE expires_at <= datetime('now')")
			.run();
		const a = this.db
			.prepare("DELETE FROM admin_sessions WHERE expires_at <= datetime('now')")
			.run();
		return {
			deletedMemberSessions: m.changes,
			deletedAdminSessions: a.changes
		};
	}
}
