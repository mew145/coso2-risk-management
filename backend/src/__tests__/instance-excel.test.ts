import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  COLUMNAS,
  type ControlPlanilla,
  construirPlanilla,
  type FilaLeida,
  HOJA_CONTROLES,
  leerPlanilla,
  validarFilas,
} from '../modules/questionnaires/instance-excel.js';

const ID1 = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';
const ID3 = '33333333-3333-4333-8333-333333333333';

const control = (id: string, extra: Partial<ControlPlanilla> = {}): ControlPlanilla => ({
  id,
  componente: 'Ambiente de Control',
  factor: '1 Integridad y valores éticos',
  numero: '1.1',
  seccion: '1. Código de ética',
  control: '¿Existe un código de ética aprobado?',
  designAnswer: null,
  complianceScore: null,
  workPaperRefDesign: null,
  workPaperRef: null,
  naJustification: null,
  ...extra,
});

const META = {
  formulario: 'F-6209 — Ambiente de Control',
  proyecto: 'Proyecto X',
  escala: 'BINARIA' as const,
};
const VALIDOS = new Set([ID1, ID2, ID3]);

const fila = (n: number, f: Partial<FilaLeida>): FilaLeida => ({
  fila: n,
  id: ID1,
  diseno: '',
  eficacia: '',
  refDiseno: '',
  refEficacia: '',
  justificacionNA: '',
  ...f,
});

