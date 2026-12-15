/**
 * Informe Ejecutivo sobre la Evaluación del Proceso de Control Interno
 * Estructura oficial G/CE-018 v2 §7.2.1 (p. 75-82), incisos a) a i).
 * Calificación: motor oficial CGR (binaria §5.16.2 f, CPO Tabla Nº 4, FC del
 * cuadro resumen del PCI). No usa el motor difuso (uso interno, fuera del informe oficial).
 */
import PDFDocument from 'pdfkit';
import {
  COLORS,
  PAGE,
  drawCoverHero,
  drawCoverInfoGrid,
  drawCoverFooter,
  drawHeaderStrip,
  drawFooter,
  sectionTitle,
  subsectionTitle,
  drawCallout,
  drawWatermark,
  ensureSpace,
  newSectionPage,
  drawSignatureBlock,
  drawFlowText,
  drawTableHeader,
  drawTableRow,
  formatDate,
  formatDateShort,
  drawKpiTile,
  drawMarcoNormativo,
} from './pdf-styles.js';
import type { ProjectCpoResult } from '../cgr-project-cpo.js';

type PDFDoc = PDFKit.PDFDocument;

const NIVEL_LABEL: Record<string, string> = {
  EFICAZ: 'Eficaz',
  EFICAZ_CON_SALVEDADES: 'Eficaz con salvedades',
  INEFICAZ: 'Ineficaz',
};

export const TIPO_DEF_LABEL: Record<string, string> = {
  CONTROL_INEXISTENTE: 'Control inexistente',
  CONTROL_NO_DISENADO: 'Control no diseñado',
  CONTROL_MAL_APLICADO: 'Control no aplicado o mal aplicado',
  NINGUNA: 'Ninguna',
};

/** §7.2.1 d) Objetivo — categorías de objetivos (texto de la guía, p. 76). */
export const CATEGORIA_OBJETIVO_LABEL: Record<string, string> = {
  INFORMACION: 'Confiabilidad de la información financiera.',
  OPERACIONES: 'Eficacia y eficiencia de las operaciones.',
  CUMPLIMIENTO: 'Cumplimiento de leyes y normas.',
};

/** §7.2.1 f) — las tres alternativas de conclusión, texto literal de la guía (p. 81-82). */
export const CONCLUSION_GUIA: Record<string, string> = {
  EFICAZ:
    'El Proceso de Control Interno evaluado es eficaz sin perjuicio de las deficiencias mencionadas en los resultados de la evaluación.',
  EFICAZ_CON_SALVEDADES:
    'El Proceso de Control Interno evaluado es eficaz con salvedades debido a los efectos significativos de las deficiencias mencionadas en los resultados de la evaluación.',
  INEFICAZ:
    'El Proceso de Control Interno evaluado es ineficaz debido a los efectos muy significativos de las deficiencias mencionadas en los resultados de la evaluación.',
};

export const FRASE_INFORME_ANALITICO =
  'En el Informe Analítico sobre las Deficiencias de Control Interno se incluye un detalle de las deficiencias y las recomendaciones que se deberían implantar procurando solucionar estas deficiencias.';

export interface CGRExecutiveDeficiency {
  numero: number | null;
  titulo: string;
  formCode: string;
  componentName: string;
  factorName: string | null;
  deficiencyType: string;
  /** Significatividad según el CPO vigente del componente (Tabla Nº 6) */
  significatividad: string;
}

export interface CGRExecutiveSampling {
  formCode: string;
  componentName: string;
  type: string; // CRITERIO | ESTADISTICO
  universo: number;
  muestra: number;
  confianza: number | null;
  riesgoAceptacion: number | null;
  errorTolerable: number | null;
  desvioEsperado: number | null;
  numeroDesvios: number | null;
  desvioMuestra: number | null;
  limiteSuperior: number | null;
  conclusion: string | null;
  metodologia: string;
  control: string | null;
}

