import QRCode from 'qrcode';

export type QrPresetId = 'cut-35x45' | 'cut-40x40' | 'avery-45x25' | 'avery-48x25' | 'avery-38x21';

export interface QrPrintPreset {
	id: QrPresetId;
	name: string;
	category: 'cut' | 'label';
	description: string;
	widthMm: number;
	heightMm: number;
	cols: number;
	rows: number;
	marginTopMm: number;
	marginLeftMm: number;
	colGapMm: number;
	rowGapMm: number;
	orientation: 'vertical' | 'horizontal';
	qrSizeMm: number;
	showCutMarks: boolean;
}

/**
 * Calibrated A4 (210 x 297 mm) print presets for both self-cut/laminated stickers
 * and standard German Avery-Zweckform adhesive sheet formats.
 */
export const QR_PRINT_PRESETS: readonly QrPrintPreset[] = [
	{
		id: 'cut-35x45',
		name: 'Zuschnitt 35 × 45 mm (Empfohlen)',
		category: 'cut',
		description: 'Hochformat zum Ausschneiden & Laminieren (25 Sticker / A4-Seite, Schnittmarken)',
		widthMm: 35,
		heightMm: 45,
		cols: 5,
		rows: 5,
		marginTopMm: 22,
		marginLeftMm: 13.5,
		colGapMm: 2,
		rowGapMm: 2,
		orientation: 'vertical',
		qrSizeMm: 29,
		showCutMarks: true
	},
	{
		id: 'cut-40x40',
		name: 'Zuschnitt 40 × 40 mm (Quadratisch)',
		category: 'cut',
		description: 'Quadratisch zum Ausschneiden & Laminieren (24 Sticker / A4-Seite, Schnittmarken)',
		widthMm: 40,
		heightMm: 40,
		cols: 4,
		rows: 6,
		marginTopMm: 23.5,
		marginLeftMm: 22,
		colGapMm: 2,
		rowGapMm: 2,
		orientation: 'vertical',
		qrSizeMm: 26,
		showCutMarks: true
	},
	{
		id: 'avery-45x25',
		name: 'Etiketten 45,7 × 25,4 mm (40er A4)',
		category: 'label',
		description: 'Avery Zweckform 3657 / L4736 (4 × 10 Querformat, ideal für wetterfeste Folie)',
		widthMm: 45.7,
		heightMm: 25.4,
		cols: 4,
		rows: 10,
		marginTopMm: 21.5,
		marginLeftMm: 9.75,
		colGapMm: 2.5,
		rowGapMm: 0,
		orientation: 'horizontal',
		qrSizeMm: 21,
		showCutMarks: false
	},
	{
		id: 'avery-48x25',
		name: 'Etiketten 48,5 × 25,4 mm (44er A4)',
		category: 'label',
		description: 'Avery Zweckform 3658 / 3475 (4 × 11 Querformat, randlos aneinander)',
		widthMm: 48.5,
		heightMm: 25.4,
		cols: 4,
		rows: 11,
		marginTopMm: 8.8,
		marginLeftMm: 8,
		colGapMm: 0,
		rowGapMm: 0,
		orientation: 'horizontal',
		qrSizeMm: 21,
		showCutMarks: false
	},
	{
		id: 'avery-38x21',
		name: 'Etiketten 38,1 × 21,2 mm (65er A4)',
		category: 'label',
		description: 'Avery Zweckform L4732 / 3666 (5 × 13 Kompakt-Querformat für kleine Schilder)',
		widthMm: 38.1,
		heightMm: 21.2,
		cols: 5,
		rows: 13,
		marginTopMm: 10.7,
		marginLeftMm: 4.75,
		colGapMm: 2.5,
		rowGapMm: 0,
		orientation: 'horizontal',
		qrSizeMm: 17.5,
		showCutMarks: false
	}
] as const;

