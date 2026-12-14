/**
 * Informe Analítico sobre las Deficiencias de Control Interno
 * Estructura oficial G/CE-018 v2 §7.2.2 (p. 83-89) + Tabla Nº 7 (numeración H#/R#).
 *  a) Título · b) Destinatario · c) Fecha (= Informe Ejecutivo) · d) Deficiencias con
 *  Condición/Criterio/Causa/Efecto agrupadas por significatividad → componente → factor ·
 *  e) Recomendaciones R# · f) Comentarios de los servidores públicos responsables y
 *  opinión de los responsables superiores · g) Firma. Anexo: seguimiento (§7.4).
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
import { TIPO_DEF_LABEL } from './executive-report-cgr.js';

type PDFDoc = PDFKit.PDFDocument;

const SIG_ACCENT: Record<string, string> = {
  MUY_SIGNIFICATIVAS: COLORS.defAccent,
  SIGNIFICATIVAS: COLORS.gold,
  NO_SIGNIFICATIVAS: COLORS.satAccent,
};

/** §7.2.2 d) — subtítulos literales de la guía (p. 86). */
const BUCKETS: Array<{ key: string; title: string }> = [
  { key: 'MUY_SIGNIFICATIVAS', title: 'Deficiencias muy significativas' },
  { key: 'SIGNIFICATIVAS', title: 'Deficiencias significativas' },
  { key: 'NO_SIGNIFICATIVAS', title: 'Deficiencias no significativas' },
];

export interface CGRDeficiencyDetail {
  id: string;
  numero: number | null;
  formCode: string;
  componentName: string;
  factorName: string | null;
  deficiencyType: string;
  significatividad: string;
  titulo: string;
  condicion: string;
  criterio: string;
  causa: string;
  efecto: string;
  recomendacion: string | null;
  comentariosResponsables: string | null;
  opinionResponsables: string | null;
  recomendacionAceptada: boolean | null;
  fechaImplantacion: Date | null;
}

export interface CGRAnalyticalInput {
  projectName: string;
  clientName: string;
  evaluationPeriodStart: Date;
  evaluationPeriodEnd: Date;
  /** Fecha de emisión única del ciclo — coincide con el Informe Ejecutivo (§7.2.2 c) */
  fechaEmision: Date;
  fechaEmisionDefinitiva: boolean;
  fechaEmisionNota: string;
  generatedAt: Date;
  reportNumber: string;
  reportNumberEjecutivo: string;
  destinatarioRole: string;
  destinatarioName?: string | null;

  deficiencies: CGRDeficiencyDetail[];

  auditorName: string;
  auditorRole: string;
  auditorLicense?: string | null;
}

export async function renderCGRAnalyticalPdf(input: CGRAnalyticalInput): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: PAGE.marginTop, bottom: PAGE.marginBottom, left: PAGE.margin, right: PAGE.margin },
    bufferPages: true,
    info: {
      Title: `Informe Analítico sobre las Deficiencias de Control Interno — ${input.clientName}`,
      Author: 'Delta Consult Ltda.',
      Subject: 'Informe Analítico sobre las Deficiencias de Control Interno (G/CE-018 v2 §7.2.2)',
      Keywords: 'CGE, G/CE-018, NE/CE-011, deficiencias, control interno',
      Creator: 'Delta Consult Sistema Gerencial',
      CreationDate: input.generatedAt,
    },
  });

  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
  });

  const ht = `Informe Analítico · ${input.clientName}`;

  renderCover(doc, input);

  newSectionPage(doc, ht);
  renderHeadingBlock(doc, input, ht);

  newSectionPage(doc, ht);
  renderDeficiencias(doc, input, ht);

  ensureSpace(doc, 180, ht);
  renderFirma(doc, input);

  newSectionPage(doc, ht);
  renderSeguimiento(doc, input, ht);

  ensureSpace(doc, 200, ht);
  drawMarcoNormativo(doc);

  attachFooter(doc, input, ht);
  doc.end();
  return done;
}

function para(doc: PDFDoc, text: string, ht: string, opts?: { size?: number; color?: string; font?: string; indent?: number; gap?: number }): void {
  doc.fillColor(opts?.color ?? COLORS.text).font(opts?.font ?? 'Helvetica').fontSize(opts?.size ?? 10);
  const indent = opts?.indent ?? 0;
  drawFlowText(doc, text, PAGE.margin + indent, PAGE.contentWidth - indent, (opts?.size ?? 10) + 3.5, ht);
  doc.y += opts?.gap ?? 6;
}

