import {
	computePreHash,
	normalizeLastName,
	normalizeMemberNumber,
	type MemberNormalizationConfig
} from './member-hash.js';

export type CsvDelimiter = ';' | ',' | '\t';

export interface ParsedCsv {
	delimiter: CsvDelimiter;
	headers: string[];
	rows: string[][];
}

export interface SkippedCsvRow {
	/** 1-based line number in the CSV file (header is line 1) */
	rowNumber: number;
	reason: 'empty_row' | 'invalid_number' | 'invalid_lastname';
}

export interface CsvPreHashSummary {
	preHashes: string[];
	totalDataRows: number;
	validRowCount: number;
	uniqueHashCount: number;
	exactDuplicateCount: number;
	normalizationCollisionCount: number;
	skippedRows: SkippedCsvRow[];
}

/**
 * Decodes raw CSV bytes preferring strict UTF-8 (stripping BOM) and falling back
 * to Windows-1252 for legacy German Excel / DAV-MV exports with umlauts.
 */
export function decodeCsvBytes(buffer: ArrayBuffer): {
	text: string;
	encoding: 'utf-8' | 'windows-1252';
} {
	const bytes = new Uint8Array(buffer);
	try {
		const decoder = new TextDecoder('utf-8', { fatal: true });
		const decoded = decoder.decode(bytes);
		return {
			text: decoded.replace(/^\uFEFF/, ''),
			encoding: 'utf-8'
		};
	} catch {
		const fallback = new TextDecoder('windows-1252');
		return {
			text: fallback.decode(bytes),
			encoding: 'windows-1252'
		};
	}
}

function countUnquotedOccurrences(line: string, char: string): number {
	let inQuotes = false;
	let count = 0;
	for (let i = 0; i < line.length; i++) {
		const ch = line[i];
		if (ch === '"') {
			if (inQuotes && line[i + 1] === '"') {
				i++;
			} else {
				inQuotes = !inQuotes;
			}
		} else if (!inQuotes && ch === char) {
			count++;
		}
	}
	return count;
}

export function detectDelimiter(text: string): CsvDelimiter {
	const sampleLines = text
		.split(/\r?\n/)
		.map((l) => l.trim())
		.filter((l) => l.length > 0)
		.slice(0, 5);

	const candidates: CsvDelimiter[] = [';', ',', '\t'];
	let best: CsvDelimiter = ';';
	let bestScore = -1;

	for (const candidate of candidates) {
		const score = sampleLines.reduce(
			(sum, line) => sum + countUnquotedOccurrences(line, candidate),
			0
		);
		if (score > bestScore) {
			bestScore = score;
			best = candidate;
		}
	}

	return best;
}

/**
 * RFC-4180 compliant CSV parser supporting semicolon, comma, and tab delimiters.
 */
export function parseCsv(text: string, explicitDelimiter?: CsvDelimiter): ParsedCsv {
	const cleanText = text.replace(/^\uFEFF/, '');
	const delimiter = explicitDelimiter ?? detectDelimiter(cleanText);

	const allRows: string[][] = [];
	let currentRow: string[] = [];
	let currentField = '';
	let inQuotes = false;

	for (let i = 0; i < cleanText.length; i++) {
		const ch = cleanText[i];

		if (inQuotes) {
			if (ch === '"') {
				if (cleanText[i + 1] === '"') {
					currentField += '"';
					i++;
				} else {
					inQuotes = false;
				}
			} else {
				currentField += ch;
			}
		} else if (ch === '"' && currentField.length === 0) {
			inQuotes = true;
		} else if (ch === delimiter) {
			currentRow.push(currentField.trim());
			currentField = '';
		} else if (ch === '\r') {
			if (cleanText[i + 1] === '\n') {
				i++;
			}
			currentRow.push(currentField.trim());
			allRows.push(currentRow);
			currentRow = [];
			currentField = '';
		} else if (ch === '\n') {
			currentRow.push(currentField.trim());
			allRows.push(currentRow);
			currentRow = [];
			currentField = '';
		} else {
			currentField += ch;
		}
	}

	if (currentField.length > 0 || currentRow.length > 0) {
		currentRow.push(currentField.trim());
		allRows.push(currentRow);
	}

	// Remove trailing completely empty rows
	while (allRows.length > 0 && allRows[allRows.length - 1].every((cell) => cell === '')) {
		allRows.pop();
	}

	if (allRows.length === 0) {
		return { delimiter, headers: [], rows: [] };
	}

	const [headers, ...rows] = allRows;
	return { delimiter, headers, rows };
}