export const DEFAULT_QR_PRESET_ID: QrPresetId = 'cut-35x45';
export const MAX_QR_PRINT_BATCH = 250;
export const MAX_QR_BASE_URL_LENGTH = 200;

export function getQrPreset(id: string | null | undefined): QrPrintPreset {
	const match = QR_PRINT_PRESETS.find((preset) => preset.id === id);
	return match ?? QR_PRINT_PRESETS[0];
}

/**
 * Formats a tag ID for human-readable printing on climbing route tags:
 *   1 -> "#01", 9 -> "#09", 42 -> "#42", 120 -> "#120"
 */
export function formatTagDisplayNumber(tagId: number): string {
	return `#${tagId < 10 ? `0${tagId}` : String(tagId)}`;
}

/**
 * Builds the shortest canonical route URL to minimize QR code module density.
 */
export function buildTagUrl(baseUrl: string, tagId: number): string {
	const cleanBase = baseUrl.trim().replace(/\/+$/, '');
	return `${cleanBase}/r/${tagId}`;
}

export interface QrMatrixRun {
	row: number;
	col: number;
	length: number;
}

export interface QrMatrixData {
	moduleCount: number;
	quietZone: number;
	viewBoxSize: number;
	runs: QrMatrixRun[];
}

export interface QrSvgData {
	moduleCount: number;
	quietZone: number;
	viewBoxSize: number;
	pathData: string;
}

/**
 * Generates horizontal dark-module runs for a QR code using Error Correction Level H
 * (30% damage tolerance), shared by SVG and vector PDF renderers.
 */
export function generateQrMatrix(text: string, quietZone: number = 3): QrMatrixData {
	const qr = QRCode.create(text, { errorCorrectionLevel: 'H' });
	const size = qr.modules.size;
	const data = qr.modules.data;

	const runs: QrMatrixRun[] = [];
	for (let row = 0; row < size; row++) {
		let col = 0;
		while (col < size) {
			if (data[row * size + col]) {
				const startCol = col;
				while (col < size && data[row * size + col]) {
					col++;
				}
				runs.push({ row, col: startCol, length: col - startCol });
			} else {
				col++;
			}
		}
	}

	return {
		moduleCount: size,
		quietZone,
		viewBoxSize: size + quietZone * 2,
		runs
	};
}

/**
 * Generates a crisp vector SVG path for a QR code using Error Correction Level H (30% damage tolerance),
 * ideal for gym route tags exposed to chalk, shoes, and scratches.
 */
export function generateQrSvgPath(text: string, quietZone: number = 3): QrSvgData {
	const matrix = generateQrMatrix(text, quietZone);
	const pathData = matrix.runs
		.map(
			(run) =>
				`M${run.col + matrix.quietZone} ${run.row + matrix.quietZone}h${run.length}v1h-${run.length}z`
		)
		.join('');

	return {
		moduleCount: matrix.moduleCount,
		quietZone: matrix.quietZone,
		viewBoxSize: matrix.viewBoxSize,
		pathData
	};
}

export interface QrStickerSlot {
	tagId: number | null;
}

/**
 * Splits a tag range [from..to] with optional skipped leading slots (for partially used label sheets)
 * into exact A4 pages of `perPage` slots each.
 */
export function paginateQrStickers(
	from: number,
	to: number,
	perPage: number,
	skipLabels: number = 0
): QrStickerSlot[][] {
	if (from > to || perPage <= 0) return [];
	const safeSkip = Math.max(0, Math.min(perPage - 1, Math.floor(skipLabels)));

	const slots: QrStickerSlot[] = [];
	for (let i = 0; i < safeSkip; i++) {
		slots.push({ tagId: null });
	}
	for (let tagId = from; tagId <= to; tagId++) {
		slots.push({ tagId });
	}

	const pages: QrStickerSlot[][] = [];
	for (let i = 0; i < slots.length; i += perPage) {
		pages.push(slots.slice(i, i + perPage));
	}
	return pages;
}
