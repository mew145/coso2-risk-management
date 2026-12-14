/**
 * Tokens compartidos + drawing helpers profesionales.
 * Reglas: TODOS los doc.text usan width finito + height finito + lineBreak:false para evitar
 * que PDFKit's LineWrapper genere page breaks espurios. Posiciones absolutas (x,y) en todos lados.
 */
import { drawRealLogo } from './logos.js';

export const COLORS = {
  navy: '#0F2440',
  navyMid: '#1B3A5C',
  navyLight: '#2a5384',
  navySoft: '#3d6b9a',
  gold: '#E8A838',
  goldDeep: '#C68A1F',
  goldSoft: '#F5C668',
  ink: '#0F172A',
  text: '#1f2937',
  textSoft: '#374151',
  muted: '#6b7280',
  subtle: '#9ca3af',
  faint: '#cbd5e1',
  border: '#e5e7eb',
  borderStrong: '#d1d5db',
  bg: '#ffffff',
  bgAlt: '#f8fafc',
  bgSoft: '#f1f5f9',
  bgPanel: '#f5f7fa',
  defBg: '#fee2e2',
  defFg: '#b91c1c',
  defAccent: '#dc2626',
  accBg: '#fef3c7',
  accFg: '#92400e',
  accAccent: '#d97706',
  satBg: '#d1fae5',
  satFg: '#065f46',
  satAccent: '#10b981',
  naBg: '#f3f4f6',
  naFg: '#6b7280',
  riskBajo: '#10b981',
  riskMedio: '#f59e0b',
  riskAlto: '#f97316',
  riskCritico: '#dc2626',
  kriGreen: '#10b981',
  kriYellow: '#f59e0b',
  kriRed: '#ef4444',
} as const;

export const PAGE = {
  width: 595.28,
  height: 841.89,
  margin: 50,
  marginTop: 70,
  marginBottom: 60,
  contentWidth: 495.28,
} as const;

type PDFDoc = PDFKit.PDFDocument;

/**
 * Helper text seguro — siempre lineBreak:false y height limit. Posición x,y absoluta.
 */
function safeText(doc: PDFDoc, text: string, x: number, y: number, w: number, h: number, opts?: { align?: 'left' | 'right' | 'center'; characterSpacing?: number; ellipsis?: boolean }): void {
  doc.text(text, x, y, {
    width: w,
    height: h,
    lineBreak: false,
    ellipsis: opts?.ellipsis ?? true,
    align: opts?.align ?? 'left',
    characterSpacing: opts?.characterSpacing ?? 0,
  });
}

export function drawRealLogoMark(doc: PDFDoc, x: number, y: number, size: number, variant: 'gold' | 'navy' = 'gold'): void {
  drawRealLogo(doc, x, y, size, variant);
}

export function drawBrandLockup(doc: PDFDoc, x: number, y: number, opts?: { compact?: boolean; light?: boolean; large?: boolean }): void {
  const compact = opts?.compact ?? false;
  const large = opts?.large ?? false;
  const light = opts?.light ?? false;
  const size = large ? 50 : compact ? 20 : 32;
  drawRealLogo(doc, x, y, size, light ? 'gold' : 'navy');
  const textColor = light ? '#ffffff' : COLORS.navy;
  const subColor = light ? '#a8b5cc' : COLORS.muted;
  const textX = x + size + 12;
  doc.fillColor(textColor).font('Helvetica-Bold').fontSize(large ? 18 : compact ? 9.5 : 12);
  safeText(doc, 'DELTA CONSULT', textX, y + (large ? 10 : compact ? 5 : 6), 240, 24, { characterSpacing: large ? 2.5 : 1.5 });
  if (!compact) {
    doc.fillColor(subColor).font('Helvetica').fontSize(large ? 8.5 : 7.5);
    safeText(doc, large ? 'AUDITORÍA · CONTROL INTERNO · COSO II' : 'AUDITORÍA · COSO II', textX, y + (large ? 34 : 22), 280, 14, { characterSpacing: large ? 1.8 : 1.2 });
  }
}

