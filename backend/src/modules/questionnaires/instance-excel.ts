// Planilla Excel de respuestas de una instancia (hechos iniciales del sistema experto).
//
// Flujo: el auditor descarga la planilla del formulario (controles pre-cargados con su
// respuesta actual), la completa fuera de línea y la importa. La importación valida
// TODAS las filas antes de escribir: si alguna fila es inválida no se guarda nada y se
// devuelve el detalle por fila.
//
// Funciones puras (sin BD) para poder probarlas sin infraestructura.

import ExcelJS from 'exceljs';

export const HOJA_CONTROLES = 'Controles';

/** Columnas de la hoja de controles (orden fijo; la importación verifica los encabezados). */
export const COLUMNAS = [
  { key: 'id', header: 'ID control (no modificar)', width: 38 },
  { key: 'componente', header: 'Componente', width: 24 },
  { key: 'factor', header: 'Factor', width: 32 },
  { key: 'numero', header: 'N°', width: 8 },
  { key: 'seccion', header: 'Sección', width: 28 },
  { key: 'control', header: 'Control', width: 70 },
  { key: 'diseno', header: 'Diseño (SI/NO/NA)', width: 16 },
  { key: 'eficacia', header: 'Eficacia', width: 12 },
  { key: 'refDiseno', header: 'Ref. PT diseño', width: 16 },
  { key: 'refEficacia', header: 'Ref. PT eficacia', width: 16 },
  { key: 'justificacionNA', header: 'Justificación N/A', width: 40 },
] as const;

type ColKey = (typeof COLUMNAS)[number]['key'];
const COL_INDEX = Object.fromEntries(COLUMNAS.map((c, i) => [c.key, i + 1])) as Record<
  ColKey,
  number
>;

export type Escala = 'BINARIA' | 'ESCALA_0_5';

export interface ControlPlanilla {
  id: string;
  componente: string;
  factor: string;
  numero: string | null;
  seccion: string | null;
  control: string;
  designAnswer: string | null;
  complianceScore: number | null;
  workPaperRefDesign: string | null;
  workPaperRef: string | null;
  naJustification: string | null;
}

export interface FilaLeida {
  fila: number;
  id: string;
  diseno: string;
  eficacia: string;
  refDiseno: string;
  refEficacia: string;
  justificacionNA: string;
}

export interface RespuestaImportada {
  mainQuestionId: string;
  designAnswer: 'SI' | 'NO' | 'NA';
  complianceScore: number | null;
  workPaperRefDesign: string | null;
  workPaperRef: string | null;
  naJustification: string | null;
}

/** Respuesta ya guardada, para no re-validar filas que el auditor no tocó. */
export type RespuestaActual = Omit<RespuestaImportada, 'mainQuestionId' | 'designAnswer'> & {
  designAnswer: string | null;
};

const igual = (a: unknown, b: unknown) => (a ?? null) === (b ?? null);

/** true si la fila importada es idéntica a lo ya guardado (no hay cambio que persistir). */
export function sinCambios(r: RespuestaImportada, prev: RespuestaActual | undefined): boolean {
  return (
    !!prev &&
    igual(prev.designAnswer, r.designAnswer) &&
    igual(prev.complianceScore, r.complianceScore) &&
    igual(prev.workPaperRefDesign, r.workPaperRefDesign) &&
    igual(prev.workPaperRef, r.workPaperRef) &&
    igual(prev.naJustification, r.naJustification)
  );
}

export interface ErrorFila {
  fila: number;
  mensaje: string;
}

const NAVY = 'FF1B3A5C';
const GOLD = 'FFE8A838';

