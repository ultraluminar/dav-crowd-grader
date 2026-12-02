import type Database from 'better-sqlite3';
import {
	buildDefaultCycleLabel,
	isCycleLabelTaken,
	MAX_CYCLE_LABEL_LENGTH,
	normalizeCycleLabel
} from '#lib/shared/cycle.js';
import { computeWallGradeDistribution, type WallGradeDistribution } from '#lib/shared/uiaa.js';

export class DuplicateCycleLabelError extends Error {
	constructor(public readonly label: string) {
		super(`Ein Umschraub-Zyklus mit dem Namen „${label}“ existiert bereits.`);
		this.name = 'DuplicateCycleLabelError';
	}
}

export class CycleNotFoundError extends Error {
	constructor(public readonly cycleId: number) {
		super(`Umschraub-Zyklus #${cycleId} wurde nicht gefunden.`);
		this.name = 'CycleNotFoundError';
	}
}

export class CycleAlreadyActiveError extends Error {
	constructor(public readonly cycleId: number) {
		super(`Umschraub-Zyklus #${cycleId} ist bereits aktiv.`);
		this.name = 'CycleAlreadyActiveError';
	}
}

export class TagResetUndoError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'TagResetUndoError';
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
	/** Total votes stored across all epochs (including individually reset epochs) for safe cycle-undo preview */
	storedVoteCount: number;
}

export interface CycleWithDetailedStats extends CycleWithStats {
	distribution: WallGradeDistribution;
}

export interface ReactivateCycleResult {
	reactivatedCycle: Cycle;
	previousCycleAction: 'deleted_empty' | 'archived';
	previousCycleLabel: string;
}

export interface TagResetStatus {
	cycleId: number;
	tagId: number;
	currentEpoch: number;
	activeVoteCount: number;
	previousEpochVoteCount: number;
	canUndo: boolean;
	updatedAt: string | null;
}

export interface ResetTagResult {
	cycleId: number;
	tagId: number;
	previousEpoch: number;
	currentEpoch: number;
	archivedVoteCount: number;
}