export function drawHeaderStrip(doc: PDFDoc, title: string): void {
  drawRealLogo(doc, PAGE.margin, 24, 16, 'navy');
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(9);
  safeText(doc, 'DELTA CONSULT', PAGE.margin + 22, 28, 200, 14, { characterSpacing: 1.5 });
  // Chip de clasificación + título corto a la derecha
  const chipW = 86;
  const chipX = PAGE.width - PAGE.margin - chipW;
  doc.roundedRect(chipX, 25, chipW, 14, 7).fill(COLORS.defBg);
  doc.fillColor(COLORS.defFg).font('Helvetica-Bold').fontSize(6.5);
  safeText(doc, 'CONFIDENCIAL', chipX, 29.5, chipW, 9, { align: 'center', characterSpacing: 1.2 });
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8);
  safeText(doc, title.toUpperCase(), chipX - 250 - 10, 30, 250, 14, { align: 'right', characterSpacing: 1.2 });
  doc.moveTo(PAGE.margin, 50).lineTo(PAGE.width - PAGE.margin, 50).lineWidth(0.5).strokeColor(COLORS.borderStrong).stroke();
  doc.moveTo(PAGE.margin, 50).lineTo(PAGE.margin + 36, 50).lineWidth(2).strokeColor(COLORS.gold).stroke();
}

export function drawFooter(doc: PDFDoc, pageNum: number, totalPages: number, ref: string): void {
  const fy = PAGE.height - 35;
  doc.moveTo(PAGE.margin, fy - 10).lineTo(PAGE.width - PAGE.margin, fy - 10).lineWidth(0.4).strokeColor(COLORS.border).stroke();
  doc.moveTo(PAGE.margin, fy - 10).lineTo(PAGE.margin + 24, fy - 10).lineWidth(1.5).strokeColor(COLORS.gold).stroke();
  doc.fillColor(COLORS.subtle).font('Helvetica-Bold').fontSize(7);
  safeText(doc, 'DELTA CONSULT LTDA.', PAGE.margin, fy - 3, 200, 10, { characterSpacing: 1.2 });
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(7);
  safeText(doc, ref, PAGE.margin + 150, fy, 200, 10, { align: 'center' });
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(8);
  safeText(doc, `${String(pageNum).padStart(2, '0')} / ${String(totalPages).padStart(2, '0')}`, PAGE.width - PAGE.margin - 60, fy, 60, 10, { align: 'right' });
}

/**
 * Section title: kicker + title + separator + subtitle (1-line only).
 */
export function sectionTitle(doc: PDFDoc, kicker: string, title: string, subtitle?: string): void {
  const y = doc.y;
  doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(8.5);
  safeText(doc, kicker.toUpperCase(), PAGE.margin, y, PAGE.contentWidth, 12, { characterSpacing: 2.5 });
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(22);
  safeText(doc, title, PAGE.margin, y + 14, PAGE.contentWidth, 30, { characterSpacing: -0.4 });
  const afterTitle = y + 48;
  doc.moveTo(PAGE.margin, afterTitle).lineTo(PAGE.width - PAGE.margin, afterTitle).lineWidth(0.5).strokeColor(COLORS.border).stroke();
  doc.moveTo(PAGE.margin, afterTitle).lineTo(PAGE.margin + 40, afterTitle).lineWidth(2.5).strokeColor(COLORS.gold).stroke();
  doc.y = afterTitle + 14;
  if (subtitle) {
    doc.fillColor(COLORS.textSoft).font('Helvetica').fontSize(10);
    // 2 lines max
    const lines = wrapText(doc, subtitle, PAGE.contentWidth);
    for (let i = 0; i < Math.min(lines.length, 2); i++) {
      safeText(doc, lines[i]!, PAGE.margin, doc.y, PAGE.contentWidth, 14);
      doc.y += 14;
    }
    doc.y += 6;
  }
}

export function subsectionTitle(doc: PDFDoc, title: string, hint?: string): void {
  const y = doc.y;
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(12);
  safeText(doc, title, PAGE.margin, y, PAGE.contentWidth, 16, { characterSpacing: -0.2 });
  doc.moveTo(PAGE.margin, y + 16).lineTo(PAGE.margin + 28, y + 16).lineWidth(1.5).strokeColor(COLORS.gold).stroke();
  doc.y = y + 22;
  if (hint) {
    doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5);
    safeText(doc, hint, PAGE.margin, doc.y, PAGE.contentWidth, 12);
    doc.y += 14;
  }
}

