import ExcelJS from 'exceljs';

type RiskLevel = 'BAJO' | 'MEDIO' | 'ALTO' | 'CRITICO';
type RiskStatus = 'ABIERTO' | 'EN_MITIGACION' | 'CERRADO';

interface RiskRow {
  id: string;
  description: string;
  componentName: string | null;
  probability: number;
  impact: number;
  riskLevel: RiskLevel;
  category: string | null;
  responsibleName: string | null;
  status: RiskStatus | string;
}

interface MatrixCell {
  probability: number;
  impact: number;
  riskLevel: RiskLevel;
  count: number;
}

export interface RisksXlsxInput {
  projectName: string;
  clientName: string;
  generatedAt: Date;
  risks: RiskRow[];
  matrix: MatrixCell[];
}

const NAVY = 'FF1B3A5C';

const LEVEL_BG: Record<RiskLevel, string> = {
  BAJO: 'FFD1FAE5',
  MEDIO: 'FFFEF3C7',
  ALTO: 'FFFED7AA',
  CRITICO: 'FFFCA5A5',
};

const LEVEL_FG: Record<RiskLevel, string> = {
  BAJO: 'FF065F46',
  MEDIO: 'FF92400E',
  ALTO: 'FF9A3412',
  CRITICO: 'FF7F1D1D',
};

const STATUS_LABELS: Record<string, string> = {
  ABIERTO: 'Abierto',
  EN_MITIGACION: 'En mitigación',
  CERRADO: 'Cerrado',
};

export async function renderRisksXlsx(input: RisksXlsxInput): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Delta Consult';
  wb.created = new Date();

  buildRisksSheet(wb, input);
  buildMatrixSheet(wb, input);
  buildSummarySheet(wb, input);

  const arrayBuf = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuf as ArrayBuffer);
}

function buildRisksSheet(wb: ExcelJS.Workbook, input: RisksXlsxInput): void {
  const ws = wb.addWorksheet('Riesgos', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  ws.columns = [
    { header: '#', key: 'idx', width: 5 },
    { header: 'Descripción', key: 'description', width: 60 },
    { header: 'Componente', key: 'component', width: 26 },
    { header: 'P', key: 'p', width: 6 },
    { header: 'I', key: 'i', width: 6 },
    { header: 'P×I', key: 'pi', width: 8 },
    { header: 'Nivel', key: 'level', width: 12 },
    { header: 'Categoría', key: 'category', width: 18 },
    { header: 'Responsable', key: 'responsible', width: 22 },
    { header: 'Estado', key: 'status', width: 16 },
  ];
  styleHeader(ws.getRow(1));

  input.risks.forEach((r, i) => {
    const row = ws.addRow({
      idx: i + 1,
      description: r.description,
      component: r.componentName ?? '',
      p: r.probability,
      i: r.impact,
      pi: r.probability * r.impact,
      level: r.riskLevel,
      category: r.category ?? '',
      responsible: r.responsibleName ?? '',
      status: STATUS_LABELS[r.status] ?? r.status,
    });
    const levelCell = row.getCell('level');
    levelCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LEVEL_BG[r.riskLevel] } };
    levelCell.font = { bold: true, color: { argb: LEVEL_FG[r.riskLevel] } };
    levelCell.alignment = { horizontal: 'center', vertical: 'middle' };
    row.alignment = { vertical: 'top', wrapText: true };
  });
}

function buildMatrixSheet(wb: ExcelJS.Workbook, input: RisksXlsxInput): void {
  const ws = wb.addWorksheet('Matriz P×I');
  ws.columns = [{ width: 18 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }];

  ws.getCell('A1').value = `Matriz 5×5 — ${input.projectName}`;
  ws.getCell('A1').font = { bold: true, size: 14, color: { argb: NAVY } };
  ws.mergeCells('A1:F1');

  const headerRow = ws.getRow(3);
  headerRow.getCell(1).value = 'Probabilidad \\ Impacto';
  for (let i = 1; i <= 5; i++) headerRow.getCell(1 + i).value = i;
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  headerRow.alignment = { horizontal: 'center', vertical: 'middle' };
  headerRow.height = 22;

  const countByCell = new Map<string, { count: number; level: RiskLevel }>();
  for (const c of input.matrix) {
    countByCell.set(`${c.probability}-${c.impact}`, { count: c.count, level: c.riskLevel });
  }

  for (let p = 5; p >= 1; p--) {
    const row = ws.getRow(3 + (6 - p));
    const labelCell = row.getCell(1);
    labelCell.value = `P=${p}`;
    labelCell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    labelCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
    labelCell.alignment = { horizontal: 'center', vertical: 'middle' };
    row.height = 32;

    for (let i = 1; i <= 5; i++) {
      const cell = row.getCell(1 + i);
      const found = countByCell.get(`${p}-${i}`);
      const cellLevel = levelFromPI(p, i);
      cell.value = found ? found.count : 0;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LEVEL_BG[cellLevel] } };
      cell.font = { bold: true, color: { argb: LEVEL_FG[cellLevel] } };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE5E7EB' } },
        bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
        left: { style: 'thin', color: { argb: 'FFE5E7EB' } },
        right: { style: 'thin', color: { argb: 'FFE5E7EB' } },
      };
    }
  }

  const legendStart = 11;
  ws.getCell(`A${legendStart}`).value = 'Leyenda';
  ws.getCell(`A${legendStart}`).font = { bold: true, color: { argb: NAVY } };
  const levels: RiskLevel[] = ['BAJO', 'MEDIO', 'ALTO', 'CRITICO'];
  levels.forEach((l, idx) => {
    const row = ws.getRow(legendStart + 1 + idx);
    row.getCell(1).value = l;
    row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LEVEL_BG[l] } };
    row.getCell(1).font = { bold: true, color: { argb: LEVEL_FG[l] } };
    row.getCell(1).alignment = { horizontal: 'center' };
  });
}

function buildSummarySheet(wb: ExcelJS.Workbook, input: RisksXlsxInput): void {
  const ws = wb.addWorksheet('Resumen');
  ws.columns = [
    { header: 'Nivel', key: 'level', width: 14 },
    { header: 'Cantidad', key: 'count', width: 12 },
  ];
  styleHeader(ws.getRow(1));

  const counts: Record<RiskLevel, number> = { BAJO: 0, MEDIO: 0, ALTO: 0, CRITICO: 0 };
  for (const r of input.risks) counts[r.riskLevel]++;

  const levels: RiskLevel[] = ['BAJO', 'MEDIO', 'ALTO', 'CRITICO'];
  for (const l of levels) {
    const row = ws.addRow({ level: l, count: counts[l] });
    const levelCell = row.getCell('level');
    levelCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LEVEL_BG[l] } };
    levelCell.font = { bold: true, color: { argb: LEVEL_FG[l] } };
    levelCell.alignment = { horizontal: 'center' };
  }

  ws.addRow({});
  const totalRow = ws.addRow({ level: 'TOTAL', count: input.risks.length });
  totalRow.font = { bold: true };
}

function levelFromPI(p: number, i: number): RiskLevel {
  const score = p * i;
  if (score >= 20) return 'CRITICO';
  if (score >= 12) return 'ALTO';
  if (score >= 6) return 'MEDIO';
  return 'BAJO';
}

function styleHeader(row: ExcelJS.Row): void {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  row.alignment = { vertical: 'middle', horizontal: 'left' };
  row.height = 22;
}