export interface UndoTagResetResult {
	cycleId: number;
	tagId: number;
	currentEpoch: number;
	restoredVoteCount: number;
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
	stored_vote_count: number;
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
					COUNT(DISTINCT v.tag_id) AS rated_tag_count,
					(SELECT COUNT(*) FROM votes v_all WHERE v_all.cycle_id = c.id) AS stored_vote_count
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
			ratedTagCount: row.rated_tag_count,
			storedVoteCount: row.stored_vote_count
		}));
	}

	listCyclesWithDetailedStats(grades: readonly string[]): CycleWithDetailedStats[] {
		const cycles = this.listCyclesWithStats();
		const voteRows = this.db
			.prepare<[], { cycle_id: number; tag_id: number; grade_index: number }>(
				`
				SELECT v.cycle_id, v.tag_id, v.grade_index
				FROM votes v
				WHERE v.tag_epoch = COALESCE(
					(SELECT te.current_epoch FROM tag_epochs te WHERE te.cycle_id = v.cycle_id AND te.tag_id = v.tag_id),
					0
				)
				`
			)
			.all();

		const byCycle = new Map<number, Map<number, number[]>>();
		for (const row of voteRows) {
			let tagMap = byCycle.get(row.cycle_id);
			if (!tagMap) {
				tagMap = new Map<number, number[]>();
				byCycle.set(row.cycle_id, tagMap);
			}
			let list = tagMap.get(row.tag_id);
			if (!list) {
				list = [];
				tagMap.set(row.tag_id, list);
			}
			list.push(row.grade_index);
		}

		return cycles.map((cycle) => {
			const tagMap = byCycle.get(cycle.id);
			const votesPerTag = tagMap ? Array.from(tagMap.values()) : [];
			return {
				...cycle,
				distribution: computeWallGradeDistribution(votesPerTag, grades)
			};
		});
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

	/**
	 * Reactivates an archived cycle (e.g. Undo after an accidental wall reset).
	 * If the replaced active cycle has 0 votes, it is deleted so its seasonal label is freed.
	 * If it already has >= 1 vote, it is safely archived so no member ratings are lost.
	 */
	reactivateCycle(targetCycleId: number): ReactivateCycleResult {
		const run = this.db.transaction(() => {
			const target = this.db
				.prepare<[number], RawCycleRow>(
					'SELECT id, label, started_at, archived_at, is_active FROM cycles WHERE id = ?'
				)
				.get(targetCycleId);

			if (!target) {
				throw new CycleNotFoundError(targetCycleId);
			}
			if (target.is_active === 1) {
				throw new CycleAlreadyActiveError(targetCycleId);
			}

			const currentActive = this.db
				.prepare<[], RawCycleRow>(
					'SELECT id, label, started_at, archived_at, is_active FROM cycles WHERE is_active = 1 LIMIT 1'
				)
				.get();

			let previousCycleAction: 'deleted_empty' | 'archived' = 'archived';
			let previousCycleLabel = '';

			if (currentActive) {
				previousCycleLabel = currentActive.label;
				const voteCountRow = this.db
					.prepare<[number], { count: number }>(
						'SELECT COUNT(*) AS count FROM votes WHERE cycle_id = ?'
					)
					.get(currentActive.id);

				if ((voteCountRow?.count ?? 0) === 0) {
					this.db.prepare('DELETE FROM cycles WHERE id = ?').run(currentActive.id);
					previousCycleAction = 'deleted_empty';
				} else {
					this.db
						.prepare("UPDATE cycles SET is_active = 0, archived_at = datetime('now') WHERE id = ?")
						.run(currentActive.id);
					previousCycleAction = 'archived';
				}
			}

			this.db
				.prepare('UPDATE cycles SET is_active = 1, archived_at = NULL WHERE id = ?')
				.run(targetCycleId);

			const updated = this.db
				.prepare<[number], RawCycleRow>(
					'SELECT id, label, started_at, archived_at, is_active FROM cycles WHERE id = ?'
				)
				.get(targetCycleId);

			if (!updated) {
				throw new CycleNotFoundError(targetCycleId);
			}

			return {
				reactivatedCycle: mapCycle(updated),
				previousCycleAction,
				previousCycleLabel
			};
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

	getTagStatusInActiveCycle(tagId: number): TagResetStatus {
		const activeCycle = this.getActiveCycle();
		const epochRow = this.db
			.prepare<[number, number], { current_epoch: number; updated_at: string }>(
				'SELECT current_epoch, updated_at FROM tag_epochs WHERE cycle_id = ? AND tag_id = ?'
			)
			.get(activeCycle.id, tagId);

		const currentEpoch = epochRow?.current_epoch ?? 0;
		const activeCountRow = this.db
			.prepare<[number, number, number], { count: number }>(
				'SELECT COUNT(*) AS count FROM votes WHERE cycle_id = ? AND tag_id = ? AND tag_epoch = ?'
			)
			.get(activeCycle.id, tagId, currentEpoch);
		const activeVoteCount = activeCountRow?.count ?? 0;

		let previousEpochVoteCount = 0;
		if (currentEpoch > 0) {
			const prevRow = this.db
				.prepare<[number, number, number], { count: number }>(
					'SELECT COUNT(*) AS count FROM votes WHERE cycle_id = ? AND tag_id = ? AND tag_epoch = ?'
				)
				.get(activeCycle.id, tagId, currentEpoch - 1);
			previousEpochVoteCount = prevRow?.count ?? 0;
		}

		return {
			cycleId: activeCycle.id,
			tagId,
			currentEpoch,
			activeVoteCount,
			previousEpochVoteCount,
			canUndo: currentEpoch > 0 && activeVoteCount === 0,
			updatedAt: epochRow?.updated_at ?? null
		};
	}

	listResetTagsInActiveCycle(): TagResetStatus[] {
		const activeCycle = this.getActiveCycle();
		const rows = this.db
			.prepare<[number], { tag_id: number; current_epoch: number; updated_at: string }>(
				`
				SELECT tag_id, current_epoch, updated_at
				FROM tag_epochs
				WHERE cycle_id = ? AND current_epoch > 0
				ORDER BY updated_at DESC, tag_id ASC
				`
			)
			.all(activeCycle.id);

		return rows.map((row) => this.getTagStatusInActiveCycle(row.tag_id));
	}

	/**
	 * Emergency single-tag reset: increments `tag_epochs.current_epoch` for one tag in the active cycle.
	 * Previous votes remain archived in the earlier epoch while the tag restarts cleanly at 0 votes.
	 */
	resetTagInActiveCycle(tagId: number): ResetTagResult {
		const run = this.db.transaction(() => {
			const activeCycle = this.getActiveCycle();
			const previousEpoch = this.getTagEpoch(activeCycle.id, tagId);
			const archivedCountRow = this.db
				.prepare<[number, number, number], { count: number }>(
					'SELECT COUNT(*) AS count FROM votes WHERE cycle_id = ? AND tag_id = ? AND tag_epoch = ?'
				)
				.get(activeCycle.id, tagId, previousEpoch);

			const currentEpoch = previousEpoch + 1;
			this.db
				.prepare(
					`
					INSERT INTO tag_epochs (cycle_id, tag_id, current_epoch, updated_at)
					VALUES (?, ?, ?, datetime('now'))
					ON CONFLICT(cycle_id, tag_id)
					DO UPDATE SET
						current_epoch = excluded.current_epoch,
						updated_at = datetime('now')
					`
				)
				.run(activeCycle.id, tagId, currentEpoch);

			return {
				cycleId: activeCycle.id,
				tagId,
				previousEpoch,
				currentEpoch,
				archivedVoteCount: archivedCountRow?.count ?? 0
			};
		});

		return run();
	}

	/**
	 * Reverts an accidental single-tag reset when the fresh epoch still has 0 votes.
	 */
	undoTagResetInActiveCycle(tagId: number): UndoTagResetResult {
		const run = this.db.transaction(() => {
			const activeCycle = this.getActiveCycle();
			const currentEpoch = this.getTagEpoch(activeCycle.id, tagId);
			if (currentEpoch <= 0) {
				throw new TagResetUndoError(`Für Schild #${tagId} liegt kein Einzel-Reset vor.`);
			}

			const currentCountRow = this.db
				.prepare<[number, number, number], { count: number }>(
					'SELECT COUNT(*) AS count FROM votes WHERE cycle_id = ? AND tag_id = ? AND tag_epoch = ?'
				)
				.get(activeCycle.id, tagId, currentEpoch);

			if ((currentCountRow?.count ?? 0) > 0) {
				throw new TagResetUndoError(
					`Der Einzel-Reset für Schild #${tagId} kann nicht mehr rückgängig gemacht werden, da bereits neue Bewertungen abgegeben wurden.`
				);
			}

			const restoredEpoch = currentEpoch - 1;
			if (restoredEpoch === 0) {
				this.db
					.prepare('DELETE FROM tag_epochs WHERE cycle_id = ? AND tag_id = ?')
					.run(activeCycle.id, tagId);
			} else {
				this.db
					.prepare(
						"UPDATE tag_epochs SET current_epoch = ?, updated_at = datetime('now') WHERE cycle_id = ? AND tag_id = ?"
					)
					.run(restoredEpoch, activeCycle.id, tagId);
			}

			const restoredCountRow = this.db
				.prepare<[number, number, number], { count: number }>(
					'SELECT COUNT(*) AS count FROM votes WHERE cycle_id = ? AND tag_id = ? AND tag_epoch = ?'
				)
				.get(activeCycle.id, tagId, restoredEpoch);

			return {
				cycleId: activeCycle.id,
				tagId,
				currentEpoch: restoredEpoch,
				restoredVoteCount: restoredCountRow?.count ?? 0
			};
		});

		return run();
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