/**
 * Wrap text manualmente sin depender de PDFKit's LineWrapper.
 * Calcula líneas para text con width y devuelve array.
 */
function wrapText(doc: PDFDoc, text: string, maxWidth: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (doc.widthOfString(candidate) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Multi-line text drawn line by line, ALL safeText.
 */
export function drawWrappedText(doc: PDFDoc, text: string, x: number, y: number, w: number, lineHeight: number, maxLines = 999): number {
  const lines = wrapText(doc, text, w);
  const n = Math.min(lines.length, maxLines);
  for (let i = 0; i < n; i++) {
    safeText(doc, lines[i]!, x, y + i * lineHeight, w, lineHeight);
  }
  return y + n * lineHeight;
}

/** Líneas envueltas (respeta saltos de párrafo) — útil para estimar altos de filas. */
export function wrapLines(doc: PDFDoc, text: string, w: number): string[] {
  const out: string[] = [];
  for (const para of String(text ?? '').split(/\r?\n/)) {
    const lines = wrapText(doc, para, w);
    out.push(...(lines.length ? lines : ['']));
  }
  return out;
}

/**
 * Texto multi-párrafo SIN truncar: pagina línea a línea (ensureSpace) para que
 * los textos largos (atributos de deficiencias, alcance…) nunca se corten.
 */
export function drawFlowText(doc: PDFDoc, text: string, x: number, w: number, lineHeight: number, pageTitle: string): number {
  const font = (doc as unknown as { _font?: { name?: string } })._font?.name;
  const size = (doc as unknown as { _fontSize?: number })._fontSize;
  const color = (doc as unknown as { _fillColor?: unknown[] })._fillColor;
  for (const line of wrapLines(doc, text, w)) {
    if (doc.y + lineHeight > PAGE.height - PAGE.marginBottom) {
      ensureSpace(doc, lineHeight, pageTitle);
      // ensureSpace/drawHeaderStrip cambian la fuente: restaurar
      if (font) doc.font(font);
      if (size) doc.fontSize(size);
      if (color && color[0] !== undefined) doc.fillColor(color[0] as string);
    }
    const y = doc.y;
    safeText(doc, line, x, y, w, lineHeight);
    doc.y = y + lineHeight;
  }
  return doc.y;
}

export function linguisticColors(value: string): { bg: string; fg: string; label: string; accent: string } {
  // Motor v3: niveles oficiales Tabla Nº 4 (G/CE-018), p.ej. "Eficaz con salvedades (CPO 0.52)"
  const nivel = value.replace(/\s*\(.*\)\s*$/, '');
  switch (nivel) {
    case 'Ineficaz': return { bg: COLORS.defBg, fg: COLORS.defFg, label: 'Ineficaz', accent: COLORS.defAccent };
    case 'Eficaz con salvedades': return { bg: COLORS.accBg, fg: COLORS.accFg, label: 'Eficaz con salvedades', accent: COLORS.accAccent };
    case 'Eficaz': return { bg: COLORS.satBg, fg: COLORS.satFg, label: 'Eficaz', accent: COLORS.satAccent };
  }
  switch (value) {
    case 'Deficiente': return { bg: COLORS.defBg, fg: COLORS.defFg, label: 'Deficiente', accent: COLORS.defAccent };
    case 'Aceptable': return { bg: COLORS.accBg, fg: COLORS.accFg, label: 'Aceptable', accent: COLORS.accAccent };
    case 'Satisfactorio': return { bg: COLORS.satBg, fg: COLORS.satFg, label: 'Satisfactorio', accent: COLORS.satAccent };
    case 'NO_EVALUADO': return { bg: COLORS.naBg, fg: COLORS.naFg, label: 'No evaluado', accent: COLORS.subtle };
    default: return { bg: COLORS.naBg, fg: COLORS.naFg, label: value, accent: COLORS.subtle };
  }
}

export function drawPill(doc: PDFDoc, x: number, y: number, width: number, label: string, bg: string, fg: string, fontSize = 9): void {
  const height = fontSize + 8;
  doc.roundedRect(x, y, width, height, height / 2).fill(bg);
  doc.fillColor(fg).font('Helvetica-Bold').fontSize(fontSize);
  safeText(doc, label, x, y + 4, width, height - 4, { align: 'center', characterSpacing: 0.3 });
}

export function drawKpiTile(doc: PDFDoc, x: number, y: number, w: number, h: number, value: string, label: string, opts?: { accent?: 'navy' | 'gold' | 'risk' | 'success'; sublabel?: string }): void {
  const accent = opts?.accent ?? 'navy';
  const accentColor = accent === 'gold' ? COLORS.gold : accent === 'risk' ? COLORS.defAccent : accent === 'success' ? COLORS.satAccent : COLORS.navyMid;
  doc.roundedRect(x, y, w, h, 6).fill(COLORS.bgAlt);
  doc.roundedRect(x, y, w, h, 6).lineWidth(0.5).strokeColor(COLORS.border).stroke();
  doc.save();
  doc.roundedRect(x, y, w, h, 6).clip();
  doc.rect(x, y, 4, h).fill(accentColor);
  doc.restore();
  doc.fillColor(COLORS.muted).font('Helvetica-Bold').fontSize(7.5);
  safeText(doc, label.toUpperCase(), x + 14, y + 10, w - 20, 12, { characterSpacing: 1.5 });
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(26);
  safeText(doc, value, x + 14, y + 24, w - 20, 32, { characterSpacing: -1 });
  if (opts?.sublabel) {
    doc.fillColor(COLORS.subtle).font('Helvetica').fontSize(7.5);
    safeText(doc, opts.sublabel, x + 14, y + h - 14, w - 20, 12, { characterSpacing: 0.5 });
  }
}

export function drawHorizontalBar(doc: PDFDoc, x: number, y: number, maxWidth: number, value: number, maxValue: number, label: string, color: string, count: number, opts?: { showPercent?: boolean }): void {
  const ratio = maxValue > 0 ? value / maxValue : 0;
  const barW = Math.max(ratio * (maxWidth - 80), 3);
  doc.roundedRect(x, y + 16, maxWidth - 80, 10, 5).fill(COLORS.bgSoft);
  doc.roundedRect(x, y + 16, barW, 10, 5).fill(color);
  doc.fillColor(COLORS.text).font('Helvetica-Bold').fontSize(10);
  safeText(doc, label, x, y, maxWidth - 100, 14);
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(11);
  safeText(doc, String(count), x + maxWidth - 75, y, 70, 14, { align: 'right' });
  if (opts?.showPercent && maxValue > 0) {
    doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8);
    safeText(doc, `${Math.round(ratio * 100)}%`, x + maxWidth - 75, y + 14, 70, 12, { align: 'right' });
  }
}

export function drawDonutChart(doc: PDFDoc, cx: number, cy: number, outerR: number, innerR: number, segments: Array<{ value: number; color: string }>, centerText?: { line1: string; line2?: string }): void {
  const total = segments.reduce((a, b) => a + b.value, 0);
  if (total === 0) {
    drawRing(doc, cx, cy, outerR, innerR, 0, Math.PI * 2, COLORS.bgSoft);
    if (centerText) drawDonutCenterText(doc, cx, cy, centerText);
    return;
  }
  let startAngle = -Math.PI / 2;
  for (const seg of segments) {
    if (seg.value === 0) continue;
    const sweep = (seg.value / total) * Math.PI * 2;
    drawRing(doc, cx, cy, outerR, innerR, startAngle, startAngle + sweep, seg.color);
    startAngle += sweep;
  }
  if (centerText) drawDonutCenterText(doc, cx, cy, centerText);
}

function drawDonutCenterText(doc: PDFDoc, cx: number, cy: number, t: { line1: string; line2?: string }): void {
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(20);
  safeText(doc, t.line1, cx - 50, cy - (t.line2 ? 16 : 10), 100, 26, { align: 'center', characterSpacing: -0.5 });
  if (t.line2) {
    doc.fillColor(COLORS.muted).font('Helvetica-Bold').fontSize(7);
    safeText(doc, t.line2.toUpperCase(), cx - 50, cy + 10, 100, 12, { align: 'center', characterSpacing: 1.5 });
  }
}

function drawRing(doc: PDFDoc, cx: number, cy: number, outerR: number, innerR: number, startAngle: number, endAngle: number, fill: string): void {
  const steps = Math.max(8, Math.ceil(((endAngle - startAngle) / (Math.PI * 2)) * 60));
  doc.save();
  doc.moveTo(cx + outerR * Math.cos(startAngle), cy + outerR * Math.sin(startAngle));
  for (let i = 1; i <= steps; i++) {
    const a = startAngle + (endAngle - startAngle) * (i / steps);
    doc.lineTo(cx + outerR * Math.cos(a), cy + outerR * Math.sin(a));
  }
  for (let i = steps; i >= 0; i--) {
    const a = startAngle + (endAngle - startAngle) * (i / steps);
    doc.lineTo(cx + innerR * Math.cos(a), cy + innerR * Math.sin(a));
  }
  doc.closePath().fill(fill);
  doc.restore();
}

export function drawScoreGauge(doc: PDFDoc, x: number, y: number, width: number, score: number | null): void {
  const h = 10;
  doc.rect(x, y, width * 0.33, h).fill(COLORS.defBg);
  doc.rect(x + width * 0.33, y, width * 0.33, h).fill(COLORS.accBg);
  doc.rect(x + width * 0.66, y, width * 0.34, h).fill(COLORS.satBg);
  doc.rect(x, y, width, h).lineWidth(0.4).strokeColor(COLORS.borderStrong).stroke();
  if (score !== null) {
    const nx = x + width * Math.max(0, Math.min(1, score));
    doc.moveTo(nx, y - 3).lineTo(nx + 3, y + h + 3).lineTo(nx - 3, y + h + 3).closePath().fill(COLORS.navy);
  }
}

export function drawRiskHeatmap(doc: PDFDoc, x: number, y: number, cellSize: number, counts: number[][]): void {
  const cellColor = (p: number, i: number): string => {
    const product = p * i;
    if (product >= 16) return COLORS.riskCritico;
    if (product >= 10) return COLORS.riskAlto;
    if (product >= 6) return COLORS.riskMedio;
    return COLORS.riskBajo;
  };
  for (let i = 1; i <= 5; i++) {
    doc.fillColor(COLORS.subtle).font('Helvetica-Bold').fontSize(8);
    safeText(doc, String(i), x + (i - 1) * cellSize, y - 8, cellSize, 10, { align: 'center' });
  }
  for (let pIdx = 5; pIdx >= 1; pIdx--) {
    const row = 5 - pIdx;
    doc.fillColor(COLORS.subtle).font('Helvetica-Bold').fontSize(8);
    safeText(doc, String(pIdx), x - 14, y + row * cellSize + cellSize / 2 - 4, 10, 10, { align: 'right' });
    for (let iIdx = 1; iIdx <= 5; iIdx++) {
      const cx = x + (iIdx - 1) * cellSize;
      const cy = y + row * cellSize;
      doc.rect(cx + 1, cy + 1, cellSize - 2, cellSize - 2).fill(cellColor(pIdx, iIdx));
      const count = counts[pIdx - 1]?.[iIdx - 1] ?? 0;
      if (count > 0) {
        doc.fillColor('white').font('Helvetica-Bold').fontSize(13);
        safeText(doc, String(count), cx, cy + cellSize / 2 - 8, cellSize, 18, { align: 'center' });
      }
    }
  }
}

export function drawTableHeader(doc: PDFDoc, columns: Array<{ label: string; width: number }>, x: number, y: number): number {
  const total = columns.reduce((acc, c) => acc + c.width, 0);
  doc.rect(x, y, total, 22).fill(COLORS.navy);
  let cx = x;
  for (const col of columns) {
    doc.fillColor('white').font('Helvetica-Bold').fontSize(8.5);
    safeText(doc, col.label.toUpperCase(), cx + 8, y + 7, col.width - 16, 14, { characterSpacing: 0.8 });
    cx += col.width;
  }
  return y + 22;
}

export function drawTableRow(doc: PDFDoc, x: number, y: number, columns: Array<{ width: number }>, rowHeight: number, zebra: boolean, drawCell: (cellX: number, cellY: number, colIdx: number) => void): void {
  const total = columns.reduce((acc, c) => acc + c.width, 0);
  if (zebra) doc.rect(x, y, total, rowHeight).fill(COLORS.bgAlt);
  let cx = x;
  for (let i = 0; i < columns.length; i++) {
    drawCell(cx, y, i);
    cx += columns[i]!.width;
  }
  doc.moveTo(x, y + rowHeight).lineTo(x + total, y + rowHeight).lineWidth(0.3).strokeColor(COLORS.border).stroke();
}

export function drawCallout(doc: PDFDoc, y: number, title: string, body: string, variant: 'info' | 'warning' | 'success' | 'critical' = 'info'): number {
  const accentColor = variant === 'critical' ? COLORS.defAccent : variant === 'warning' ? COLORS.gold : variant === 'success' ? COLORS.satAccent : COLORS.navyMid;
  const bgColor = variant === 'critical' ? COLORS.defBg : variant === 'warning' ? '#fffbeb' : variant === 'success' ? COLORS.satBg : COLORS.bgAlt;
  const padding = 14;
  const bodyLines = wrapText(doc.fontSize(9.5).font('Helvetica'), body, PAGE.contentWidth - padding * 2 - 8);
  const totalH = padding * 2 + 18 + bodyLines.length * 13;
  doc.roundedRect(PAGE.margin, y, PAGE.contentWidth, totalH, 4).fill(bgColor);
  doc.rect(PAGE.margin, y, 4, totalH).fill(accentColor);
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(11);
  safeText(doc, title, PAGE.margin + padding, y + padding, PAGE.contentWidth - padding * 2, 14, { characterSpacing: -0.2 });
  doc.fillColor(COLORS.text).font('Helvetica').fontSize(9.5);
  for (let i = 0; i < bodyLines.length; i++) {
    safeText(doc, bodyLines[i]!, PAGE.margin + padding, y + padding + 18 + i * 13, PAGE.contentWidth - padding * 2, 13);
  }
  return y + totalH + 10;
}

/**
 * Cover hero refinado — full-bleed con todas las posiciones absolutas.
 */
export function drawCoverHero(doc: PDFDoc, title: string, subtitle: string, kicker: string): void {
  doc.rect(0, 0, PAGE.width, 340).fill(COLORS.navy);
  doc.rect(0, 310, PAGE.width, 30).fill(COLORS.navyMid);
  doc.rect(0, 340, PAGE.width, 4).fill(COLORS.gold);
  doc.save();
  doc.fillOpacity(0.08);
  for (let i = 0; i < 6; i++) {
    doc.rect(PAGE.width - 100 - i * 14, 50 + i * 6, 6, 80).fill(COLORS.gold);
  }
  doc.fillOpacity(1);
  doc.restore();
  drawBrandLockup(doc, PAGE.margin, 60, { light: true, large: true });
  doc.moveTo(PAGE.margin, 140).lineTo(PAGE.margin + 60, 140).lineWidth(1.5).strokeColor(COLORS.gold).stroke();
  doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(10);
  safeText(doc, kicker.toUpperCase(), PAGE.margin, 170, PAGE.contentWidth, 14, { characterSpacing: 3 });
  // Title — render line by line manually
  const titleLines = title.split('\n');
  doc.fillColor('white').font('Helvetica-Bold').fontSize(40);
  for (let i = 0; i < titleLines.length; i++) {
    safeText(doc, titleLines[i]!, PAGE.margin, 195 + i * 42, PAGE.contentWidth, 46, { characterSpacing: -1 });
  }
  // Subtitle — manual wrap, max 2 lines
  doc.fillColor('#dfe6f0').font('Helvetica').fontSize(12);
  const subLines = wrapText(doc, subtitle, PAGE.contentWidth);
  const subY = 195 + titleLines.length * 42 + 14;
  for (let i = 0; i < Math.min(subLines.length, 2); i++) {
    safeText(doc, subLines[i]!, PAGE.margin, subY + i * 16, PAGE.contentWidth, 16, { characterSpacing: 0.3 });
  }
}

/**
 * Cover info card — grid 2x3 con label + value.
 */
export function drawCoverInfoGrid(doc: PDFDoc, startY: number, items: Array<{ label: string; value: string }>): number {
  const cardX = PAGE.margin;
  const cardW = PAGE.contentWidth;
  const rowsCount = Math.ceil(items.length / 2);
  const rowH = 50;
  const cardH = rowsCount * rowH + 28;
  doc.roundedRect(cardX + 2, startY + 2, cardW, cardH, 6).fillOpacity(0.06).fill(COLORS.navy);
  doc.fillOpacity(1);
  doc.roundedRect(cardX, startY, cardW, cardH, 6).fill('white');
  doc.roundedRect(cardX, startY, cardW, cardH, 6).lineWidth(0.5).strokeColor(COLORS.border).stroke();
  doc.fillColor(COLORS.gold).font('Helvetica-Bold').fontSize(8);
  safeText(doc, 'FICHA DEL REPORTE', cardX + 16, startY + 12, cardW - 32, 12, { characterSpacing: 2.5 });
  doc.moveTo(cardX + 16, startY + 26).lineTo(cardX + cardW - 16, startY + 26).lineWidth(0.4).strokeColor(COLORS.border).stroke();
  const colW = (cardW - 32) / 2;
  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    const col = i % 2;
    const row = Math.floor(i / 2);
    const xPos = cardX + 16 + col * colW;
    const yPos = startY + 36 + row * rowH;
    doc.fillColor(COLORS.subtle).font('Helvetica-Bold').fontSize(7.5);
    safeText(doc, item.label.toUpperCase(), xPos, yPos, colW - 8, 12, { characterSpacing: 1.5 });
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(11);
    safeText(doc, item.value, xPos, yPos + 14, colW - 8, 30, { characterSpacing: -0.2 });
  }
  return startY + cardH;
}

