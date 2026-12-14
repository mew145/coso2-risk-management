import ExcelJS from 'exceljs';
import {
  XLSX_COLORS, styleHeaderRow, applyZebra, applyAnswerColor,
  addBannerTitle, addMetadataBlock, addKpiCell, addFooter, formatDateEsBo,
} from './xlsx-styles.js';

interface Response {
  id: string;
  designAnswer: string | null;
  complianceScore: number | null;
  workPaperRef: string | null;
  workPaperRefDesign?: string | null;
  naJustification?: string | null;
  doneBy: string | null;
  subChecks: Record<string, boolean>;
}

interface Question {
  id: string;
  text: string;
  orderIndex: number;
  subQuestions: Array<{ id: string; text: string; orderIndex: number }>;
  response: Response | null;
}

interface FactorNode {
  id: string;
  name: string;
  code: string | null;
  optimalScore: number;
  orderIndex: number;
  children: FactorNode[];
  questions: Question[];
}

interface ComponentNode {
  id: string;
  name: string;
  orderIndex: number;
  factors: FactorNode[];
}

export interface ResponsesXlsxInput {
  instanceId: string;
  projectName: string;
  clientName: string;
  questionnaireName: string;
  questionnaireCode: string;
  auditorName: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  progress: { answered: number; total: number };
  components: ComponentNode[];
}

const STATUS_LABEL: Record<string, string> = {
  EN_PROGRESO: 'En progreso',
  PENDIENTE_REVISION: 'Pendiente de revisión',
  OBSERVADO: 'Observado',
  PENDIENTE_APROBACION: 'Pendiente de aprobación',
  APROBADO: 'Aprobado',
  RECHAZADO: 'Rechazado',
  BORRADOR: 'Borrador',
};

export async function renderResponsesXlsx(input: ResponsesXlsxInput): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Delta Consult';
  wb.company = 'Delta Consult Ltda.';
  wb.title = `Respuestas — ${input.questionnaireCode}`;
  wb.subject = 'Auditoría COSO II';
  wb.keywords = 'auditoría, COSO, respuestas, cuestionario';
  wb.created = new Date();

  buildResumenSheet(wb, input);
  buildResponsesSheet(wb, input);
  buildSubChecksSheet(wb, input);

  const arrayBuf = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuf as ArrayBuffer);
}

function buildResumenSheet(wb: ExcelJS.Workbook, input: ResponsesXlsxInput): void {
  const ws = wb.addWorksheet('Resumen', {
    properties: { defaultRowHeight: 18 },
    views: [{ showGridLines: false }],
  });
  ws.columns = [
    { width: 22 }, { width: 22 }, { width: 22 }, { width: 22 }, { width: 22 }, { width: 22 },
  ];

  addBannerTitle(ws, 'Respuestas de Cuestionario', `${input.questionnaireCode} · ${input.questionnaireName}`, 6);

  // Metadata
  const metaStart = 6;
  ws.getRow(5).height = 12;
  const metaEnd = addMetadataBlock(ws, metaStart, [
    ['Cliente', input.clientName],
    ['Proyecto', input.projectName],
    ['Auditor responsable', input.auditorName],
    ['Estado', STATUS_LABEL[input.status] ?? input.status],
    ['Fecha de creación', formatDateEsBo(input.createdAt)],
    ['Última actualización', formatDateEsBo(input.updatedAt)],
    ['ID de instancia', input.instanceId],
  ]);

  // KPIs row
  ws.getRow(metaEnd + 1).height = 12;
  const kpiRow = metaEnd + 2;
  const total = input.progress.total;
  const answered = input.progress.answered;
  const pct = total > 0 ? Math.round((answered / total) * 100) : 0;
  addKpiCell(ws, kpiRow, 1, 2, String(answered), 'Respondidas');
  addKpiCell(ws, kpiRow, 3, 2, String(total - answered), 'Pendientes');
  addKpiCell(ws, kpiRow, 5, 2, `${pct}%`, 'Avance');

  // Footer
  addFooter(ws, kpiRow + 2, `Confidencial · Delta Consult · Generado ${formatDateEsBo(new Date())}`, 6);
}

