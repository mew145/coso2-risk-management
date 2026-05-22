/**
 * Tokens + helpers compartidos para exports XLSX profesionales.
 * Match con la paleta corporativa Delta Consult.
 */
import ExcelJS from 'exceljs';

// ARGB hex (Excel exige FF + 6 hex para opacidad full)
export const XLSX_COLORS = {
  navy: 'FF0F2440',
  navyMid: 'FF1B3A5C',
  navyLight: 'FF2A5384',
  gold: 'FFE8A838',
  goldSoft: 'FFF5C668',
  white: 'FFFFFFFF',
  text: 'FF1F2937',
  muted: 'FF6B7280',
  border: 'FFE5E7EB',
  bgAlt: 'FFF8FAFC',
  bgGold: 'FFFFF7E6',
  // Linguistic
  defBg: 'FFFEE2E2', defFg: 'FFB91C1C',
  accBg: 'FFFEF3C7', accFg: 'FF92400E',
  satBg: 'FFD1FAE5', satFg: 'FF065F46',
  // Risk
  riskBajo: 'FFD1FAE5',
  riskMedio: 'FFFEF3C7',
  riskAlto: 'FFFED7AA',
  riskCritico: 'FFFEE2E2',
} as const;

const BORDER_THIN: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: XLSX_COLORS.border } },
  left: { style: 'thin', color: { argb: XLSX_COLORS.border } },
  bottom: { style: 'thin', color: { argb: XLSX_COLORS.border } },
  right: { style: 'thin', color: { argb: XLSX_COLORS.border } },
};

/**
 * Header navy con texto blanco bold, altura 28.
 */
export function styleHeaderRow(row: ExcelJS.Row): void {
  row.font = { bold: true, color: { argb: XLSX_COLORS.white }, size: 10, name: 'Calibri' };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XLSX_COLORS.navy } };
  row.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  row.height = 28;
  row.eachCell((cell) => { cell.border = BORDER_THIN; });
}

/**
 * Zebra striping helper — aplica bg alternativo a filas pares.
 */
export function applyZebra(ws: ExcelJS.Worksheet, startRow: number, endRow: number): void {
  for (let r = startRow; r <= endRow; r++) {
    const row = ws.getRow(r);
    if ((r - startRow) % 2 === 1) {
      row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XLSX_COLORS.bgAlt } };
    }
    row.alignment = { vertical: 'top', wrapText: true };
    row.font = { name: 'Calibri', size: 10, color: { argb: XLSX_COLORS.text } };
    row.eachCell((cell) => {
      cell.border = BORDER_THIN;
    });
  }
}

/**
 * Color condicional para respuestas SI/NO/NA.
 */
export function applyAnswerColor(cell: ExcelJS.Cell, answer: string | null | undefined): void {
  if (!answer) return;
  const map: Record<string, { bg: string; fg: string }> = {
    SI: { bg: XLSX_COLORS.satBg, fg: XLSX_COLORS.satFg },
    NO: { bg: XLSX_COLORS.defBg, fg: XLSX_COLORS.defFg },
    NA: { bg: XLSX_COLORS.bgAlt, fg: XLSX_COLORS.muted },
  };
  const c = map[answer];
  if (!c) return;
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: c.bg } };
  cell.font = { bold: true, color: { argb: c.fg }, size: 10, name: 'Calibri' };
  cell.alignment = { vertical: 'middle', horizontal: 'center' };
}

/**
 * Color condicional para risk level.
 */
export function applyRiskLevelColor(cell: ExcelJS.Cell, level: string): void {
  const map: Record<string, { bg: string; fg: string }> = {
    BAJO: { bg: XLSX_COLORS.satBg, fg: XLSX_COLORS.satFg },
    MEDIO: { bg: XLSX_COLORS.accBg, fg: XLSX_COLORS.accFg },
    ALTO: { bg: 'FFFED7AA', fg: 'FF9A3412' },
    CRITICO: { bg: XLSX_COLORS.defBg, fg: XLSX_COLORS.defFg },
  };
  const c = map[level];
  if (!c) return;
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: c.bg } };
  cell.font = { bold: true, color: { argb: c.fg }, size: 10, name: 'Calibri' };
  cell.alignment = { vertical: 'middle', horizontal: 'center' };
}

