/**
 * "Planilla de Deficiencias en el Diseño de los controles" — G/CE-018 v2 §5.16.2 c) y e) (p. 50-51).
 * Resume las respuestas negativas (NO) del relevamiento del diseño de los controles,
 * con la referencia al papel de trabajo de DISEÑO. La columna "Hecho por" corresponde
 * a la comprobación del funcionamiento (§5.16.2 h) y por eso no se incluye aquí.
 */
import ExcelJS from 'exceljs';
import {
  XLSX_COLORS,
  addBannerTitle,
  addMetadataBlock,
  styleHeaderRow,
  applyZebra,
  applyAnswerColor,
  addFooter,
  formatDateEsBo,
} from './xlsx-styles.js';

export interface PlanillaDisenioRow {
  numero: number;
  cuestionario: string;
  componente: string;
  factor: string | null;
  numeroControl: string | null;
  pregunta: string;
  diseno: string;          // 'NO' siempre en esta planilla
  workPaperRefDesign: string | null;
}

export interface PlanillaDisenioInput {
  projectName: string;
  clientName: string;
  questionnaireCodes: string[];
  generatedAt: Date;
  rows: PlanillaDisenioRow[];
}

const COLS: Array<{ header: string; key: string; width: number }> = [
  { header: 'N°',             key: 'numero',        width: 6 },
  { header: 'Cuestionario',   key: 'cuestionario',  width: 13 },
  { header: 'Componente',     key: 'componente',    width: 26 },
  { header: 'Factor / subcomponente', key: 'factor', width: 28 },
  { header: 'N° control',     key: 'numeroControl', width: 11 },
  { header: 'Control evaluado', key: 'pregunta',    width: 62 },
  { header: 'Diseño',         key: 'diseno',        width: 9 },
  { header: 'Ref. P/T diseño', key: 'workPaperRefDesign', width: 18 },
];

export async function renderPlanillaDisenioXlsx(input: PlanillaDisenioInput): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Delta Consult Ltda.';
  wb.created = input.generatedAt;
  wb.title = `Planilla de Deficiencias en el Diseño de los controles — ${input.projectName}`;

  const ws = wb.addWorksheet('Deficiencias de Diseño', {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    views: [{ state: 'frozen', ySplit: 9 }],
  });

  addBannerTitle(
    ws,
    'Planilla de Deficiencias en el Diseño de los controles',
    'G/CE-018 v2 §5.16.2 c) y e) — Respuestas negativas: no existen evidencias del diseño del control necesario o el diseño es inadecuado',
    COLS.length,
  );

  const metaEndRow = addMetadataBlock(ws, 5, [
    ['Entidad', input.clientName],
    ['Proyecto', input.projectName],
    ['Cuestionarios', input.questionnaireCodes.join(', ') || '—'],
    ['Fecha de generación', formatDateEsBo(input.generatedAt)],
  ]);

  const headerRowIndex = metaEndRow + 1;
  ws.columns = COLS.map((c) => ({ key: c.key, width: c.width }));
  const headerRow = ws.getRow(headerRowIndex);
  COLS.forEach((c, i) => { headerRow.getCell(i + 1).value = c.header; });
  styleHeaderRow(headerRow);

  let r = headerRowIndex + 1;
  if (input.rows.length === 0) {
    ws.mergeCells(r, 1, r, COLS.length);
    const c = ws.getCell(r, 1);
    c.value = 'Sin respuestas negativas en el diseño de los controles.';
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    c.font = { italic: true, color: { argb: XLSX_COLORS.muted }, size: 11, name: 'Calibri' };
    ws.getRow(r).height = 26;
    r++;
  } else {
    for (const row of input.rows) {
      const xr = ws.getRow(r);
      xr.getCell(1).value = row.numero;
      xr.getCell(2).value = row.cuestionario;
      xr.getCell(3).value = row.componente;
      xr.getCell(4).value = row.factor ?? '—';
      xr.getCell(5).value = row.numeroControl ?? '';
      xr.getCell(6).value = row.pregunta;
      xr.getCell(7).value = row.diseno;
      applyAnswerColor(xr.getCell(7), row.diseno);
      xr.getCell(8).value = row.workPaperRefDesign ?? '';
      xr.getCell(6).alignment = { wrapText: true, vertical: 'top' };
      r++;
    }
    applyZebra(ws, headerRowIndex + 1, r - 1);
  }

  addFooter(
    ws,
    r + 1,
    `Delta Consult Ltda. · Papel de trabajo G/CE-018 v2 §5.16.2 e) · Generado ${formatDateEsBo(input.generatedAt)}`,
    COLS.length,
  );

  const ab = await wb.xlsx.writeBuffer();
  return Buffer.from(ab as ArrayBuffer);
}