function buildResponsesSheet(wb: ExcelJS.Workbook, input: ResponsesXlsxInput): void {
  const ws = wb.addWorksheet('Respuestas', {
    views: [{ state: 'frozen', ySplit: 1, showGridLines: false }],
  });
  ws.columns = [
    { header: 'COMPONENTE', key: 'component', width: 28 },
    { header: 'CÓDIGO', key: 'factorCode', width: 14 },
    { header: 'FACTOR', key: 'factor', width: 38 },
    { header: 'PREGUNTA', key: 'question', width: 68 },
    { header: 'RESPUESTA', key: 'design', width: 14 },
    { header: 'CUMPLIMIENTO', key: 'compliance', width: 14 },
    { header: 'REF. PT DISEÑO', key: 'workpaperDesign', width: 20 },
    { header: 'REF. PT EFICACIA', key: 'workpaper', width: 20 },
    { header: 'HECHO POR', key: 'doneBy', width: 22 },
    { header: 'JUSTIFICACIÓN N/A', key: 'naJustification', width: 48 },
  ];
  styleHeaderRow(ws.getRow(1));

  const startRow = 2;
  for (const comp of input.components) {
    for (const factor of flattenFactors(comp.factors)) {
      for (const q of factor.questions) {
        ws.addRow({
          component: comp.name,
          factorCode: factor.code ?? '—',
          factor: factor.name,
          question: q.text,
          design: q.response?.designAnswer ?? '',
          compliance: q.response?.complianceScore ?? '',
          workpaperDesign: q.response?.workPaperRefDesign ?? '',
          workpaper: q.response?.workPaperRef ?? '',
          doneBy: q.response?.doneBy ?? '',
          naJustification: q.response?.naJustification ?? '',
        });
      }
    }
  }
  const endRow = ws.lastRow?.number ?? startRow;
  applyZebra(ws, startRow, endRow);

  // Color condicional respuesta
  for (let r = startRow; r <= endRow; r++) {
    const cell = ws.getCell(r, 5);
    applyAnswerColor(cell, String(cell.value ?? ''));
    // Compliance numeric center align
    ws.getCell(r, 6).alignment = { vertical: 'middle', horizontal: 'center' };
  }
}

function buildSubChecksSheet(wb: ExcelJS.Workbook, input: ResponsesXlsxInput): void {
  const ws = wb.addWorksheet('Sub-checks', {
    views: [{ state: 'frozen', ySplit: 1, showGridLines: false }],
  });
  ws.columns = [
    { header: 'COMPONENTE', key: 'component', width: 28 },
    { header: 'PREGUNTA PRINCIPAL', key: 'question', width: 58 },
    { header: 'SUB-PREGUNTA', key: 'sub', width: 58 },
    { header: 'CUMPLE', key: 'checked', width: 12 },
  ];
  styleHeaderRow(ws.getRow(1));

  const startRow = 2;
  for (const comp of input.components) {
    for (const factor of flattenFactors(comp.factors)) {
      for (const q of factor.questions) {
        if (!q.response) continue;
        for (const sub of q.subQuestions) {
          const checked = q.response.subChecks[sub.id] === true;
          if (!checked) continue;
          ws.addRow({
            component: comp.name,
            question: q.text,
            sub: sub.text,
            checked: 'Sí',
          });
        }
      }
    }
  }
  const endRow = ws.lastRow?.number ?? startRow;
  applyZebra(ws, startRow, endRow);
  for (let r = startRow; r <= endRow; r++) {
    const cell = ws.getCell(r, 4);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XLSX_COLORS.satBg } };
    cell.font = { bold: true, color: { argb: XLSX_COLORS.satFg }, size: 10, name: 'Calibri' };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  }
}

function flattenFactors(factors: FactorNode[]): FactorNode[] {
  const out: FactorNode[] = [];
  function walk(nodes: FactorNode[]): void {
    for (const n of nodes) {
      if (n.questions.length > 0) out.push(n);
      if (n.children.length > 0) walk(n.children);
    }
  }
  walk(factors);
  return out;
}
