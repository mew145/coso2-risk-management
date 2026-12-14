/**
 * "Planilla de Deficiencias en el Funcionamiento de los controles" —
 * G/CE-018 v2 §5.16.2 f) a h) (p. 51) y §6.6 (p. 63-64).
 * Resume los controles calificados con eficacia "0" (controles mal aplicados por errores
 * en su ejecución, controles diseñados y no aplicados, y controles inexistentes), con la
 * referencia al papel de trabajo de EFICACIA, el ejecutor de la prueba ("Hecho por") y
 * los atributos de la deficiencia: Condición, Criterio, Causa y Efecto (§6.6).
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

export interface PlanillaFuncRow {
  numero: number;
  cuestionario: string;
  componente: string;
  factor: string | null;
  numeroControl: string | null;
  pregunta: string;
  diseno: string | null;
  binaria: number;            // 0 siempre
  workPaperRef: string | null;
  doneBy: string | null;
  pruebasAplicadas: string;
  tipoDeficiencia: string;
  deficiencia: string | null; // H#
  condicion: string;
  criterio: string;
  causa: string;
  efecto: string;
}

export interface PlanillaFuncInput {
  projectName: string;
  clientName: string;
  questionnaireCodes: string[];
  generatedAt: Date;
  rows: PlanillaFuncRow[];
}

const COLS: Array<{ header: string; key: string; width: number }> = [
  { header: 'N°',               key: 'numero',        width: 6 },
  { header: 'Cuestionario',     key: 'cuestionario',  width: 12 },
  { header: 'Componente',       key: 'componente',    width: 22 },
  { header: 'Factor / subcomponente', key: 'factor',  width: 22 },
  { header: 'N° control',       key: 'numeroControl', width: 10 },
  { header: 'Control evaluado', key: 'pregunta',      width: 48 },
  { header: 'Diseño',           key: 'diseno',        width: 8 },
  { header: 'Eficacia',         key: 'binaria',       width: 9 },
  { header: 'Ref. P/T eficacia', key: 'workPaperRef', width: 16 },
  { header: 'Hecho por',        key: 'doneBy',        width: 16 },
  { header: 'Pruebas de cumplimiento aplicadas', key: 'pruebasAplicadas', width: 40 },
  { header: 'Tipo de deficiencia (Tabla Nº 5)', key: 'tipoDeficiencia', width: 24 },
  { header: 'Def.',             key: 'deficiencia',   width: 7 },
  { header: 'Condición',        key: 'condicion',     width: 40 },
  { header: 'Criterio',         key: 'criterio',      width: 40 },
  { header: 'Causa',            key: 'causa',         width: 30 },
  { header: 'Efecto',           key: 'efecto',        width: 30 },
];

export async function renderPlanillaFuncionamientoXlsx(input: PlanillaFuncInput): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Delta Consult Ltda.';
  wb.created = input.generatedAt;
  wb.title = `Planilla de Deficiencias en el Funcionamiento de los controles — ${input.projectName}`;

  const ws = wb.addWorksheet('Deficiencias de Funcionamiento', {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    views: [{ state: 'frozen', ySplit: 9 }],
  });

  addBannerTitle(
    ws,
    'Planilla de Deficiencias en el Funcionamiento de los controles',
    'G/CE-018 v2 §5.16.2 f-h) y §6.6 — Controles calificados con eficacia 0: no funcionan o presentan un funcionamiento inadecuado',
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
    c.value = 'Sin controles calificados con eficacia 0.';
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    c.font = { italic: true, color: { argb: XLSX_COLORS.muted }, size: 11, name: 'Calibri' };
    ws.getRow(r).height = 26;
    r++;
  } else {
    for (const row of input.rows) {
      const xr = ws.getRow(r);
      const vals: Array<string | number> = [
        row.numero,
        row.cuestionario,
        row.componente,
        row.factor ?? '—',
        row.numeroControl ?? '',
        row.pregunta,
        row.diseno ?? '',
        row.binaria,
        row.workPaperRef ?? '',
        row.doneBy ?? '',
        row.pruebasAplicadas,
        row.tipoDeficiencia,
        row.deficiencia ?? '',
        row.condicion,
        row.criterio,
        row.causa,
        row.efecto,
      ];
      vals.forEach((v, i) => {
        const cell = xr.getCell(i + 1);
        cell.value = v;
        if ([5, 10, 13, 14, 15, 16].includes(i)) cell.alignment = { wrapText: true, vertical: 'top' };
      });
      applyAnswerColor(xr.getCell(7), row.diseno);
      const binCell = xr.getCell(8);
      binCell.alignment = { vertical: 'middle', horizontal: 'center' };
      binCell.font = { bold: true, color: { argb: XLSX_COLORS.defFg }, name: 'Calibri', size: 10 };
      binCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XLSX_COLORS.defBg } };
      r++;
    }
    applyZebra(ws, headerRowIndex + 1, r - 1);
  }

  addFooter(
    ws,
    r + 1,
    `Delta Consult Ltda. · Papel de trabajo G/CE-018 v2 §5.16.2 g) y §6.6 · Generado ${formatDateEsBo(input.generatedAt)}`,
    COLS.length,
  );

  const ab = await wb.xlsx.writeBuffer();
  return Buffer.from(ab as ArrayBuffer);
}