function renderCover(doc: PDFDoc, input: CGRAnalyticalInput): void {
  drawCoverHero(
    doc,
    'Informe\nAnalítico',
    'Informe Analítico sobre las Deficiencias de Control Interno — Guía G/CE-018 v2 (Resolución CGR/295/2008).',
    input.fechaEmisionDefinitiva ? 'Auditoría Gubernamental' : 'Auditoría Gubernamental · BORRADOR',
  );
  drawCoverInfoGrid(doc, 380, [
    { label: 'Entidad evaluada', value: input.clientName },
    { label: 'Proyecto', value: input.projectName },
    { label: 'Período evaluado', value: `${formatDate(input.evaluationPeriodStart)} — ${formatDate(input.evaluationPeriodEnd)}` },
    { label: 'Deficiencias', value: String(input.deficiencies.length) },
    { label: 'N° Informe', value: input.reportNumber },
    { label: input.fechaEmisionDefinitiva ? 'Fecha de emisión' : 'Fecha de emisión (borrador)', value: formatDate(input.fechaEmision) },
  ]);
  drawCoverFooter(doc, input.fechaEmision.getFullYear());
  drawWatermark(doc);
}

function renderHeadingBlock(doc: PDFDoc, input: CGRAnalyticalInput, ht: string): void {
  sectionTitle(doc, 'G/CE-018 v2 · §7.2.2 a)', 'Informe Analítico sobre las Deficiencias de Control Interno');

  subsectionTitle(doc, 'b) Destinatario');
  para(doc, input.destinatarioName ? `Señor(a) ${input.destinatarioName}\n${input.destinatarioRole}\n${input.clientName}` : `Señor(a) ${input.destinatarioRole}\n${input.clientName}`, ht, { size: 10.5, gap: 12 });

  subsectionTitle(doc, 'c) Fecha');
  para(
    doc,
    `El presente informe se emite en fecha ${formatDate(input.fechaEmision)}, coincidente con la fecha del Informe Ejecutivo sobre la Evaluación del Proceso de Control Interno (${input.reportNumberEjecutivo}).`,
    ht,
    { size: 10.5 },
  );
  if (!input.fechaEmisionDefinitiva) para(doc, input.fechaEmisionNota, ht, { size: 9, color: COLORS.defFg, font: 'Helvetica-Oblique' });
  doc.y += 8;

  para(
    doc,
    'Cada deficiencia se expone con sus cuatro atributos —condición, criterio, causa y efecto— (§7.2.2 d), acompañada de la recomendación correspondiente (§7.2.2 e), los comentarios de los servidores públicos responsables de las operaciones y la opinión de los responsables superiores (§7.2.2 f). Deficiencias y recomendaciones se numeran correlativamente (H1, R1, H2, R2…) conforme a la Tabla Nº 7, para su identificación y seguimiento.',
    ht,
    { size: 9, color: COLORS.muted, font: 'Helvetica-Oblique' },
  );
}