/**
 * Cover footer dentro de zona segura (y < height - marginBottom).
 */
export function drawCoverFooter(doc: PDFDoc, year: number): void {
  const fy = PAGE.height - 100;
  doc.moveTo(PAGE.margin, fy).lineTo(PAGE.width - PAGE.margin, fy).lineWidth(0.4).strokeColor(COLORS.border).stroke();
  doc.moveTo(PAGE.margin, fy).lineTo(PAGE.margin + 28, fy).lineWidth(2).strokeColor(COLORS.gold).stroke();
  doc.fillColor(COLORS.muted).font('Helvetica').fontSize(7.5);
  safeText(doc, 'Documento confidencial. Distribución restringida a la Dirección del Cliente y al equipo de Delta Consult Ltda.', PAGE.margin, fy + 10, PAGE.contentWidth, 12);
  safeText(doc, 'Su reproducción o divulgación parcial o total requiere autorización expresa por escrito.', PAGE.margin, fy + 22, PAGE.contentWidth, 12);
  doc.fillColor(COLORS.subtle).font('Helvetica-Bold').fontSize(7);
  safeText(doc, `DELTA CONSULT LTDA. · LA PAZ — BOLIVIA · ${year}`, PAGE.margin, fy + 46, PAGE.contentWidth, 12, { align: 'center', characterSpacing: 2 });
}

