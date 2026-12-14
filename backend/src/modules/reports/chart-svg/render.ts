// echarts publica tipos `export =` (CJS) pero en runtime resuelve como ESM
// (package.json type:module). El namespace expone init/use/renderToSVGString.
// @ts-expect-error — mismatch tipos CJS vs runtime ESM; el namespace es correcto en ejecución
import * as echarts from 'echarts';
import type { ChartSpec } from './types.js';
import { buildOption } from './builders.js';

/**
 * Renderiza un ChartSpec a una cadena SVG con ECharts en modo SSR
 * (renderer 'svg', sin canvas, sin DOM). Síncrono, sin animación → SVG estático
 * apto para embeber en PDFKit vía svg-to-pdfkit.
 */
export function renderChartSvg(spec: ChartSpec): string {
  const chart = echarts.init(null, null, {
    renderer: 'svg',
    ssr: true,
    width: spec.width,
    height: spec.height,
  });
  try {
    chart.setOption(buildOption(spec));
    return chart.renderToSVGString();
  } finally {
    chart.dispose();
  }
}