function renderDeficiencias(doc: PDFDoc, input: CGRAnalyticalInput, ht: string): void {
  sectionTitle(doc, 'G/CE-018 v2 · §7.2.2 d-f)', 'Deficiencias, Recomendaciones y Comentarios', `${input.deficiencies.length} deficiencia(s) de control interno.`);

  const tally: Record<string, number> = { MUY_SIGNIFICATIVAS: 0, SIGNIFICATIVAS: 0, NO_SIGNIFICATIVAS: 0 };
  for (const d of input.deficiencies) tally[d.significatividad] = (tally[d.significatividad] ?? 0) + 1;
  const gap = 10;
  const tileW = (PAGE.contentWidth - gap * 2) / 3;
  const tileY = doc.y;
  drawKpiTile(doc, PAGE.margin, tileY, tileW, 76, String(tally.MUY_SIGNIFICATIVAS), 'Muy significativas', { accent: 'risk', sublabel: 'Componentes con CPO < 0.34' });
  drawKpiTile(doc, PAGE.margin + tileW + gap, tileY, tileW, 76, String(tally.SIGNIFICATIVAS), 'Significativas', { accent: 'gold', sublabel: 'Componentes con 0.34 <= CPO < 0.67' });
  drawKpiTile(doc, PAGE.margin + (tileW + gap) * 2, tileY, tileW, 76, String(tally.NO_SIGNIFICATIVAS), 'No significativas', { accent: 'success', sublabel: 'Componentes con CPO >= 0.67' });
  doc.y = tileY + 76 + 18;

  for (const b of BUCKETS) {
    const items = input.deficiencies.filter((d) => d.significatividad === b.key);
    ensureSpace(doc, 80, ht);
    subsectionTitle(doc, b.title);
    if (items.length === 0) {
      para(doc, 'No se identificaron deficiencias en este nivel.', ht, { size: 9.5, color: COLORS.muted, font: 'Helvetica-Oblique', gap: 10 });
      continue;
    }
    let lastComp = '';
    let lastFactor = '';
    for (const d of items) {
      const comp = `${d.formCode} ${d.componentName}`;
      if (comp !== lastComp) {
        ensureSpace(doc, 80, ht);
        para(doc, `Componente: ${comp}`, ht, { size: 11, font: 'Helvetica-Bold', color: COLORS.navy, gap: 2 });
        lastComp = comp;
        lastFactor = '';
      }
      const factor = d.factorName ?? '—';
      if (factor !== lastFactor) {
        para(doc, `Factor o subcomponente: ${factor}`, ht, { size: 9.5, font: 'Helvetica-Oblique', color: COLORS.textSoft, gap: 4 });
        lastFactor = factor;
      }
      renderDeficiency(doc, d, ht);
    }
  }
}

function renderDeficiency(doc: PDFDoc, d: CGRDeficiencyDetail, ht: string): void {
  const accent = SIG_ACCENT[d.significatividad] ?? COLORS.navyMid;
  const h = d.numero !== null ? `H${d.numero}` : 'H—';
  const r = d.numero !== null ? `R${d.numero}` : 'R—';

  ensureSpace(doc, 120, ht);
  const y = doc.y;
  doc.rect(PAGE.margin, y, PAGE.contentWidth, 18).fill(COLORS.navy);
  doc.rect(PAGE.margin, y, 4, 18).fill(accent);
  doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(9);
  doc.text(`Deficiencia ${h}`, PAGE.margin + 10, y + 5, { width: 110, height: 10, lineBreak: false });
  doc.fillColor('#c7d2e3').font('Helvetica').fontSize(8);
  doc.text(TIPO_DEF_LABEL[d.deficiencyType] ?? d.deficiencyType, PAGE.margin + 120, y + 5.5, { width: PAGE.contentWidth - 130, height: 10, lineBreak: false, align: 'right', ellipsis: true });
  doc.y = y + 24;
  para(doc, d.titulo, ht, { size: 10.5, font: 'Helvetica-Bold', color: COLORS.ink, gap: 4 });

  attr(doc, 'a) Condición', d.condicion, ht);
  attr(doc, 'b) Criterio', d.criterio, ht);
  attr(doc, 'c) Causa', d.causa, ht);
  attr(doc, 'd) Efecto', d.efecto, ht);
  attr(doc, `Recomendación ${r}`, d.recomendacion ?? '', ht, COLORS.satAccent);
  attr(
    doc,
    'Comentarios de los servidores públicos responsables',
    d.comentariosResponsables?.trim() || 'Sin comentarios registrados.',
    ht,
    COLORS.navyLight,
    !d.comentariosResponsables?.trim(),
  );
  const aceptacion =
    d.recomendacionAceptada === true
      ? `Recomendación ${r} ACEPTADA por la Dirección Superior.`
      : d.recomendacionAceptada === false
        ? `Recomendación ${r} NO ACEPTADA por la Dirección Superior.`
        : `Aceptación de la recomendación ${r}: pendiente de pronunciamiento de la Dirección Superior.`;
  const implantacion = d.fechaImplantacion ? ` Fecha comprometida de implantación: ${formatDate(d.fechaImplantacion)}.` : '';
  attr(
    doc,
    'Opinión de los responsables superiores',
    `${d.opinionResponsables?.trim() ? `${d.opinionResponsables.trim()}\n` : ''}${aceptacion}${implantacion}`,
    ht,
    COLORS.navyLight,
  );
  doc.y += 10;
}

