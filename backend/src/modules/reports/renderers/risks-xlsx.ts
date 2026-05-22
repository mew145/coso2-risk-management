import ExcelJS from 'exceljs';
import {
  XLSX_COLORS, styleHeaderRow, applyZebra, applyRiskLevelColor,
  addBannerTitle, addMetadataBlock, addKpiCell, addFooter, formatDateEsBo,
} from './xlsx-styles.js';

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

const LEVEL_BG: Record<RiskLevel, string> = {
  BAJO: XLSX_COLORS.satBg,
  MEDIO: XLSX_COLORS.accBg,
  ALTO: 'FFFED7AA',
  CRITICO: XLSX_COLORS.defBg,
};

const LEVEL_FG: Record<RiskLevel, string> = {
  BAJO: XLSX_COLORS.satFg,
  MEDIO: XLSX_COLORS.accFg,
  ALTO: 'FF9A3412',
  CRITICO: XLSX_COLORS.defFg,
};

const LEVEL_LABEL: Record<RiskLevel, string> = {
  BAJO: 'Bajo', MEDIO: 'Medio', ALTO: 'Alto', CRITICO: 'Crítico',
};

const STATUS_LABELS: Record<string, string> = {
  ABIERTO: 'Abierto',
  EN_MITIGACION: 'En mitigación',
  CERRADO: 'Cerrado',
};

export async function renderRisksXlsx(input: RisksXlsxInput): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Delta Consult';
  wb.company = 'Delta Consult Ltda.';
  wb.title = `Riesgos — ${input.projectName}`;
  wb.subject = 'Auditoría COSO II — Registro de riesgos';
  wb.keywords = 'auditoría, COSO, riesgos, matriz PxI';
  wb.created = new Date();

  buildResumenSheet(wb, input);
  buildRisksSheet(wb, input);
  buildMatrixSheet(wb, input);

  const arrayBuf = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuf as ArrayBuffer);
}

function buildResumenSheet(wb: ExcelJS.Workbook, input: RisksXlsxInput): void {
  const ws = wb.addWorksheet('Resumen', {
    properties: { defaultRowHeight: 18 },
    views: [{ showGridLines: false }],
  });
  ws.columns = [
    { width: 20 }, { width: 20 }, { width: 20 }, { width: 20 }, { width: 20 }, { width: 20 },
  ];

  addBannerTitle(ws, 'Registro de Riesgos', `${input.projectName} · ${input.clientName}`, 6);

  ws.getRow(5).height = 12;
  const metaEnd = addMetadataBlock(ws, 6, [
    ['Cliente', input.clientName],
    ['Proyecto', input.projectName],
    ['Fecha de emisión', formatDateEsBo(input.generatedAt)],
    ['Total de riesgos', String(input.risks.length)],
  ]);

  // KPIs por nivel
  ws.getRow(metaEnd + 1).height = 12;
  const kpiRow = metaEnd + 2;
  const counts: Record<RiskLevel, number> = { BAJO: 0, MEDIO: 0, ALTO: 0, CRITICO: 0 };
  for (const r of input.risks) counts[r.riskLevel]++;
  addKpiCell(ws, kpiRow, 1, 2, String(counts.CRITICO), 'Críticos');
  addKpiCell(ws, kpiRow, 3, 2, String(counts.ALTO), 'Altos');
  addKpiCell(ws, kpiRow, 5, 2, String(counts.MEDIO + counts.BAJO), 'Medios + Bajos');

  // Por estado
  const statusCounts = { ABIERTO: 0, EN_MITIGACION: 0, CERRADO: 0 } as Record<string, number>;
  for (const r of input.risks) statusCounts[r.status] = (statusCounts[r.status] ?? 0) + 1;
  ws.getRow(kpiRow + 1).height = 12;
  const kpiRow2 = kpiRow + 2;
  addKpiCell(ws, kpiRow2, 1, 2, String(statusCounts.ABIERTO ?? 0), 'Abiertos');
  addKpiCell(ws, kpiRow2, 3, 2, String(statusCounts.EN_MITIGACION ?? 0), 'En mitigación');
  addKpiCell(ws, kpiRow2, 5, 2, String(statusCounts.CERRADO ?? 0), 'Cerrados');

  addFooter(ws, kpiRow2 + 2, `Confidencial · Delta Consult · ${formatDateEsBo(input.generatedAt)}`, 6);
}

