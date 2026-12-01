import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type Database from 'better-sqlite3';
import { openDatabase } from './index.js';
import { CrowdGraderRepository, DuplicateCycleLabelError } from './repository.js';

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
});