export interface CGRExecutiveInput {
  projectName: string;
  clientName: string;
  evaluationPeriodStart: Date;
  evaluationPeriodEnd: Date;
  /** Fecha de corte de la evaluación (§7.2.1 d Alcance) */
  fechaCorte: Date;
  fechaCorteRegistrada: boolean;
  /** Fecha de emisión única del ciclo (coincide con el Informe Analítico) */
  fechaEmision: Date;
  fechaEmisionDefinitiva: boolean;
  fechaEmisionNota: string;
  generatedAt: Date;
  reportNumber: string;
  destinatarioRole: string;
  destinatarioName?: string | null;

  // d) Antecedentes
  origenOrden: string | null;
  alcance: string | null;
  categoriasObjetivos: string[];
  questionnaireCodes: string[];
  muestreos: CGRExecutiveSampling[];

  // e) Resultados / f) Conclusión
  pci: ProjectCpoResult;
  deficiencias: CGRExecutiveDeficiency[];

  // g) / h)
  strengths: string[];
  paragraphEmphasis?: string | null;
  informesResponsabilidad: string[];

  // i) Firma
  auditorName: string;
  auditorRole: string;
  auditorLicense?: string | null;
}

const pctFmt = (n: number | null) => (n === null ? null : `${n.toLocaleString('es-BO', { maximumFractionDigits: 2 })}%`);

export async function renderCGRExecutivePdf(input: CGRExecutiveInput): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: PAGE.marginTop, bottom: PAGE.marginBottom, left: PAGE.margin, right: PAGE.margin },
    bufferPages: true,
    info: {
      Title: `Informe Ejecutivo sobre la Evaluación del Proceso de Control Interno — ${input.clientName}`,
      Author: 'Delta Consult Ltda.',
      Subject: 'Informe Ejecutivo sobre la Evaluación del Proceso de Control Interno (G/CE-018 v2 §7.2.1)',
      Keywords: 'CGE, G/CE-018, NE/CE-011, control interno, auditoría gubernamental',
      Creator: 'Delta Consult Sistema Gerencial',
      CreationDate: input.generatedAt,
    },
  });

  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
  });

  const ht = `Informe Ejecutivo · ${input.clientName}`;

  renderCover(doc, input);

  newSectionPage(doc, ht);
  renderHeadingBlock(doc, input, ht);

  ensureSpace(doc, 200, ht);
  renderAntecedentes(doc, input, ht);

  newSectionPage(doc, ht);
  renderResultados(doc, input, ht);

  newSectionPage(doc, ht);
  renderConclusionLogrosEnfasis(doc, input, ht);

  ensureSpace(doc, 180, ht);
  renderFirma(doc, input);

  ensureSpace(doc, 220, ht);
  drawMarcoNormativo(doc);

  attachFooter(doc, input, ht);
  doc.end();
  return done;
}

function para(doc: PDFDoc, text: string, ht: string, opts?: { size?: number; color?: string; font?: string; indent?: number; gap?: number }): void {
  doc.fillColor(opts?.color ?? COLORS.text).font(opts?.font ?? 'Helvetica').fontSize(opts?.size ?? 10);
  const indent = opts?.indent ?? 0;
  drawFlowText(doc, text, PAGE.margin + indent, PAGE.contentWidth - indent, (opts?.size ?? 10) + 4, ht);
  doc.y += opts?.gap ?? 6;
}

function bullet(doc: PDFDoc, text: string, ht: string, accent: string = COLORS.gold): void {
  ensureSpace(doc, 16, ht);
  doc.fillColor(accent).font('Helvetica-Bold').fontSize(10);
  const y = doc.y;
  doc.text('·', PAGE.margin + 4, y, { width: 10, height: 14, lineBreak: false });
  doc.y = y;
  para(doc, text, ht, { indent: 16, gap: 2 });
}