/**
 * Banner navy ancho (logo + título) que ocupa primera fila merged.
 * Útil para hoja "Resumen" o cabecera de reportes.
 */
export function addBannerTitle(ws: ExcelJS.Worksheet, title: string, subtitle: string, colSpan = 6): void {
  // Logo "row" (mock-up: usa texto bold "DELTA CONSULT" con bg navy)
  ws.mergeCells(1, 1, 1, colSpan);
  const logoCell = ws.getCell(1, 1);
  logoCell.value = 'DELTA CONSULT';
  logoCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: XLSX_COLORS.gold } };
  logoCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XLSX_COLORS.navy } };
  logoCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 24;

  // Title row
  ws.mergeCells(2, 1, 2, colSpan);
  const titleCell = ws.getCell(2, 1);
  titleCell.value = title;
  titleCell.font = { name: 'Calibri', size: 22, bold: true, color: { argb: XLSX_COLORS.white } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XLSX_COLORS.navy } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(2).height = 40;

  // Subtitle
  ws.mergeCells(3, 1, 3, colSpan);
  const subCell = ws.getCell(3, 1);
  subCell.value = subtitle;
  subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FFCDD6E3' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XLSX_COLORS.navyLight } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(3).height = 22;

  // Gold accent line (row 4)
  ws.mergeCells(4, 1, 4, colSpan);
  ws.getCell(4, 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XLSX_COLORS.gold } };
  ws.getRow(4).height = 4;
}

/**
 * Bloque de metadata clave-valor en formato tabla.
 */
export function addMetadataBlock(ws: ExcelJS.Worksheet, startRow: number, items: Array<[string, string]>): number {
  let r = startRow;
  for (const [k, v] of items) {
    const labelCell = ws.getCell(r, 1);
    labelCell.value = k.toUpperCase();
    labelCell.font = { bold: true, color: { argb: XLSX_COLORS.muted }, size: 9, name: 'Calibri' };
    labelCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    labelCell.border = { bottom: { style: 'thin', color: { argb: XLSX_COLORS.border } } };

    ws.mergeCells(r, 2, r, 6);
    const valCell = ws.getCell(r, 2);
    valCell.value = v;
    valCell.font = { name: 'Calibri', size: 11, color: { argb: XLSX_COLORS.text } };
    valCell.alignment = { vertical: 'middle', horizontal: 'left' };
    valCell.border = { bottom: { style: 'thin', color: { argb: XLSX_COLORS.border } } };
    ws.getRow(r).height = 22;
    r++;
  }
  return r;
}

/**
 * KPI tile en celda merged: número grande + label.
 */
export function addKpiCell(ws: ExcelJS.Worksheet, row: number, col: number, colSpan: number, value: string, label: string): void {
  ws.mergeCells(row, col, row, col + colSpan - 1);
  const cell = ws.getCell(row, col);
  cell.value = { richText: [
    { text: `${value}\n`, font: { name: 'Calibri', size: 24, bold: true, color: { argb: XLSX_COLORS.navy } } },
    { text: label.toUpperCase(), font: { name: 'Calibri', size: 9, color: { argb: XLSX_COLORS.muted } } },
  ] };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XLSX_COLORS.bgAlt } };
  cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  cell.border = BORDER_THIN;
  ws.getRow(row).height = 60;
}

/**
 * Footer informativo (última fila con disclaimer + paginación).
 */
export function addFooter(ws: ExcelJS.Worksheet, row: number, text: string, colSpan = 6): void {
  ws.mergeCells(row, 1, row, colSpan);
  const cell = ws.getCell(row, 1);
  cell.value = text;
  cell.font = { name: 'Calibri', size: 8, italic: true, color: { argb: XLSX_COLORS.muted } };
  cell.alignment = { vertical: 'middle', horizontal: 'center' };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XLSX_COLORS.bgAlt } };
  ws.getRow(row).height = 20;
}

export function formatDateEsBo(d: Date): string {
  return d.toLocaleDateString('es-BO', { day: '2-digit', month: 'long', year: 'numeric' });
}