/** Genera la planilla .xlsx de un formulario con sus controles y respuestas actuales. */
export async function construirPlanilla(
  meta: { formulario: string; proyecto: string; escala: Escala },
  controles: ControlPlanilla[],
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Delta Consult — Sistema Experto COSO';
  wb.created = new Date();

  const ws = wb.addWorksheet(HOJA_CONTROLES, {
    views: [{ state: 'frozen', ySplit: 1, xSplit: 1 }],
  });
  ws.columns = COLUMNAS.map((c) => ({ key: c.key, header: c.header, width: c.width }));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.alignment = { vertical: 'middle', wrapText: true };
  head.height = 30;
  head.eachCell((cell, col) => {
    const editable = col >= COL_INDEX.diseno;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: editable ? GOLD : NAVY } };
    if (editable) cell.font = { bold: true, color: { argb: 'FF1B3A5C' } };
  });

  for (const c of controles) {
    ws.addRow({
      id: c.id,
      componente: c.componente,
      factor: c.factor,
      numero: c.numero ?? '',
      seccion: c.seccion ?? '',
      control: c.control,
      diseno: c.designAnswer ?? '',
      eficacia: c.complianceScore ?? '',
      refDiseno: c.workPaperRefDesign ?? '',
      refEficacia: c.workPaperRef ?? '',
      justificacionNA: c.naJustification ?? '',
    });
  }
  ws.getColumn(COL_INDEX.control).alignment = { wrapText: true, vertical: 'top' };
  ws.getColumn(COL_INDEX.id).font = { color: { argb: 'FF9CA3AF' }, size: 8 };

  const last = Math.max(2, controles.length + 1);
  const eficaciaLista = meta.escala === 'BINARIA' ? '"0,1"' : '"0,1,2,3,4,5"';
  for (let r = 2; r <= last; r++) {
    ws.getCell(r, COL_INDEX.diseno).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"SI,NO,NA"'],
      showErrorMessage: true,
      errorTitle: 'Diseño',
      error: 'Use SI, NO o NA',
    };
    ws.getCell(r, COL_INDEX.eficacia).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [eficaciaLista],
      showErrorMessage: true,
      errorTitle: 'Eficacia',
      error:
        meta.escala === 'BINARIA'
          ? 'La eficacia es 0 (no funciona) o 1 (funciona)'
          : 'Use un valor de 0 a 5',
    };
  }

  const info = wb.addWorksheet('Instrucciones');
  info.getColumn(1).width = 110;
  const lineas = [
    `Formulario: ${meta.formulario}`,
    `Proyecto: ${meta.proyecto}`,
    '',
    'Cómo completar la planilla',
    '1. Complete solo las columnas en dorado: Diseño, Eficacia, Ref. PT y Justificación N/A.',
    '2. Diseño: SI (existe diseño formal del control), NO (no existe o es erróneo) o NA (no aplica).',
    meta.escala === 'BINARIA'
      ? '3. Eficacia: 1 si el control funciona, 0 si no funciona o tiene deficiencias en su aplicación (G/CE-018 v2 §5.16.2 f).'
      : '3. Eficacia: calificación de 0 a 5 (cuestionario CE/18 anterior).',
    '4. Un control NA no se califica (deje Eficacia vacía) y requiere justificación (G/CE-018 v2 p. 50).',
    '5. No modifique la columna "ID control" ni agregue o quite columnas.',
    '6. Las filas con Diseño y Eficacia vacías se ignoran: no borran respuestas existentes.',
    '7. Si alguna fila tiene un error no se importa nada; el sistema indica la fila y el motivo.',
  ];
  lineas.forEach((t, i) => {
    const cell = info.getCell(i + 1, 1);
    cell.value = t;
    if (t === 'Cómo completar la planilla') cell.font = { bold: true, color: { argb: NAVY } };
  });

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Texto plano de una celda de exceljs (fórmulas, texto enriquecido, hipervínculos). */
export function textoCelda(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if (v instanceof Date) return v.toISOString();
    if ('result' in v) return textoCelda(v.result as ExcelJS.CellValue);
    if ('richText' in v)
      return v.richText
        .map((r) => r.text)
        .join('')
        .trim();
    if ('text' in v) return String(v.text).trim();
    return '';
  }
  return String(v).trim();
}

/** Lee la hoja de controles. Lanza Error con mensaje en español si el archivo no tiene el formato esperado. */
export async function leerPlanilla(buffer: Buffer): Promise<FilaLeida[]> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  } catch {
    throw new Error('El archivo no es una planilla Excel (.xlsx) válida');
  }
  const ws = wb.getWorksheet(HOJA_CONTROLES);
  if (!ws)
    throw new Error(
      `La planilla no tiene la hoja "${HOJA_CONTROLES}". Descargue la plantilla del formulario.`,
    );

  const head = ws.getRow(1);
  for (const c of COLUMNAS) {
    if (textoCelda(head.getCell(COL_INDEX[c.key]).value) !== c.header) {
      throw new Error(
        `Encabezados inesperados (columna "${c.header}"). Descargue la plantilla del formulario y no modifique sus columnas.`,
      );
    }
  }

  const filas: FilaLeida[] = [];
  ws.eachRow({ includeEmpty: false }, (row, n) => {
    if (n === 1) return;
    const t = (k: ColKey) => textoCelda(row.getCell(COL_INDEX[k]).value);
    filas.push({
      fila: n,
      id: t('id'),
      diseno: t('diseno'),
      eficacia: t('eficacia'),
      refDiseno: t('refDiseno'),
      refEficacia: t('refEficacia'),
      justificacionNA: t('justificacionNA'),
    });
  });
  return filas;
}