// ── Portada ─────────────────────────────────────────────────────────────────
function renderCover(doc: PDFDoc, input: CGRExecutiveInput): void {
  drawCoverHero(
    doc,
    'Informe\nEjecutivo',
    'Informe Ejecutivo sobre la Evaluación del Proceso de Control Interno — Guía G/CE-018 v2 (Resolución CGR/295/2008).',
    input.fechaEmisionDefinitiva ? 'Auditoría Gubernamental' : 'Auditoría Gubernamental · BORRADOR',
  );
  drawCoverInfoGrid(doc, 380, [
    { label: 'Entidad evaluada', value: input.clientName },
    { label: 'Proyecto', value: input.projectName },
    { label: 'Período evaluado', value: `${formatDate(input.evaluationPeriodStart)} — ${formatDate(input.evaluationPeriodEnd)}` },
    { label: 'Fecha de corte', value: input.fechaCorteRegistrada ? formatDate(input.fechaCorte) : `${formatDate(input.fechaCorte)} (no registrada)` },
    { label: 'N° Informe', value: input.reportNumber },
    { label: input.fechaEmisionDefinitiva ? 'Fecha de emisión' : 'Fecha de emisión (borrador)', value: formatDate(input.fechaEmision) },
  ]);
  drawCoverFooter(doc, input.fechaEmision.getFullYear());
  drawWatermark(doc);
}

// ── a) Título + b) Destinatario + c) Fecha ─────────────────────────────────
function renderHeadingBlock(doc: PDFDoc, input: CGRExecutiveInput, ht: string): void {
  sectionTitle(doc, 'G/CE-018 v2 · §7.2.1 a)', 'Informe Ejecutivo sobre la Evaluación del Proceso de Control Interno');

  subsectionTitle(doc, 'b) Destinatario');
  para(doc, input.destinatarioName ? `Señor(a) ${input.destinatarioName}\n${input.destinatarioRole}\n${input.clientName}` : `Señor(a) ${input.destinatarioRole}\n${input.clientName}`, ht, { size: 10.5 });
  para(
    doc,
    'De acuerdo con el artículo 35º del Decreto Supremo N° 23215, los informes de auditoría interna se dirigen al máximo ejecutivo de la entidad y los de auditoría externa (firmas o profesionales independientes contratados) a la máxima autoridad, colegiada o no, de la entidad pública auditada.',
    ht,
    { size: 9, color: COLORS.muted, font: 'Helvetica-Oblique', gap: 14 },
  );

  subsectionTitle(doc, 'c) Fecha');
  para(doc, `El presente informe se emite en fecha ${formatDate(input.fechaEmision)}.`, ht, { size: 10.5 });
  para(
    doc,
    'La fecha de emisión limita la responsabilidad del auditor gubernamental en cuanto al conocimiento de los hechos posteriores ocurridos entre la fecha del objeto de la evaluación y la fecha de emisión del informe.',
    ht,
    { size: 9, color: COLORS.muted, font: 'Helvetica-Oblique' },
  );
  if (!input.fechaEmisionDefinitiva) {
    para(doc, input.fechaEmisionNota, ht, { size: 9, color: COLORS.defFg, font: 'Helvetica-Oblique' });
  }
  doc.y += 8;
}