/** Edita celdas de la planilla generada, como lo haría el auditor en Excel. */
async function editar(buf: Buffer, cambios: Record<string, string | number>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const ws = wb.getWorksheet(HOJA_CONTROLES)!;
  for (const [ref, v] of Object.entries(cambios)) ws.getCell(ref).value = v;
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe('Planilla Excel de respuestas — ida y vuelta', () => {
  it('genera la hoja con los encabezados fijos y los controles pre-cargados', async () => {
    const buf = await construirPlanilla(META, [
      control(ID1, { designAnswer: 'SI', complianceScore: 1 }),
      control(ID2),
    ]);
    const filas = await leerPlanilla(buf);
    expect(filas).toHaveLength(2);
    expect(filas[0]).toMatchObject({ fila: 2, id: ID1, diseno: 'SI', eficacia: '1' });
    expect(filas[1]).toMatchObject({ fila: 3, id: ID2, diseno: '', eficacia: '' });
  });

  it('lee lo que el auditor completa en Excel (columnas G-K)', async () => {
    const buf = await editar(await construirPlanilla(META, [control(ID1), control(ID2)]), {
      G2: 'NO',
      H2: 0,
      I2: 'PT-AC-01',
      J2: 'PT-AC-02',
      G3: 'NA',
      K3: 'La entidad no tiene unidades desconcentradas',
    });
    const { respuestas, errores } = validarFilas(await leerPlanilla(buf), {
      controlesValidos: VALIDOS,
      escala: 'BINARIA',
    });
    expect(errores).toEqual([]);
    expect(respuestas).toEqual([
      {
        mainQuestionId: ID1,
        designAnswer: 'NO',
        complianceScore: 0,
        workPaperRefDesign: 'PT-AC-01',
        workPaperRef: 'PT-AC-02',
        naJustification: null,
      },
      {
        mainQuestionId: ID2,
        designAnswer: 'NA',
        complianceScore: null,
        workPaperRefDesign: null,
        workPaperRef: null,
        naJustification: 'La entidad no tiene unidades desconcentradas',
      },
    ]);
  });

  it('rechaza un archivo con columnas modificadas', async () => {
    const buf = await editar(await construirPlanilla(META, [control(ID1)]), { G1: 'Diseño' });
    await expect(leerPlanilla(buf)).rejects.toThrow(/Encabezados inesperados/);
  });

  it('rechaza un archivo que no es .xlsx', async () => {
    await expect(leerPlanilla(Buffer.from('no es excel'))).rejects.toThrow(
      /no es una planilla Excel/,
    );
  });

  it('los encabezados de la plantilla coinciden con COLUMNAS', () => {
    expect(COLUMNAS.map((c) => c.key)).toEqual([
      'id',
      'componente',
      'factor',
      'numero',
      'seccion',
      'control',
      'diseno',
      'eficacia',
      'refDiseno',
      'refEficacia',
      'justificacionNA',
    ]);
  });
});

describe('validarFilas — reglas de la G/CE-018 v2', () => {
  const ctx = { controlesValidos: VALIDOS, escala: 'BINARIA' as const };

  it('omite filas sin diseño ni eficacia (no borran respuestas)', () => {
    const r = validarFilas([fila(2, {}), fila(3, { id: '' })], ctx);
    expect(r).toEqual({ respuestas: [], errores: [], omitidas: 2 });
  });

  it('normaliza el diseño (Sí, N/A, minúsculas)', () => {
    const r = validarFilas(
      [
        fila(2, { diseno: 'Sí', eficacia: '1' }),
        fila(3, { id: ID2, diseno: 'n/a', justificacionNA: 'motivo' }),
        fila(4, { id: ID3, diseno: 'no', eficacia: '0' }),
      ],
      ctx,
    );
    expect(r.errores).toEqual([]);
    expect(r.respuestas.map((x) => x.designAnswer)).toEqual(['SI', 'NA', 'NO']);
  });

  it('eficacia binaria: solo 0 o 1 (§5.16.2 f)', () => {
    const r = validarFilas([fila(2, { diseno: 'SI', eficacia: '3' })], ctx);
    expect(r.errores).toEqual([
      { fila: 2, mensaje: expect.stringContaining('solo puede ser 0 o 1') },
    ]);
  });

  it('escala 0-5 (CE/18): acepta enteros de 0 a 5', () => {
    const r = validarFilas(
      [fila(2, { diseno: 'SI', eficacia: '4' }), fila(3, { id: ID2, diseno: 'SI', eficacia: '7' })],
      {
        ...ctx,
        escala: 'ESCALA_0_5',
      },
    );
    expect(r.respuestas).toHaveLength(1);
    expect(r.errores.map((e) => e.fila)).toEqual([3]);
  });

  it('N/A exige justificación y no se califica (p. 50)', () => {
    const r = validarFilas(
      [
        fila(2, { diseno: 'NA' }),
        fila(3, { id: ID2, diseno: 'NA', eficacia: '1', justificacionNA: 'x' }),
      ],
      ctx,
    );
    expect(r.errores).toEqual([
      { fila: 2, mensaje: expect.stringContaining('requiere justificación') },
      { fila: 3, mensaje: expect.stringContaining('no se califica') },
    ]);
  });

  it('eficacia sin diseño es un error', () => {
    const r = validarFilas([fila(2, { eficacia: '1' })], ctx);
    expect(r.errores[0]!.mensaje).toMatch(/Indique el diseño/);
  });

  it('diseño SI/NO sin eficacia se acepta como control sin calificar', () => {
    const r = validarFilas([fila(2, { diseno: 'SI' })], ctx);
    expect(r.respuestas[0]).toMatchObject({ designAnswer: 'SI', complianceScore: null });
  });

  it('rechaza controles ajenos al cuestionario y repetidos', () => {
    const r = validarFilas(
      [
        fila(2, { id: 'otro', diseno: 'SI', eficacia: '1' }),
        fila(3, { diseno: 'SI', eficacia: '1' }),
        fila(4, { diseno: 'NO', eficacia: '0' }),
      ],
      ctx,
    );
    expect(r.errores.map((e) => [e.fila, e.mensaje])).toEqual([
      [2, expect.stringContaining('no pertenece')],
      [4, expect.stringContaining('repetido')],
    ]);
  });

  it('una fila idéntica a lo ya guardado no se re-valida (N/A legado sin justificación)', () => {
    const actuales = new Map([
      [
        ID1,
        {
          designAnswer: 'NA',
          complianceScore: null,
          workPaperRefDesign: null,
          workPaperRef: null,
          naJustification: null,
        },
      ],
    ]);
    const r = validarFilas(
      [fila(2, { diseno: 'NA' }), fila(3, { id: ID2, diseno: 'SI', eficacia: '1' })],
      { ...ctx, actuales },
    );
    expect(r.errores).toEqual([]);
    expect(r.respuestas).toHaveLength(2);
  });

  it('una fila modificada sí se valida completa aunque exista respuesta previa', () => {
    const actuales = new Map([
      [
        ID1,
        {
          designAnswer: 'SI',
          complianceScore: 1,
          workPaperRefDesign: null,
          workPaperRef: null,
          naJustification: null,
        },
      ],
    ]);
    const r = validarFilas([fila(2, { diseno: 'NA' })], { ...ctx, actuales });
    expect(r.errores).toEqual([
      { fila: 2, mensaje: expect.stringContaining('requiere justificación') },
    ]);
  });
});
