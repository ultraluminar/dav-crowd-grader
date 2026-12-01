import { describe, expect, it } from 'vitest';
import { decodeCsvBytes, guessMemberColumns, parseCsv, preHashCsvRows } from './csv.js';
import { DEFAULT_NORMALIZATION_CONFIG } from './member-hash.js';

describe('CSV decoding, parsing, and local pre-hashing', () => {
	it('decodes UTF-8 with BOM and falls back to Windows-1252 for legacy German exports', () => {
		const utf8WithBom = new Uint8Array([
			0xef,
			0xbb,
			0xbf,
			...new TextEncoder().encode('Nachname\nMüller')
		]);
		const decodedUtf8 = decodeCsvBytes(utf8WithBom.buffer);
		expect(decodedUtf8.encoding).toBe('utf-8');
		expect(decodedUtf8.text).toBe('Nachname\nMüller');

		// Windows-1252 byte 0xFC = 'ü', 0xDF = 'ß'
		const win1252 = new Uint8Array([
			0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72, 0x3b, 0x57, 0x65, 0x69, 0xdf
		]);
		const decodedLegacy = decodeCsvBytes(win1252.buffer);
		expect(decodedLegacy.encoding).toBe('windows-1252');
		expect(decodedLegacy.text).toBe('Müller;Weiß');
	});

	it('auto-detects German semicolon CSV and handles quoted cells', () => {
		const csv =
			'Mitgliedsnummer;Vorname;Nachname\r\n"123-00-001234";Max;"Müller-Weiß"\r\n123-00-005678;Anna;Schmidt\r\n';
		const parsed = parseCsv(csv);
		expect(parsed.delimiter).toBe(';');
		expect(parsed.headers).toEqual(['Mitgliedsnummer', 'Vorname', 'Nachname']);
		expect(parsed.rows).toEqual([
			['123-00-001234', 'Max', 'Müller-Weiß'],
			['123-00-005678', 'Anna', 'Schmidt']
		]);

		const guess = guessMemberColumns(parsed.headers);
		expect(guess.numberColumnIndex).toBe(0);
		expect(guess.lastNameColumnIndex).toBe(2);
	});

	it('distinguishes exact duplicates, normalization collisions, and skipped rows', async () => {
		const rows = [
			['123-00-001234', 'Müller'],
			['123-00-001234', 'Müller'], // exact duplicate
			['123-01-001234', 'Mueller'], // normalization collision (different raw input -> same normalized hash!)
			['', 'Schmidt'], // invalid number
			['123-00-009999', ''], // invalid lastname
			['', ''], // empty row
			['123-00-007777', 'Weber']
		];

		const summary = await preHashCsvRows(rows, 0, 1, DEFAULT_NORMALIZATION_CONFIG);
		expect(summary.totalDataRows).toBe(7);
		expect(summary.validRowCount).toBe(4);
		expect(summary.uniqueHashCount).toBe(2);
		expect(summary.exactDuplicateCount).toBe(1);
		expect(summary.normalizationCollisionCount).toBe(1);
		expect(summary.skippedRows).toEqual([
			{ rowNumber: 5, reason: 'invalid_number' },
			{ rowNumber: 6, reason: 'invalid_lastname' },
			{ rowNumber: 7, reason: 'empty_row' }
		]);
		expect(summary.preHashes).toHaveLength(2);
	});
});