function attr(doc: PDFDoc, label: string, body: string, ht: string, accent: string = COLORS.goldDeep, muted = false): void {
  ensureSpace(doc, 40, ht);
  doc.fillColor(accent).font('Helvetica-Bold').fontSize(8.5);
  const y = doc.y;
  doc.text(label, PAGE.margin + 4, y, { width: PAGE.contentWidth - 8, height: 11, lineBreak: false });
  doc.y = y + 12;
  const empty = !body.trim();
  para(doc, empty ? '(No documentado)' : body, ht, {
    size: 9.5,
    indent: 8,
    gap: 4,
    color: empty ? COLORS.defFg : muted ? COLORS.muted : COLORS.text,
    font: empty || muted ? 'Helvetica-Oblique' : 'Helvetica',
  });
}

function renderFirma(doc: PDFDoc, input: CGRAnalyticalInput): void {
  doc.y += 16;
  sectionTitle(doc, 'G/CE-018 v2 · §7.2.2 g)', 'Firma');
  const roleLine = input.auditorLicense
    ? `${input.auditorRole} · Reg. Profesional N° ${input.auditorLicense}`
    : `${input.auditorRole} · Reg. Profesional N° (no registrado)`;
  drawSignatureBlock(doc, doc.y + 8, [{ name: input.auditorName, role: roleLine }]);
  doc.y += 110;
}

/** Anexo: relación de recomendaciones para el seguimiento (§7.4). */
function renderSeguimiento(doc: PDFDoc, input: CGRAnalyticalInput, ht: string): void {
  sectionTitle(
    doc,
    'G/CE-018 v2 · §7.4',
    'Anexo — Relación de recomendaciones para seguimiento',
    'Base para verificar la implantación de las recomendaciones aceptadas según el cronograma presentado por la Dirección Superior.',
  );
  const cols = [
    { label: 'Def.', width: 40 },
    { label: 'Rec.', width: 40 },
    { label: 'Componente', width: 120 },
    { label: 'Título', width: 165.28 },
    { label: 'Aceptada', width: 60 },
    { label: 'Implantación', width: 70 },
  ];
  let y = drawTableHeader(doc, cols, PAGE.margin, doc.y);
  const rowH = 20;
  input.deficiencies.forEach((d, idx) => {
    if (y + rowH > PAGE.height - PAGE.marginBottom) {
      doc.addPage();
      drawHeaderStrip(doc, ht);
      y = drawTableHeader(doc, cols, PAGE.margin, PAGE.marginTop);
    }
    drawTableRow(doc, PAGE.margin, y, cols, rowH, idx % 2 === 1, (cx, cy, i) => {
      const vals = [
        d.numero !== null ? `H${d.numero}` : '—',
        d.numero !== null ? `R${d.numero}` : '—',
        `${d.formCode} ${d.componentName}`,
        d.titulo,
        d.recomendacionAceptada === true ? 'Sí' : d.recomendacionAceptada === false ? 'No' : 'Pendiente',
        d.fechaImplantacion ? formatDateShort(d.fechaImplantacion) : '—',
      ];
      doc.fillColor(i < 2 ? COLORS.navy : COLORS.text).font(i < 2 ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
      doc.text(vals[i]!, cx + 6, cy + 6, { width: cols[i]!.width - 12, height: 10, lineBreak: false, ellipsis: true });
    });
    y += rowH;
  });
  doc.y = y + 16;
  doc.fillColor(COLORS.muted).font('Helvetica-Oblique').fontSize(8.5);
  drawFlowText(doc, 'El título completo de cada deficiencia se expone en el cuerpo del informe; en esta tabla puede aparecer abreviado.', PAGE.margin, PAGE.contentWidth, 12, ht);
}

function attachFooter(doc: PDFDoc, input: CGRAnalyticalInput, headerTitle: string): void {
  const range = doc.bufferedPageRange();
  const ref = `${input.reportNumber} · ${formatDateShort(input.fechaEmision)}${input.fechaEmisionDefinitiva ? '' : ' · BORRADOR'}`;
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    if (i === 0) continue;
    drawHeaderStrip(doc, headerTitle);
    drawFooter(doc, i + 1, range.count, ref);
  }
}