export function drawWatermark(doc: PDFDoc): void {
  doc.save();
  doc.rotate(-25, { origin: [PAGE.width / 2, PAGE.height / 2] });
  doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(72).fillOpacity(0.03);
  safeText(doc, 'CONFIDENCIAL', 0, PAGE.height / 2 - 40, PAGE.width, 80, { align: 'center', characterSpacing: 8 });
  doc.fillOpacity(1);
  doc.restore();
}

export function ensureSpace(doc: PDFDoc, needed: number, pageTitle?: string): void {
  const pageBottom = PAGE.height - PAGE.marginBottom;
  if (doc.y + needed > pageBottom) {
    doc.addPage();
    if (pageTitle) drawHeaderStrip(doc, pageTitle);
    doc.y = PAGE.marginTop;
  }
}

export function newSectionPage(doc: PDFDoc, title: string): void {
  doc.addPage();
  drawHeaderStrip(doc, title);
  doc.y = PAGE.marginTop;
}

export function drawSignatureBlock(doc: PDFDoc, y: number, signatories: Array<{ name: string; role: string }>): number {
  const cols = signatories.length;
  const colW = PAGE.contentWidth / cols;
  for (let i = 0; i < signatories.length; i++) {
    const s = signatories[i]!;
    const x = PAGE.margin + i * colW;
    doc.moveTo(x + 20, y + 40).lineTo(x + colW - 20, y + 40).lineWidth(0.5).strokeColor(COLORS.borderStrong).stroke();
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(10);
    safeText(doc, s.name, x, y + 48, colW, 14, { align: 'center' });
    doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5);
    safeText(doc, s.role, x, y + 62, colW, 12, { align: 'center', characterSpacing: 0.3 });
  }
  return y + 90;
}

