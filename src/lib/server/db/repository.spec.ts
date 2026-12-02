import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type Database from 'better-sqlite3';
import { buildUiaaScale } from '#lib/shared/uiaa.js';
import { openDatabase } from './index.js';
import {
	CrowdGraderRepository,
	CycleAlreadyActiveError,
	CycleNotFoundError,
	DuplicateCycleLabelError,
	TagResetUndoError
} from './repository.js';

describe('CrowdGraderRepository (SQLite)', () => {
	let db: Database.Database;
	let repo: CrowdGraderRepository;

	beforeEach(() => {
		db = openDatabase(':memory:');
		repo = new CrowdGraderRepository(db);
	});

	afterEach(() => {
		db.close();
	});

	it('seeds an active initial cycle and stamps schema user_version automatically', () => {
		expect(db.pragma('user_version', { simple: true })).toBe(2);
		const active = repo.getActiveCycle();
		expect(active.id).toBe(1);
		expect(active.isActive).toBe(true);
		expect(active.archivedAt).toBeNull();
	});

	it('enforces single vote per member & tag via UPSERT and supports withdrawal', () => {
		const cycle = repo.getActiveCycle();
		const epoch = repo.getTagEpoch(cycle.id, 42);
		expect(epoch).toBe(0);

		repo.upsertVote(cycle.id, 42, epoch, 'voter-1', 10);
		repo.upsertVote(cycle.id, 42, epoch, 'voter-2', 11);
		expect(repo.getTagGrades(cycle.id, 42, epoch)).toEqual([10, 11]);
		expect(repo.getUserVote(cycle.id, 42, epoch, 'voter-1')).toBe(10);

		// Update own vote (UPSERT, no duplicate)
		repo.upsertVote(cycle.id, 42, epoch, 'voter-1', 12);
		expect(repo.getTagGrades(cycle.id, 42, epoch).sort((a, b) => a - b)).toEqual([11, 12]);
		expect(repo.getUserVote(cycle.id, 42, epoch, 'voter-1')).toBe(12);

		// Delete own vote
		expect(repo.deleteVote(cycle.id, 42, epoch, 'voter-1')).toBe(true);
		expect(repo.deleteVote(cycle.id, 42, epoch, 'voter-1')).toBe(false);
		expect(repo.getTagGrades(cycle.id, 42, epoch)).toEqual([11]);
		expect(repo.getUserVote(cycle.id, 42, epoch, 'voter-1')).toBeNull();
	});

	it('archives the previous cycle when starting a new cycle and resets tag grades cleanly', () => {
		const c1 = repo.getActiveCycle();
		repo.upsertVote(c1.id, 42, 0, 'voter-1', 9);
		repo.upsertVote(c1.id, 17, 0, 'voter-1', 12);

		const c2 = repo.startNewCycle('Umschrauben Herbst 2026');
		expect(c2.id).not.toBe(c1.id);
		expect(c2.label).toBe('Umschrauben Herbst 2026');
		expect(c2.isActive).toBe(true);
		expect(repo.getTagGrades(c2.id, 42, 0)).toEqual([]);

		const cycles = repo.listCyclesWithStats();
		expect(cycles).toHaveLength(2);
		expect(cycles[0].id).toBe(c2.id);
		expect(cycles[0].voteCount).toBe(0);
		expect(cycles[1].id).toBe(c1.id);
		expect(cycles[1].isActive).toBe(false);
		expect(cycles[1].archivedAt).not.toBeNull();
		expect(cycles[1].voteCount).toBe(2);
		expect(cycles[1].ratedTagCount).toBe(2);
	});

	it('rejects duplicate cycle labels case-insensitively (incl. German umlauts) without altering the active cycle', () => {
		const c1 = repo.getActiveCycle();
		const c2 = repo.startNewCycle('Umschrauben Frühjahr 2027');

		expect(() => repo.startNewCycle('Umschrauben Frühjahr 2027')).toThrow(DuplicateCycleLabelError);
		expect(() => repo.startNewCycle('  umschrauben   frühjahr 2027 ')).toThrow(
			DuplicateCycleLabelError
		);
		expect(() => repo.startNewCycle('Umschrauben FRÜHJAHR 2027')).toThrow(DuplicateCycleLabelError);
		expect(() => repo.startNewCycle(c1.label.toLowerCase())).toThrow(DuplicateCycleLabelError);

		// Active cycle remains intact after rejected duplicates
		expect(repo.getActiveCycle().id).toBe(c2.id);
	});

	it('replaces allowed_members atomically during sync and handles deduplication', () => {
		const res1 = repo.syncAllowedMembers(['h1', 'h2', 'h1']);
		expect(res1.count).toBe(2);
		expect(repo.isMemberAllowed('h1')).toBe(true);
		expect(repo.isMemberAllowed('h2')).toBe(true);
		expect(repo.isMemberAllowed('h3')).toBe(false);

		const res2 = repo.syncAllowedMembers(['h2', 'h3']);
		expect(res2.count).toBe(2);
		expect(repo.isMemberAllowed('h1')).toBe(false);
		expect(repo.isMemberAllowed('h2')).toBe(true);
		expect(repo.isMemberAllowed('h3')).toBe(true);
		expect(repo.getMemberSyncInfo().count).toBe(2);
	});

	it('manages member and admin sessions with expiry filtering', () => {
		repo.createMemberSession('sess-hash-1', 'member-1', 180);
		const loaded = repo.getMemberSession('sess-hash-1');
		expect(loaded?.memberHash).toBe('member-1');

		repo.deleteMemberSession('sess-hash-1');
		expect(repo.getMemberSession('sess-hash-1')).toBeNull();

		repo.createAdminSession('admin-hash-1', 120);
		expect(repo.hasValidAdminSession('admin-hash-1')).toBe(true);
		repo.deleteAdminSession('admin-hash-1');
		expect(repo.hasValidAdminSession('admin-hash-1')).toBe(false);
	});

	it('reactivates an archived cycle and auto-deletes the replaced empty accidental cycle (freeing its name)', () => {
		const c1 = repo.getActiveCycle();
		repo.upsertVote(c1.id, 42, 0, 'voter-1', 10);

		const accidental = repo.startNewCycle('Umschrauben Frühjahr 2027');
		expect(repo.getActiveCycle().id).toBe(accidental.id);

		const res = repo.reactivateCycle(c1.id);
		expect(res.previousCycleAction).toBe('deleted_empty');
		expect(res.previousCycleLabel).toBe('Umschrauben Frühjahr 2027');
		expect(res.reactivatedCycle.id).toBe(c1.id);
		expect(res.reactivatedCycle.isActive).toBe(true);
		expect(res.reactivatedCycle.archivedAt).toBeNull();

		// Deleted empty cycle's name is free again!
		expect(repo.listCyclesWithStats()).toHaveLength(1);
		const recreated = repo.startNewCycle('Umschrauben Frühjahr 2027');
		expect(recreated.label).toBe('Umschrauben Frühjahr 2027');
	});

	it('archives (never deletes) a replaced active cycle when it already has >= 1 vote', () => {
		const c1 = repo.getActiveCycle();
		repo.upsertVote(c1.id, 42, 0, 'voter-1', 10);

		const c2 = repo.startNewCycle('Umschrauben Sommer 2027');
		repo.upsertVote(c2.id, 17, 0, 'voter-2', 12);

		const res = repo.reactivateCycle(c1.id);
		expect(res.previousCycleAction).toBe('archived');
		expect(repo.getActiveCycle().id).toBe(c1.id);

		const all = repo.listCyclesWithStats();
		expect(all).toHaveLength(2);
		expect(all.find((c) => c.id === c2.id)?.isActive).toBe(false);
		expect(all.find((c) => c.id === c2.id)?.voteCount).toBe(1);

		expect(() => repo.reactivateCycle(c1.id)).toThrow(CycleAlreadyActiveError);
		expect(() => repo.reactivateCycle(99999)).toThrow(CycleNotFoundError);
	});

	it('supports emergency single-tag reset and undo while protecting newly submitted votes', () => {
		const c1 = repo.getActiveCycle();
		repo.upsertVote(c1.id, 42, 0, 'voter-1', 10);
		repo.upsertVote(c1.id, 42, 0, 'voter-2', 11);
		repo.upsertVote(c1.id, 17, 0, 'voter-1', 9);

		const resetRes = repo.resetTagInActiveCycle(42);
		expect(resetRes.previousEpoch).toBe(0);
		expect(resetRes.currentEpoch).toBe(1);
		expect(resetRes.archivedVoteCount).toBe(2);

		// Tag 42 now starts at 0 votes while Tag 17 is untouched
		expect(repo.getTagGrades(c1.id, 42, 1)).toEqual([]);
		expect(repo.getTagGrades(c1.id, 17, 0)).toEqual([9]);

		const resetList = repo.listResetTagsInActiveCycle();
		expect(resetList).toHaveLength(1);
		expect(resetList[0].tagId).toBe(42);
		expect(resetList[0].canUndo).toBe(true);

		// Undo restores the previous 2 votes cleanly when new epoch has 0 votes
		const undoRes = repo.undoTagResetInActiveCycle(42);
		expect(undoRes.currentEpoch).toBe(0);
		expect(undoRes.restoredVoteCount).toBe(2);
		expect(repo.getTagGrades(c1.id, 42, 0).sort((a, b) => a - b)).toEqual([10, 11]);
		expect(repo.listResetTagsInActiveCycle()).toEqual([]);

		// Reset again, record a new vote -> undo is now blocked to avoid hiding real votes
		repo.resetTagInActiveCycle(42);
		repo.upsertVote(c1.id, 42, 1, 'voter-3', 14);
		expect(repo.getTagStatusInActiveCycle(42).canUndo).toBe(false);
		expect(() => repo.undoTagResetInActiveCycle(42)).toThrow(TagResetUndoError);
	});

	it('computes detailed wall grade distributions per cycle using only active tag epochs', () => {
		const grades = buildUiaaScale();
		const c1 = repo.getActiveCycle();

		// Tag 42: initially 2 old votes at grade 3 (index 0), then single-reset -> 1 new vote at 7- (index 11)
		repo.upsertVote(c1.id, 42, 0, 'v1', 0);
		repo.upsertVote(c1.id, 42, 0, 'v2', 0);
		repo.resetTagInActiveCycle(42);
		repo.upsertVote(c1.id, 42, 1, 'v3', 11);

		// Tag 17: 2 votes [10 (6+), 11 (7-)] -> median 6+/7-
		repo.upsertVote(c1.id, 17, 0, 'v1', 10);
		repo.upsertVote(c1.id, 17, 0, 'v2', 11);

		const detailed = repo.listCyclesWithDetailedStats(grades);
		expect(detailed).toHaveLength(1);
		expect(detailed[0].voteCount).toBe(3);
		expect(detailed[0].storedVoteCount).toBe(5);
		expect(detailed[0].ratedTagCount).toBe(2);
		expect(detailed[0].distribution.byRouteMedian.map((b) => [b.label, b.count])).toEqual([
			['6+', 0],
			['6+/7-', 1],
			['7-', 1]
		]);
		expect(detailed[0].distribution.byRawVotes.map((b) => [b.label, b.count])).toEqual([
			['6+', 1],
			['7-', 2]
		]);

		// Resetting all active tags leaves voteCount=0, while storedVoteCount remains > 0 (matching reactivateCycle)
		repo.resetTagInActiveCycle(42);
		repo.resetTagInActiveCycle(17);
		const afterFullSingleReset = repo.listCyclesWithStats();
		expect(afterFullSingleReset[0].voteCount).toBe(0);
		expect(afterFullSingleReset[0].storedVoteCount).toBe(5);
	});

	it('purges expired member and admin sessions while keeping active ones intact', () => {
		repo.createMemberSession('active-member', 'm1', 30);
		repo.createAdminSession('active-admin', 60);

		db.prepare(
			"INSERT INTO member_sessions (session_id_hash, member_hash, expires_at) VALUES ('expired-member', 'm2', datetime('now', '-1 day'))"
		).run();
		db.prepare(
			"INSERT INTO admin_sessions (session_id_hash, expires_at) VALUES ('expired-admin', datetime('now', '-5 minutes'))"
		).run();

		const cleaned = repo.cleanupExpiredSessions();
		expect(cleaned.deletedMemberSessions).toBe(1);
		expect(cleaned.deletedAdminSessions).toBe(1);

		expect(repo.getMemberSession('active-member')).not.toBeNull();
		expect(repo.hasValidAdminSession('active-admin')).toBe(true);
		expect(repo.getMemberSession('expired-member')).toBeNull();
		expect(repo.hasValidAdminSession('expired-admin')).toBe(false);
	});
});