// ── d) Antecedentes ─────────────────────────────────────────────────────────
function renderAntecedentes(doc: PDFDoc, input: CGRExecutiveInput, ht: string): void {
  sectionTitle(doc, 'G/CE-018 v2 · §7.2.1 d)', 'Antecedentes');

  subsectionTitle(doc, 'Orden del trabajo');
  para(
    doc,
    input.origenOrden?.trim()
      ? input.origenOrden.trim()
      : 'Origen o motivo de la evaluación: no registrado en el proyecto. Debe consignarse el origen o motivo de la orden de trabajo antes de emitir el informe definitivo.',
    ht,
    input.origenOrden?.trim() ? undefined : { color: COLORS.defFg, font: 'Helvetica-Oblique' },
  );
  doc.y += 4;

  ensureSpace(doc, 120, ht);
  subsectionTitle(doc, 'Objetivo');
  para(doc, 'El objetivo de la evaluación es determinar la eficacia del proceso de control interno.', ht);
  const cats = input.categoriasObjetivos.map((c) => CATEGORIA_OBJETIVO_LABEL[c]).filter(Boolean) as string[];
  if (cats.length > 0) {
    para(doc, 'La evaluación se relaciona con la(s) siguiente(s) categoría(s) de objetivos de la entidad, examinada(s) desde el punto de vista de los controles vigentes:', ht, { gap: 2 });
    for (const c of cats) bullet(doc, c, ht);
  } else {
    para(doc, 'Categoría(s) de objetivos examinada(s): no registrada(s) en el proyecto.', ht, { color: COLORS.defFg, font: 'Helvetica-Oblique' });
  }
  doc.y += 6;

  ensureSpace(doc, 200, ht);
  subsectionTitle(doc, 'Alcance');
  const corte = input.fechaCorteRegistrada
    ? `con fecha de corte al ${formatDate(input.fechaCorte)}`
    : `con fecha de corte al ${formatDate(input.fechaCorte)} (fin del período evaluado; fecha de corte no registrada en el proyecto)`;
  para(
    doc,
    `La evaluación de los controles se ha realizado de acuerdo con las Normas de Auditoría Gubernamental (NE/CE-011 v2) y la Guía G/CE-018 v2, ${corte}. El período utilizado para comprobar el funcionamiento de los controles corresponde al período evaluado (${formatDate(input.evaluationPeriodStart)} — ${formatDate(input.evaluationPeriodEnd)}).`,
    ht,
  );
  if (input.alcance?.trim()) para(doc, input.alcance.trim(), ht);
  if (!input.pci.completo) {
    const evaluados = input.pci.forms.filter((f) => !f.sinDatos).map((f) => `${f.formCode} ${f.componentName}`);
    para(
      doc,
      `Limitación del alcance: la evaluación comprende ${evaluados.length} de los 5 componentes del proceso de control interno (${evaluados.join('; ') || 'ninguno'}).`,
      ht,
      { color: COLORS.defFg },
    );
  }
  para(doc, 'Adicionalmente, se deja constancia de que:', ht, { gap: 2 });
  for (const t of [
    'La responsabilidad por implantar y mantener el control interno corresponde a la Dirección Superior de la entidad.',
    'La responsabilidad del auditor interno es informar oportunamente sobre la ineficacia y las deficiencias detectadas en los controles internos; o en su caso, del auditor externo, de expresar una opinión sobre la eficacia del proceso de control interno.',
    'La opinión sobre el proceso de control interno se refiere a un momento determinado.',
    'El proceso de control interno sólo provee una seguridad razonable del cumplimiento de los objetivos de la entidad debido a que pueden existir errores no detectados, cuestiones de costo-beneficio o por la posibilidad de errores humanos. También se pueden haber generado irregularidades por colusión de intereses que debido a sus características de ocultamiento pueden no ser detectadas por los procedimientos desarrollados.',
  ]) bullet(doc, t, ht);
  doc.y += 6;

  ensureSpace(doc, 160, ht);
  subsectionTitle(doc, 'Metodología');
  para(
    doc,
    `Se aplicaron los cuestionarios de la Guía G/CE-018 v2 (${input.questionnaireCodes.join(', ') || '—'}) para relevar el diseño de los controles (respuestas SI / NO / N/A, con referencias a papeles de trabajo) y se efectuaron pruebas de cumplimiento para comprobar su funcionamiento. La eficacia de cada control se calificó con "0" o "1" conforme al §5.16.2 f) de la Guía; con ello se determinó el Valor Óptimo (VO), el Valor Real (VR) y la Calificación Proporcional Obtenida (CPO) de cada factor, subcomponente y componente, aplicando el Factor de Corrección (FC) del cuadro resumen del Proceso de Control Interno y los niveles de eficacia de la Tabla Nº 4.`,
    ht,
  );
  if (input.muestreos.length === 0) {
    para(doc, 'No se registraron procedimientos de muestreo en el sistema para esta evaluación; las pruebas de cumplimiento se documentan en los papeles de trabajo.', ht, { color: COLORS.muted, font: 'Helvetica-Oblique' });
  } else {
    para(doc, 'Para la obtención de evidencias sobre el funcionamiento de los controles se diseñaron las siguientes muestras (§6.4):', ht, { gap: 2 });
    for (const m of input.muestreos) {
      const parts: string[] = [];
      parts.push(m.type === 'ESTADISTICO' ? 'Muestreo estadístico de atributos' : 'Muestreo a criterio del auditor');
      parts.push(`universo ${m.universo.toLocaleString('es-BO')}, muestra ${m.muestra.toLocaleString('es-BO')}`);
      if (m.riesgoAceptacion !== null) parts.push(`riesgo de aceptación incorrecta ${pctFmt(m.riesgoAceptacion)}`);
      else if (m.confianza !== null) parts.push(`confianza ${pctFmt(m.confianza)}`);
      if (m.errorTolerable !== null) parts.push(`desvío máximo aceptable ${pctFmt(m.errorTolerable)}`);
      if (m.desvioEsperado !== null) parts.push(`desvío esperado ${pctFmt(m.desvioEsperado)}`);
      if (m.numeroDesvios !== null) parts.push(`${m.numeroDesvios} desvío(s)${m.desvioMuestra !== null ? ` (${pctFmt(m.desvioMuestra)} de la muestra)` : ''}`);
      if (m.limiteSuperior !== null) parts.push(`límite superior ${pctFmt(m.limiteSuperior)}`);
      if (m.conclusion) parts.push(`resultado ${m.conclusion === 'ACEPTABLE' ? 'aceptable' : 'inaceptable'}`);
      const head = `${m.formCode} ${m.componentName}${m.control ? ` — control ${m.control}` : ''}: `;
      bullet(doc, `${head}${parts.join('; ')}. ${m.metodologia}`, ht);
    }
  }
}