function buildRisksSheet(wb: ExcelJS.Workbook, input: RisksXlsxInput): void {
  const ws = wb.addWorksheet('Riesgos', {
    views: [{ state: 'frozen', ySplit: 1, showGridLines: false }],
  });
  ws.columns = [
    { header: '#', key: 'idx', width: 5 },
    { header: 'DESCRIPCIÓN', key: 'description', width: 58 },
    { header: 'COMPONENTE', key: 'component', width: 24 },
    { header: 'P', key: 'p', width: 6 },
    { header: 'I', key: 'i', width: 6 },
    { header: 'P×I', key: 'pi', width: 8 },
    { header: 'NIVEL', key: 'level', width: 12 },
    { header: 'CATEGORÍA', key: 'category', width: 18 },
    { header: 'RESPONSABLE', key: 'responsible', width: 22 },
    { header: 'ESTADO', key: 'status', width: 16 },
  ];
  styleHeaderRow(ws.getRow(1));

  const startRow = 2;
  input.risks.forEach((r, i) => {
    ws.addRow({
      idx: i + 1,
      description: r.description,
      component: r.componentName ?? '—',
      p: r.probability,
      i: r.impact,
      pi: r.probability * r.impact,
      level: LEVEL_LABEL[r.riskLevel],
      category: r.category ?? '—',
      responsible: r.responsibleName ?? '—',
      status: STATUS_LABELS[r.status] ?? r.status,
    });
  });
  const endRow = ws.lastRow?.number ?? startRow;
  applyZebra(ws, startRow, endRow);

  // Color condicional por nivel + centrado numéricos
  for (let r = startRow; r <= endRow; r++) {
    const levelCell = ws.getCell(r, 7);
    applyRiskLevelColor(levelCell, input.risks[r - startRow]!.riskLevel);
    // P / I / P×I centrados
    for (const col of [1, 4, 5, 6]) {
      ws.getCell(r, col).alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    }
  }
}

function buildMatrixSheet(wb: ExcelJS.Workbook, input: RisksXlsxInput): void {
  const ws = wb.addWorksheet('Matriz P×I', {
    views: [{ showGridLines: false }],
  });
  ws.columns = [{ width: 18 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }];

  addBannerTitle(ws, 'Matriz de Riesgos 5×5', `${input.projectName} · Probabilidad × Impacto`, 6);

  const matrixStartRow = 6;
  ws.getRow(5).height = 12;

  // Header: impacto eje X
  const headerRow = ws.getRow(matrixStartRow);
  headerRow.getCell(1).value = 'PROB \\ IMP';
  for (let i = 1; i <= 5; i++) headerRow.getCell(1 + i).value = i;
  headerRow.font = { bold: true, color: { argb: XLSX_COLORS.white }, size: 11 };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XLSX_COLORS.navy } };
  headerRow.alignment = { horizontal: 'center', vertical: 'middle' };
  headerRow.height = 28;

  const countByCell = new Map<string, number>();
  for (const c of input.matrix) {
    countByCell.set(`${c.probability}-${c.impact}`, c.count);
  }

  for (let p = 5; p >= 1; p--) {
    const row = ws.getRow(matrixStartRow + (6 - p));
    const labelCell = row.getCell(1);
    labelCell.value = `P=${p}`;
    labelCell.font = { bold: true, color: { argb: XLSX_COLORS.white }, size: 11 };
    labelCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XLSX_COLORS.navy } };
    labelCell.alignment = { horizontal: 'center', vertical: 'middle' };
    row.height = 38;

    for (let i = 1; i <= 5; i++) {
      const cell = row.getCell(1 + i);
      const count = countByCell.get(`${p}-${i}`) ?? 0;
      const cellLevel = levelFromPI(p, i);
      cell.value = count;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LEVEL_BG[cellLevel] } };
      cell.font = { bold: true, color: { argb: LEVEL_FG[cellLevel] }, size: 14 };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = {
        top: { style: 'thin', color: { argb: XLSX_COLORS.border } },
        bottom: { style: 'thin', color: { argb: XLSX_COLORS.border } },
        left: { style: 'thin', color: { argb: XLSX_COLORS.border } },
        right: { style: 'thin', color: { argb: XLSX_COLORS.border } },
      };
    }
  }

  // Leyenda
  const legendStart = matrixStartRow + 8;
  ws.mergeCells(legendStart, 1, legendStart, 6);
  ws.getCell(legendStart, 1).value = 'LEYENDA DE NIVELES';
  ws.getCell(legendStart, 1).font = { bold: true, color: { argb: XLSX_COLORS.navy }, size: 11 };
  ws.getCell(legendStart, 1).alignment = { horizontal: 'left' };

  const levels: RiskLevel[] = ['BAJO', 'MEDIO', 'ALTO', 'CRITICO'];
  for (let i = 0; i < levels.length; i++) {
    const l = levels[i]!;
    const row = ws.getRow(legendStart + 1 + i);
    row.getCell(1).value = LEVEL_LABEL[l];
    row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LEVEL_BG[l] } };
    row.getCell(1).font = { bold: true, color: { argb: LEVEL_FG[l] }, size: 11 };
    row.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(1).border = {
      top: { style: 'thin', color: { argb: XLSX_COLORS.border } },
      bottom: { style: 'thin', color: { argb: XLSX_COLORS.border } },
      left: { style: 'thin', color: { argb: XLSX_COLORS.border } },
      right: { style: 'thin', color: { argb: XLSX_COLORS.border } },
    };
    row.height = 22;
  }

  addFooter(ws, legendStart + 6, `Confidencial · Delta Consult · ${formatDateEsBo(input.generatedAt)}`, 6);
}

function levelFromPI(p: number, i: number): RiskLevel {
  const score = p * i;
  if (score >= 20) return 'CRITICO';
  if (score >= 12) return 'ALTO';
  if (score >= 6) return 'MEDIO';
  return 'BAJO';
}