function normalizarDiseno(s: string): 'SI' | 'NO' | 'NA' | null {
  const v = s
    .toUpperCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\s/.]/g, '');
  if (v === 'SI') return 'SI';
  if (v === 'NO') return 'NO';
  if (v === 'NA') return 'NA';
  return null;
}

/**
 * Valida las filas leídas contra los controles del formulario.
 * Las filas sin diseño ni eficacia se omiten (no modifican respuestas existentes).
 * Una fila idéntica a la respuesta ya guardada (`ctx.actuales`) no se re-valida contra
 * las reglas de N/A: no cambia nada, y datos previos no deben bloquear la importación
 * del resto. Las filas modificadas se validan completas.
 */
export function validarFilas(
  filas: FilaLeida[],
  ctx: {
    controlesValidos: ReadonlySet<string>;
    escala: Escala;
    actuales?: ReadonlyMap<string, RespuestaActual>;
  },
): { respuestas: RespuestaImportada[]; errores: ErrorFila[]; omitidas: number } {
  const respuestas: RespuestaImportada[] = [];
  const errores: ErrorFila[] = [];
  const vistos = new Set<string>();
  let omitidas = 0;

  for (const f of filas) {
    if (!f.id) {
      if (f.diseno || f.eficacia)
        errores.push({ fila: f.fila, mensaje: 'Falta el ID del control' });
      else omitidas++;
      continue;
    }
    if (!ctx.controlesValidos.has(f.id)) {
      errores.push({
        fila: f.fila,
        mensaje: 'El control no pertenece al cuestionario de esta instancia',
      });
      continue;
    }
    if (vistos.has(f.id)) {
      errores.push({ fila: f.fila, mensaje: 'Control repetido en la planilla' });
      continue;
    }
    vistos.add(f.id);

    if (!f.diseno && !f.eficacia) {
      omitidas++;
      continue;
    }
    const diseno = normalizarDiseno(f.diseno);
    if (!f.diseno) {
      errores.push({
        fila: f.fila,
        mensaje: 'Indique el diseño (SI, NO o NA) además de la eficacia',
      });
      continue;
    }
    if (!diseno) {
      errores.push({ fila: f.fila, mensaje: `Diseño "${f.diseno}" inválido: use SI, NO o NA` });
      continue;
    }

    let score: number | null = null;
    if (f.eficacia) {
      const n = Number(f.eficacia.replace(',', '.'));
      const valido =
        ctx.escala === 'BINARIA' ? n === 0 || n === 1 : Number.isInteger(n) && n >= 0 && n <= 5;
      if (!valido) {
        errores.push({
          fila: f.fila,
          mensaje:
            ctx.escala === 'BINARIA'
              ? `Eficacia "${f.eficacia}" inválida: en G/CE-018 v2 solo puede ser 0 o 1`
              : `Eficacia "${f.eficacia}" inválida: use un entero de 0 a 5`,
        });
        continue;
      }
      score = n;
    }

    const respuesta: RespuestaImportada = {
      mainQuestionId: f.id,
      designAnswer: diseno,
      complianceScore: score,
      workPaperRefDesign: f.refDiseno || null,
      workPaperRef: f.refEficacia || null,
      naJustification: diseno === 'NA' ? f.justificacionNA || null : null,
    };
    if (sinCambios(respuesta, ctx.actuales?.get(f.id))) {
      respuestas.push(respuesta);
      continue;
    }

    if (diseno === 'NA') {
      if (score !== null) {
        errores.push({
          fila: f.fila,
          mensaje: 'Un control N/A no se califica: deje la eficacia vacía',
        });
        continue;
      }
      if (!f.justificacionNA) {
        errores.push({
          fila: f.fila,
          mensaje: 'Un control N/A requiere justificación (G/CE-018 v2 p. 50)',
        });
        continue;
      }
    }

    respuestas.push(respuesta);
  }
  return { respuestas, errores, omitidas };
}
