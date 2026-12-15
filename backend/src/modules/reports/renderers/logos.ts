/**
 * Logo loader. Carga SVG una vez en módulo para reusar en todos los PDFs.
 * Evita disk I/O por reporte.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error — sin types pero API estable
import SVGtoPDF from 'svg-to-pdfkit';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// assets/ vive en backend/assets/, este archivo está en backend/src/modules/reports/renderers/
const ASSETS_DIR = path.resolve(__dirname, '../../../../assets');

let cachedGoldSvg: string | null = null;
let cachedNavySvg: string | null = null;

function loadSvg(filename: string): string {
  try {
    return readFileSync(path.join(ASSETS_DIR, filename), 'utf8');
  } catch {
    // Fallback minimal SVG (triángulo simple) si asset no existe
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><polygon points="50,15 85,80 15,80" fill="#E8A838"/></svg>';
  }
}

export function getGoldLogoSvg(): string {
  if (!cachedGoldSvg) cachedGoldSvg = loadSvg('isotipo-delta-white.svg');
  return cachedGoldSvg;
}

export function getNavyLogoSvg(): string {
  if (!cachedNavySvg) cachedNavySvg = loadSvg('isotipo-delta-navy.svg');
  return cachedNavySvg;
}

/**
 * Embeber logo real (isotipo Δ) en PDFKit.
 * `variant`:
 *  - "gold" → para fondos navy/oscuros (logo dorado)
 *  - "navy" → para fondos blancos (logo navy)
 */
export function drawRealLogo(doc: PDFKit.PDFDocument, x: number, y: number, size: number, variant: 'gold' | 'navy' = 'gold'): void {
  const svg = variant === 'gold' ? getGoldLogoSvg() : getNavyLogoSvg();
  try {
    SVGtoPDF(doc, svg, x, y, { width: size, height: size, preserveAspectRatio: 'xMidYMid meet' });
  } catch {
    const triH = size * 0.866;
    const triSize = size * 0.85;
    const color = variant === 'gold' ? '#E8A838' : '#0F2440';
    doc.save();
    doc.moveTo(x + size / 2, y + (size - triH) / 2)
      .lineTo(x + size / 2 + triSize / 2, y + (size - triH) / 2 + triH)
      .lineTo(x + size / 2 - triSize / 2, y + (size - triH) / 2 + triH)
      .closePath()
      .fill(color);
    doc.restore();
  }
}
