import ExcelJS from 'exceljs';

interface Response {
  id: string;
  designAnswer: string | null;
  complianceScore: number | null;
  workPaperRef: string | null;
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

const NAVY = 'FF1B3A5C';

export async function renderResponsesXlsx(input: ResponsesXlsxInput): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Delta Consult';
  wb.created = new Date();

  buildMetadataSheet(wb, input);
  buildResponsesSheet(wb, input);
  buildSubChecksSheet(wb, input);

  const arrayBuf = await wb.xlsx.writeBuffer();
  return Buffer.from(arrayBuf as ArrayBuffer);
}

function buildMetadataSheet(wb: ExcelJS.Workbook, input: ResponsesXlsxInput): void {
  const ws = wb.addWorksheet('Metadata', {
    properties: { defaultRowHeight: 18 },
  });
  ws.columns = [
    { width: 28 },
    { width: 60 },
  ];
  const rows: Array<[string, string]> = [
    ['Cliente', input.clientName],
    ['Proyecto', input.projectName],
    ['Cuestionario', `${input.questionnaireCode} — ${input.questionnaireName}`],
    ['Auditor', input.auditorName],
    ['Estado', input.status],
    ['Creado', input.createdAt.toISOString()],
    ['Actualizado', input.updatedAt.toISOString()],
    ['Preguntas respondidas', `${input.progress.answered} de ${input.progress.total}`],
    ['ID instancia', input.instanceId],
  ];
  for (const [label, value] of rows) {
    const row = ws.addRow([label, value]);
    row.getCell(1).font = { bold: true, color: { argb: NAVY } };
  }
  ws.getColumn(1).alignment = { vertical: 'middle' };
  ws.getColumn(2).alignment = { vertical: 'middle', wrapText: true };
}

function buildResponsesSheet(wb: ExcelJS.Workbook, input: ResponsesXlsxInput): void {
  const ws = wb.addWorksheet('Respuestas', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  ws.columns = [
    { header: 'Componente', key: 'component', width: 28 },
    { header: 'Factor Código', key: 'factorCode', width: 14 },
    { header: 'Factor', key: 'factor', width: 40 },
    { header: 'Pregunta', key: 'question', width: 70 },
    { header: 'Respuesta', key: 'design', width: 12 },
    { header: 'Compliance', key: 'compliance', width: 12 },
    { header: 'Work Paper', key: 'workpaper', width: 20 },
    { header: 'Ejecutado por', key: 'doneBy', width: 22 },
  ];

  styleHeader(ws.getRow(1));

  for (const comp of input.components) {
    for (const factor of flattenFactors(comp.factors)) {
      for (const q of factor.questions) {
        ws.addRow({
          component: comp.name,
          factorCode: factor.code ?? '',
          factor: factor.name,
          question: q.text,
          design: q.response?.designAnswer ?? '',
          compliance: q.response?.complianceScore ?? '',
          workpaper: q.response?.workPaperRef ?? '',
          doneBy: q.response?.doneBy ?? '',
        });
      }
    }
  }

  ws.eachRow({ includeEmpty: false }, (row, rowIdx) => {
    if (rowIdx === 1) return;
    row.alignment = { vertical: 'top', wrapText: true };
  });
}

function buildSubChecksSheet(wb: ExcelJS.Workbook, input: ResponsesXlsxInput): void {
  const ws = wb.addWorksheet('Sub-checks', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  ws.columns = [
    { header: 'Componente', key: 'component', width: 28 },
    { header: 'Pregunta', key: 'question', width: 60 },
    { header: 'Sub-pregunta', key: 'sub', width: 60 },
    { header: 'Cumple', key: 'checked', width: 10 },
  ];
  styleHeader(ws.getRow(1));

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

  ws.eachRow({ includeEmpty: false }, (row, rowIdx) => {
    if (rowIdx === 1) return;
    row.alignment = { vertical: 'top', wrapText: true };
  });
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

function styleHeader(row: ExcelJS.Row): void {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  row.alignment = { vertical: 'middle', horizontal: 'left' };
  row.height = 22;
}