// ── e) Resultados ───────────────────────────────────────────────────────────
const BUCKETS: Array<{ key: string; title: string; accent: string }> = [
  { key: 'MUY_SIGNIFICATIVAS', title: 'Deficiencias muy significativas', accent: COLORS.defAccent },
  { key: 'SIGNIFICATIVAS', title: 'Deficiencias significativas', accent: COLORS.gold },
  { key: 'NO_SIGNIFICATIVAS', title: 'Otras deficiencias', accent: COLORS.satAccent },
];

function renderResultados(doc: PDFDoc, input: CGRExecutiveInput, ht: string): void {
  const pci = input.pci;
  sectionTitle(
    doc,
    'G/CE-018 v2 · §7.2.1 e)',
    'Resultados de la Evaluación',
    pci.cpo === null
      ? 'Sin componentes evaluados con datos.'
      : `CPO del Proceso de Control Interno: ${pci.cpo.toFixed(4)}${pci.completo ? '' : ' (PARCIAL)'} · ${NIVEL_LABEL[pci.nivel ?? ''] ?? '—'}.`,
  );

  if (!pci.completo) {
    const faltan = [...pci.formsFaltantes, ...pci.formsSinDatos];
    doc.y = drawCallout(
      doc,
      doc.y,
      'Evaluación incompleta del Proceso de Control Interno',
      `Solo ${pci.n} de los 5 componentes cuentan con diagnóstico vigente con controles calificables. Componentes no evaluados: ${faltan.join(', ') || '—'}. El CPO presentado es parcial (n = ${pci.n}) y no constituye una conclusión sobre el PCI completo.`,
      'critical',
    );
  }

  renderCuadroResumen(doc, input, ht);

  // KPIs — cantidad de DEFICIENCIAS por significatividad (no de componentes)
  ensureSpace(doc, 110, ht);
  const tally: Record<string, number> = { MUY_SIGNIFICATIVAS: 0, SIGNIFICATIVAS: 0, NO_SIGNIFICATIVAS: 0 };
  for (const d of input.deficiencias) tally[d.significatividad] = (tally[d.significatividad] ?? 0) + 1;
  const gap = 10;
  const tileW = (PAGE.contentWidth - gap * 2) / 3;
  const tileY = doc.y;
  drawKpiTile(doc, PAGE.margin, tileY, tileW, 76, String(tally.MUY_SIGNIFICATIVAS), 'Muy significativas', { accent: 'risk', sublabel: 'Componentes con CPO < 0.34' });
  drawKpiTile(doc, PAGE.margin + tileW + gap, tileY, tileW, 76, String(tally.SIGNIFICATIVAS), 'Significativas', { accent: 'gold', sublabel: 'Componentes con 0.34 <= CPO < 0.67' });
  drawKpiTile(doc, PAGE.margin + (tileW + gap) * 2, tileY, tileW, 76, String(tally.NO_SIGNIFICATIVAS), 'Otras', { accent: 'success', sublabel: 'Componentes con CPO >= 0.67' });
  doc.y = tileY + 76 + 16;

  para(
    doc,
    'Las deficiencias se agrupan según la significatividad que corresponde al CPO del componente (Tabla Nº 6), mencionando el componente y el subcomponente o factor. Se incluyen los títulos de las deficiencias de funcionamiento (eficacia) y de diseño de los controles.',
    ht,
    { size: 9.5, color: COLORS.textSoft },
  );

  for (const b of BUCKETS) renderBucket(doc, input, b, ht);

  ensureSpace(doc, 60, ht);
  doc.y += 4;
  para(doc, FRASE_INFORME_ANALITICO, ht, { font: 'Helvetica-Bold', color: COLORS.navy });
}

