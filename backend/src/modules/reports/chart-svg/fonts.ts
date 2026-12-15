import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// chart-svg/ está en backend/src/modules/reports/chart-svg → backend/assets/fonts
const FONTS_DIR = path.resolve(__dirname, '../../../../assets/fonts');
const DEJAVU = path.join(FONTS_DIR, 'DejaVuSans.ttf');
const DEJAVU_BOLD = path.join(FONTS_DIR, 'DejaVuSans-Bold.ttf');

export const CHART_FONT = 'DejaVuSans';
const CHART_FONT_BOLD = 'DejaVuSans-Bold';

const registered = new WeakSet<object>();

/**
 * Registra la(s) TTF de los gráficos en el documento PDFKit (idempotente por doc).
 * Necesario para que svg-to-pdfkit resuelva el texto que ECharts incrusta en el SVG
 * (incluye acentos del español). Si la bold no existe, mapea a la regular.
 */
export function registerChartFonts(doc: PDFKit.PDFDocument): void {
  if (registered.has(doc)) return;
  if (existsSync(DEJAVU)) {
    doc.registerFont(CHART_FONT, DEJAVU);
    doc.registerFont(CHART_FONT_BOLD, existsSync(DEJAVU_BOLD) ? DEJAVU_BOLD : DEJAVU);
  }
  registered.add(doc);
}

/**
 * fontCallback para SVGtoPDF: resuelve cualquier familia del SVG de ECharts a la
 * fuente registrada (bold → variante bold si existe). Evita el fallback roto a Helvetica.
 */
export function chartFontCallback(_family: string, bold: boolean, _italic: boolean): string {
  return bold ? CHART_FONT_BOLD : CHART_FONT;
}

export const FONT_FILES = { regular: DEJAVU, bold: DEJAVU_BOLD };