export function formatDate(d: Date): string {
  return d.toLocaleDateString('es-BO', { day: '2-digit', month: 'long', year: 'numeric' });
}

export function formatDateShort(d: Date): string {
  return d.toLocaleDateString('es-BO', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function formatLongDate(d: Date): string {
  return d.toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * Leyenda "Cómo leer este informe" — escala de eficacia por CPO según
 * Tabla Nº 4 de la G/CE-018 v2. Tira horizontal con chips de color.
 */
export function drawCpoLegend(doc: PDFDoc): void {
  ensureSpace(doc, 64, '');
  const y = doc.y;
  const w = PAGE.contentWidth;
  doc.roundedRect(PAGE.margin, y, w, 52, 5).fill(COLORS.bgPanel);
  doc.roundedRect(PAGE.margin, y, w, 52, 5).lineWidth(0.5).strokeColor(COLORS.border).stroke();
  doc.fillColor(COLORS.muted).font('Helvetica-Bold').fontSize(7.5);
  safeText(doc, 'CÓMO LEER ESTE INFORME — ESCALA DE EFICACIA (TABLA Nº 4 · G/CE-018 V2)', PAGE.margin + 14, y + 9, w - 28, 12, { characterSpacing: 1.2 });
  const items = [
    { chip: COLORS.satAccent, label: 'EFICAZ', range: 'CPO de 0.67 a 1.00' },
    { chip: COLORS.accAccent, label: 'EFICAZ CON SALVEDADES', range: 'CPO de 0.34 a 0.66' },
    { chip: COLORS.defAccent, label: 'INEFICAZ', range: 'CPO < 0.34' },
  ];
  const colW = (w - 28) / 3;
  for (let i = 0; i < items.length; i++) {
    const it = items[i]!;
    const x = PAGE.margin + 14 + i * colW;
    doc.roundedRect(x, y + 27, 10, 10, 2).fill(it.chip);
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(7.5);
    safeText(doc, it.label, x + 16, y + 25, colW - 20, 10, { characterSpacing: 0.5 });
    doc.fillColor(COLORS.muted).font('Helvetica').fontSize(7.5);
    safeText(doc, it.range, x + 16, y + 36, colW - 20, 10);
  }
  doc.y = y + 62;
}

/**
 * Marco normativo CGR — bloque común para todos los reportes oficiales
 * (G/CE-018 v2 § 1.3). Inserta como anexo cerrando el documento.
 */
export function drawMarcoNormativo(doc: PDFDoc): void {
  ensureSpace(doc, 220, '');
  subsectionTitle(doc, 'Marco normativo aplicable');
  const items = [
    'Ley N° 1178 (SAFCO) — Sistemas de Administración y Control Gubernamentales.',
    'D.S. 23215 — Reglamento de Atribuciones de la Contraloría General.',
    'D.S. 23318-A — Reglamento de Responsabilidad por la Función Pública.',
    'NE/CE-011 v2 — Normas de Auditoría Gubernamental (NAG), aprobadas mediante Resolución CGE/037/2026.',
    'Principios, Normas Generales y Básicas de Control Interno Gubernamental.',
    'G/CE-018 v2 (vigencia 12/2008) — Guía para la Evaluación del Proceso de Control Interno, aprobada mediante Resolución CGR/295/2008.',
  ];
  for (const it of items) {
    ensureSpace(doc, 18, '');
    doc.fillColor(COLORS.navy).font('Helvetica-Bold').fontSize(9);
    doc.text('§', PAGE.margin + 4, doc.y, { width: 12, height: 12, lineBreak: false });
    doc.fillColor(COLORS.textSoft).font('Helvetica').fontSize(9);
    doc.y = drawWrappedText(doc, it, PAGE.margin + 18, doc.y, PAGE.contentWidth - 18, 12, 2) + 4;
  }
}