function renderCuadroResumen(doc: PDFDoc, input: CGRExecutiveInput, ht: string): void {
  ensureSpace(doc, 190, ht);
  subsectionTitle(doc, 'Cuadro resumen de la Evaluación del Proceso de Control Interno', 'VO = valor óptimo · FC = (Total VO / n) / VO · VOP = VO × FC · VRP = CPO × VOP · CPO PCI = Total VRP / Total VOP');
  const cols = [
    { label: 'Componente', width: 175 },
    { label: 'VO', width: 42 },
    { label: 'FC', width: 55 },
    { label: 'VOP', width: 55 },
    { label: 'CPO', width: 55 },
    { label: 'VRP', width: 55 },
    { label: 'Nivel', width: 58.28 },
  ];
  let y = drawTableHeader(doc, cols, PAGE.margin, doc.y);
  const rowH = 20;
  const fmt = (n: number | null, d = 4) => (n === null ? '—' : n.toFixed(d));
  const rows = input.pci.forms;
  rows.forEach((f, idx) => {
    if (y + rowH > PAGE.height - PAGE.marginBottom) {
      doc.addPage();
      drawHeaderStrip(doc, ht);
      y = drawTableHeader(doc, cols, PAGE.margin, PAGE.marginTop);
    }
    drawTableRow(doc, PAGE.margin, y, cols, rowH, idx % 2 === 1, (cx, cy, i) => {
      const vals = [
        `${f.formCode} ${f.componentName}`,
        String(f.vo),
        fmt(f.fc),
        fmt(f.vop, 2),
        fmt(f.cpo),
        fmt(f.vrp, 2),
        f.sinDatos ? 'Sin datos' : (NIVEL_LABEL[f.nivel ?? ''] ?? '—'),
      ];
      doc.fillColor(i === 0 ? COLORS.navy : COLORS.text).font(i === 0 ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
      doc.text(vals[i]!, cx + 6, cy + 6, { width: cols[i]!.width - 12, height: 10, lineBreak: false, ellipsis: true, align: i === 0 ? 'left' : 'right' });
    });
    y += rowH;
  });
  const missing = input.pci.formsFaltantes.filter((c) => !rows.some((r) => r.formCode === c));
  for (const c of missing) {
    drawTableRow(doc, PAGE.margin, y, cols, rowH, false, (cx, cy, i) => {
      doc.fillColor(COLORS.muted).font('Helvetica-Oblique').fontSize(8);
      const v = i === 0 ? `${c} (no aplicado)` : i === 6 ? 'No evaluado' : '—';
      doc.text(v, cx + 6, cy + 6, { width: cols[i]!.width - 12, height: 10, lineBreak: false, ellipsis: true, align: i === 0 ? 'left' : 'right' });
    });
    y += rowH;
  }
  // Totales
  doc.rect(PAGE.margin, y, PAGE.contentWidth, rowH).fill(COLORS.bgSoft);
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(8.5);
  doc.text(`Totales (n = ${input.pci.n} componente(s) evaluado(s))`, PAGE.margin + 6, y + 6, { width: 220, height: 10, lineBreak: false });
  doc.text(
    `VO ${input.pci.totalVO} · VOP ${input.pci.totalVOP.toFixed(2)} · VRP ${input.pci.totalVRP.toFixed(2)} · CPO PCI ${input.pci.cpo === null ? '—' : input.pci.cpo.toFixed(4)}`,
    PAGE.margin + 220,
    y + 6,
    { width: PAGE.contentWidth - 226, height: 10, lineBreak: false, align: 'right' },
  );
  doc.y = y + rowH + 14;
}

function renderBucket(doc: PDFDoc, input: CGRExecutiveInput, b: { key: string; title: string; accent: string }, ht: string): void {
  const items = input.deficiencias.filter((d) => d.significatividad === b.key);
  ensureSpace(doc, 70, ht);
  subsectionTitle(doc, b.title);
  if (items.length === 0) {
    para(doc, 'No se identificaron deficiencias en este nivel.', ht, { size: 9.5, color: COLORS.muted, font: 'Helvetica-Oblique', gap: 8 });
    return;
  }
  // Agrupar por componente → factor
  const byComp = new Map<string, CGRExecutiveDeficiency[]>();
  for (const d of items) {
    const k = `${d.formCode} ${d.componentName}`;
    byComp.set(k, [...(byComp.get(k) ?? []), d]);
  }
  for (const [comp, defs] of byComp) {
    ensureSpace(doc, 50, ht);
    const y = doc.y;
    doc.rect(PAGE.margin, y, 3, 14).fill(b.accent);
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(10.5);
    doc.text(`Componente: ${comp}`, PAGE.margin + 10, y + 2, { width: PAGE.contentWidth - 10, height: 14, lineBreak: false, ellipsis: true });
    doc.y = y + 20;
    const byFactor = new Map<string, CGRExecutiveDeficiency[]>();
    for (const d of defs) byFactor.set(d.factorName ?? '—', [...(byFactor.get(d.factorName ?? '—') ?? []), d]);
    for (const [factor, fdefs] of byFactor) {
      para(doc, `Factor o subcomponente: ${factor}`, ht, { size: 9.5, font: 'Helvetica-Oblique', color: COLORS.textSoft, indent: 10, gap: 2 });
      for (const d of fdefs) {
        const h = d.numero !== null ? `H${d.numero}. ` : '';
        ensureSpace(doc, 16, ht);
        doc.fillColor(b.accent).font('Helvetica-Bold').fontSize(10);
        const by = doc.y;
        doc.text('·', PAGE.margin + 14, by, { width: 10, height: 14, lineBreak: false });
        doc.y = by;
        const tipo = TIPO_DEF_LABEL[d.deficiencyType] ?? d.deficiencyType;
        const titulo = d.titulo.startsWith(tipo) ? d.titulo : `${d.titulo} (${tipo})`;
        para(doc, `${h}${titulo}`, ht, { size: 9.5, indent: 26, gap: 2 });
      }
      doc.y += 4;
    }
  }
  doc.y += 6;
}

// ── f) Conclusión + g) Logros + h) Énfasis ─────────────────────────────────
function renderConclusionLogrosEnfasis(doc: PDFDoc, input: CGRExecutiveInput, ht: string): void {
  sectionTitle(doc, 'G/CE-018 v2 · §7.2.1 f-h)', 'Conclusión, Logros y Párrafo de Énfasis');

  subsectionTitle(doc, 'f) Conclusión del Auditor Gubernamental');
  const pci = input.pci;
  if (pci.completo && pci.nivel) {
    const variant = pci.nivel === 'EFICAZ' ? 'success' : pci.nivel === 'INEFICAZ' ? 'critical' : 'warning';
    doc.y = drawCallout(doc, doc.y, `${NIVEL_LABEL[pci.nivel]} (CPO ${pci.cpo!.toFixed(4)})`, CONCLUSION_GUIA[pci.nivel]!, variant);
    para(
      doc,
      'La conclusión se fundamenta en las deficiencias mencionadas en el párrafo de resultados de la evaluación y en el nivel de eficacia que surge de los cuestionarios aplicados (Tabla Nº 4).',
      ht,
      { size: 9, color: COLORS.muted, font: 'Helvetica-Oblique' },
    );
  } else {
    const faltan = [...pci.formsFaltantes, ...pci.formsSinDatos];
    doc.y = drawCallout(
      doc,
      doc.y,
      'Conclusión sobre el PCI no emitida — evaluación incompleta',
      `No se emite conclusión sobre la eficacia del Proceso de Control Interno en su conjunto porque no se evaluaron los 5 componentes (pendientes: ${faltan.join(', ') || '—'}). ` +
        (pci.cpo !== null && pci.nivel
          ? `Con carácter indicativo, el CPO de los ${pci.n} componente(s) evaluado(s) es ${pci.cpo.toFixed(4)} (${NIVEL_LABEL[pci.nivel]}).`
          : 'No hay componentes evaluados con datos.'),
      'critical',
    );
  }

  if (input.strengths.length > 0) {
    ensureSpace(doc, 80, ht);
    subsectionTitle(doc, 'g) Reconocimiento de logros significativos');
    for (const s of input.strengths) bullet(doc, s, ht, COLORS.satAccent);
    doc.y += 8;
  }

  ensureSpace(doc, 100, ht);
  subsectionTitle(doc, 'h) Párrafo de énfasis');
  para(
    doc,
    input.paragraphEmphasis?.trim() ||
      'Se sugiere a la Máxima Autoridad Ejecutiva instruir el cumplimiento oportuno de las recomendaciones incluidas en el Informe Analítico sobre las Deficiencias de Control Interno y presentar el cronograma de implantación de las recomendaciones aceptadas.',
    ht,
  );
  if (input.informesResponsabilidad.length > 0) {
    para(doc, 'Producto de esta evaluación se originaron o están en proceso de elaboración los siguientes informes de responsabilidad:', ht, { gap: 2 });
    for (const r of input.informesResponsabilidad) bullet(doc, r, ht);
  } else {
    para(doc, 'No se registraron informes de responsabilidad originados en esta evaluación ni en proceso de elaboración.', ht);
  }
}

// ── i) Firma ────────────────────────────────────────────────────────────────
function renderFirma(doc: PDFDoc, input: CGRExecutiveInput): void {
  doc.y += 16;
  sectionTitle(doc, 'G/CE-018 v2 · §7.2.1 i)', 'Firma');
  const roleLine = input.auditorLicense
    ? `${input.auditorRole} · Reg. Profesional N° ${input.auditorLicense}`
    : `${input.auditorRole} · Reg. Profesional N° (no registrado)`;
  drawSignatureBlock(doc, doc.y + 8, [{ name: input.auditorName, role: roleLine }]);
  doc.y += 110;
}

function attachFooter(doc: PDFDoc, input: CGRExecutiveInput, headerTitle: string): void {
  const range = doc.bufferedPageRange();
  const ref = `${input.reportNumber} · ${formatDateShort(input.fechaEmision)}${input.fechaEmisionDefinitiva ? '' : ' · BORRADOR'}`;
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    if (i === 0) continue;
    drawHeaderStrip(doc, headerTitle);
    drawFooter(doc, i + 1, range.count, ref);
  }
}
