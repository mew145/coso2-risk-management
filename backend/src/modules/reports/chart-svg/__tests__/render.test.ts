import { describe, it, expect } from 'vitest';
import PDFDocument from 'pdfkit';
import { renderChartSvg } from '../render.js';
import { drawChartBlock } from '../../renderers/chart-block.js';
import type { ChartSpec } from '../types.js';

const specs: ChartSpec[] = [
  { kind: 'bar', title: 'Barras', width: 480, height: 260, categories: ['A', 'B', 'C'], series: [{ name: 'x', data: [3, 5, 2] }] },
  { kind: 'stackedBar', width: 480, height: 260, categories: ['C1', 'C2'], options: { stacked: true, showLegend: true }, series: [{ name: 'Def', data: [0.2, 0.3] }, { name: 'Acep', data: [0.5, 0.4] }] },
  { kind: 'line', width: 480, height: 240, categories: ['2023', '2024', '2025'], series: [{ name: 'CPO', data: [0.4, 0.6, 0.7] }] },
  { kind: 'donut', width: 360, height: 260, series: [{ name: 'Niveles', data: [{ name: 'Eficaz', value: 4 }, { name: 'Ineficaz', value: 2 }] }] },
  { kind: 'radar', width: 420, height: 320, options: { radarIndicators: [{ name: 'Ambiente', max: 1 }, { name: 'Riesgos', max: 1 }, { name: 'Control', max: 1 }] }, series: [{ name: 'CPO', data: [0.7, 0.4, 0.6] }] },
  { kind: 'gauge', width: 360, height: 260, options: { gaugeValue: 0.62, valueFmt: 'float' }, series: [] },
  { kind: 'heatmap', width: 480, height: 320, options: { heatmap: { xLabels: ['1', '2'], yLabels: ['A', 'B'], data: [[0, 0, 3], [1, 1, 5]], max: 5 } }, series: [] },
  { kind: 'pareto', width: 480, height: 300, series: [{ name: 'Def', data: [{ name: 'C1', value: 8 }, { name: 'C2', value: 4 }, { name: 'C3', value: 1 }] }] },
  { kind: 'funnel', width: 420, height: 280, series: [{ name: 'Ciclo', data: [{ name: 'Pendiente', value: 6 }, { name: 'Final', value: 2 }] }] },
];

describe('renderChartSvg (ECharts SSR)', () => {
  it.each(specs.map((s) => [s.kind, s] as const))('produce SVG válido para kind=%s', (_kind, spec) => {
    const svg = renderChartSvg(spec);
    expect(svg).toContain('<svg');
    expect(svg).toContain('</svg>');
    expect(svg.length).toBeGreaterThan(200);
  });
});

describe('drawChartBlock → PDFKit round-trip', () => {
  it('embebe gráficos y produce un PDF válido (%PDF)', async () => {
    const buffer = await new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ size: 'A4', margin: 50 });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      drawChartBlock(doc, specs[0]!, { caption: 'Gráfico de prueba con acentos áéí' });
      drawChartBlock(doc, specs[4]!, { caption: 'Radar' });
      doc.end();
    });
    expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
    expect(buffer.length).toBeGreaterThan(1000);
  });
});