/**
 * Heuristically detects likely membership-number and last-name column indices from German/English headers.
 */
export function guessMemberColumns(headers: readonly string[]): {
	numberColumnIndex: number;
	lastNameColumnIndex: number;
} {
	const normalized = headers.map((h) => h.trim().toLocaleLowerCase('de-DE'));

	const numberMatchers = [
		/mitglieds?nr|mitglieds?nummer/,
		/mitgl.*nr|mitgl.*num/,
		/member.*(id|num|no)/,
		/^nr\.?$|^nummer$|^id$/
	];

	const lastNameMatchers = [
		/^nachname$|^familienname$|^zuname$/,
		/nachname|familienname|last.?name|surname/,
		/^name$/
	];

	let numberColumnIndex = -1;
	for (const pattern of numberMatchers) {
		const idx = normalized.findIndex((h) => pattern.test(h));
		if (idx !== -1) {
			numberColumnIndex = idx;
			break;
		}
	}

	let lastNameColumnIndex = -1;
	for (const pattern of lastNameMatchers) {
		const idx = normalized.findIndex((h, i) => i !== numberColumnIndex && pattern.test(h));
		if (idx !== -1) {
			lastNameColumnIndex = idx;
			break;
		}
	}

	if (numberColumnIndex === -1 && headers.length > 0) {
		numberColumnIndex = 0;
	}
	if (lastNameColumnIndex === -1 && headers.length > 1) {
		lastNameColumnIndex = numberColumnIndex === 0 ? 1 : 0;
	}

	return { numberColumnIndex, lastNameColumnIndex };
}

/**
 * Normalizes and pre-hashes CSV rows locally in the admin browser.
 * Distinguishes exact duplicate rows from normalization collisions (different raw entries mapping to the same hash).
 */
export async function preHashCsvRows(
	rows: readonly string[][],
	numberColumnIndex: number,
	lastNameColumnIndex: number,
	config: MemberNormalizationConfig
): Promise<CsvPreHashSummary> {
	const seenHashes = new Map<string, string>();
	const skippedRows: SkippedCsvRow[] = [];
	let validRowCount = 0;
	let exactDuplicateCount = 0;
	let normalizationCollisionCount = 0;

	for (let i = 0; i < rows.length; i++) {
		const row = rows[i];
		const rowNumber = i + 2; // Line 1 is header

		if (row.every((cell) => cell.trim() === '')) {
			skippedRows.push({ rowNumber, reason: 'empty_row' });
			continue;
		}

		const rawNumber = row[numberColumnIndex] ?? '';
		const rawLastName = row[lastNameColumnIndex] ?? '';

		const normalizedNumber = normalizeMemberNumber(rawNumber, config);
		if (!normalizedNumber) {
			skippedRows.push({ rowNumber, reason: 'invalid_number' });
			continue;
		}

		const normalizedLastName = normalizeLastName(rawLastName);
		if (!normalizedLastName) {
			skippedRows.push({ rowNumber, reason: 'invalid_lastname' });
			continue;
		}

		const preHash = await computePreHash(normalizedNumber, normalizedLastName);
		validRowCount++;

		const rawFingerprint = `${rawNumber.trim().toLocaleLowerCase('de-DE')}\u0000${rawLastName.trim().toLocaleLowerCase('de-DE')}`;
		const existingFingerprint = seenHashes.get(preHash);

		if (existingFingerprint === undefined) {
			seenHashes.set(preHash, rawFingerprint);
		} else if (existingFingerprint === rawFingerprint) {
			exactDuplicateCount++;
		} else {
			normalizationCollisionCount++;
		}
	}

	return {
		preHashes: Array.from(seenHashes.keys()),
		totalDataRows: rows.length,
		validRowCount,
		uniqueHashCount: seenHashes.size,
		exactDuplicateCount,
		normalizationCollisionCount,
		skippedRows
	};
}
