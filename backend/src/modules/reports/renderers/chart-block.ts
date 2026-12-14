// @ts-expect-error — sin types pero API estable
import SVGtoPDF from 'svg-to-pdfkit';
import { PAGE, COLORS, subsectionTitle, drawHorizontalBar } from './pdf-styles.js';
import { renderChartSvg } from '../chart-svg/render.js';
import { registerChartFonts, chartFontCallback } from '../chart-svg/fonts.js';
import type { ChartSpec } from '../chart-svg/types.js';

type PDFDoc = PDFKit.PDFDocument;

interface ChartBlockOpts {
  /** y inicial; por defecto doc.y. */
  y?: number;
  /** caption opcional encima del gráfico (navy, bold). */
  caption?: string;
  /** margen inferior tras el gráfico (default 18). */
  gap?: number;
}

/**
 * Coloca un gráfico (ChartSpec → SVG ECharts → PDFKit) centrado en el ancho de
 * contenido. Hace saltos de página si no cabe. Devuelve el nuevo `y`.
 * Si el embebido SVG falla, cae a un placeholder con barras (no rompe el PDF).
 */
export function drawChartBlock(doc: PDFDoc, spec: ChartSpec, opts: ChartBlockOpts = {}): number {
  registerChartFonts(doc);
  const gap = opts.gap ?? 18;
  const captionH = opts.caption ? 22 : 0;
  const w = Math.min(spec.width, PAGE.contentWidth);
  const h = spec.height;

  if (opts.y !== undefined) doc.y = opts.y;
  if (doc.y + captionH + h > PAGE.height - PAGE.marginBottom) {
    doc.addPage();
  }

  if (opts.caption) {
    subsectionTitle(doc, opts.caption);
  }
  const y = doc.y;
  const x = PAGE.margin + (PAGE.contentWidth - w) / 2;
  try {
    const svg = renderChartSvg({ ...spec, width: w, height: h });
    SVGtoPDF(doc, svg, x, y, { width: w, height: h, fontCallback: chartFontCallback, assumePt: true });
  } catch {
    // Fallback: barras procedurales si el gráfico no es de barras lo aproxima con su primera serie
    drawChartFallback(doc, spec, x, y, w, h);
  }

  const newY = y + h + gap;
  doc.y = newY;
  return newY;
}

function drawChartFallback(doc: PDFDoc, spec: ChartSpec, x: number, y: number, w: number, _h: number): void {
  const s = spec.series[0];
  if (!s) return;
  const pairs = typeof s.data[0] === 'number'
    ? (s.data as number[]).map((v, i) => ({ name: spec.categories?.[i] ?? String(i + 1), value: v }))
    : (s.data as Array<{ name: string; value: number }>);
  const max = Math.max(1, ...pairs.map((p) => p.value));
  let by = y;
  for (const p of pairs.slice(0, 8)) {
    drawHorizontalBar(doc, x, by, w - 40, p.value, max, p.name, COLORS.navy, p.value);
    by += 24;
  }
}
