import { describe, expect, it } from 'vitest';
import {
	buildPreHashFromRaw,
	computePreHash,
	isValidPreHash,
	normalizeLastName,
	normalizeMemberNumber
} from './member-hash.js';

describe('DAV member number normalization', () => {
	it('normalizes full DAV numbers and trailing digits to identical canonical form', () => {
		const cfg = { mode: 'last_segment' as const, digits: 6 };
		expect(normalizeMemberNumber('123-00-004512', cfg)).toBe('4512');
		expect(normalizeMemberNumber('123/00/004512', cfg)).toBe('4512');
		expect(normalizeMemberNumber('123 00 004512', cfg)).toBe('4512');
		expect(normalizeMemberNumber('004512', cfg)).toBe('4512');
		expect(normalizeMemberNumber('4512', cfg)).toBe('4512');
		expect(normalizeMemberNumber('12300004512', cfg)).toBe('4512');
	});

	it('supports last_digits mode across separators', () => {
		const cfg = { mode: 'last_digits' as const, digits: 5 };
		expect(normalizeMemberNumber('123-00-004512', cfg)).toBe('4512');
		expect(normalizeMemberNumber('123-00-123456', cfg)).toBe('23456');
	});

	it('handles zero-only and invalid numbers cleanly', () => {
		expect(normalizeMemberNumber('0000')).toBe('0');
		expect(normalizeMemberNumber('   ')).toBeNull();
		expect(normalizeMemberNumber('abc-def')).toBeNull();
	});
});

describe('German surname normalization', () => {
	it('normalizes umlauts, ß, case, diacritics, hyphens, and spaces identically', () => {
		expect(normalizeLastName('Müller')).toBe('mueller');
		expect(normalizeLastName('Mueller')).toBe('mueller');
		expect(normalizeLastName('MÜLLER')).toBe('mueller');
		expect(normalizeLastName('Weiß')).toBe('weiss');
		expect(normalizeLastName('Weiss')).toBe('weiss');
		expect(normalizeLastName('WEISS')).toBe('weiss');
		expect(normalizeLastName('Böck')).toBe('boeck');
		expect(normalizeLastName('Meier-Schmidt')).toBe('meierschmidt');
		expect(normalizeLastName('Meier Schmidt')).toBe('meierschmidt');
		expect(normalizeLastName('von der Heide')).toBe('vonderheide');
		expect(normalizeLastName('André')).toBe('andre');
		expect(normalizeLastName('Łukasz')).toBe('lukasz');
		expect(normalizeLastName("O'Connor")).toBe('oconnor');
	});

	it('rejects empty or non-letter surnames', () => {
		expect(normalizeLastName('')).toBeNull();
		expect(normalizeLastName('   ---  ')).toBeNull();
		expect(normalizeLastName('12345')).toBeNull();
	});
});

describe('SHA-256 pre-hash computation', () => {
	it('produces identical 64-char hex hashes for equivalent raw inputs', async () => {
		const a = await buildPreHashFromRaw('123-00-004512', 'Müller-Weiß');
		const b = await buildPreHashFromRaw('4512', 'mueller weiss');

		expect(a.ok).toBe(true);
		expect(b.ok).toBe(true);
		if (a.ok && b.ok) {
			expect(a.preHash).toBe(b.preHash);
			expect(isValidPreHash(a.preHash)).toBe(true);
		}
	});

	it('produces distinct hashes for different members', async () => {
		const h1 = await computePreHash('4512', 'mueller');
		const h2 = await computePreHash('4513', 'mueller');
		expect(h1).not.toBe(h2);
	});

	it('validates hex sha-256 format strictly', () => {
		expect(isValidPreHash('a'.repeat(64))).toBe(true);
		expect(isValidPreHash('A'.repeat(64))).toBe(false);
		expect(isValidPreHash('a'.repeat(63))).toBe(false);
		expect(isValidPreHash(null)).toBe(false);
	});
});
