import { describe, it, expect } from 'vitest';
import { renderMadurezCosoPdf } from '../madurez-coso-pdf.js';
import { renderMapaRiesgosPdf } from '../mapa-riesgos-pdf.js';
import { renderTableroKriPdf } from '../tablero-kri-pdf.js';
import { renderDeficienciasCgrPdf } from '../deficiencias-cgr-pdf.js';
import { renderComparativoPortafolioPdf } from '../comparativo-portafolio-pdf.js';
import { renderEvolucionClientePdf } from '../evolucion-cliente-pdf.js';
import { renderEjecutivoVisualPdf } from '../ejecutivo-visual-pdf.js';
import { renderCoberturaAvancePdf } from '../cobertura-avance-pdf.js';

const isPdf = (b: Buffer) => b.subarray(0, 4).toString() === '%PDF';

describe('renderMadurezCosoPdf', () => {
  it('produce un PDF con gráficas (%PDF)', async () => {
    const buf = await renderMadurezCosoPdf({
      projectName: 'Auditoría Cooperativa San Fco.',
      clientName: 'Cooperativa San Francisco',
      generatedBy: 'Test Auditor', generatedAt: new Date(),
      cpoProject: 0.62,
      nivelProject: 'EFICAZ_CON_SALVEDADES',
      radar: [
        { name: 'Ambiente de Control', score: 0.7 },
        { name: 'Evaluación de Riesgos', score: 0.45 },
        { name: 'Actividades de Control', score: 0.6 },
        { name: 'Información', score: 0.55 },
      ],
      byComponent: [
        { name: 'Ambiente de Control', cpo: 0.72, nivel: 'EFICAZ', deficiencies: 2 },
        { name: 'Evaluación de Riesgos', cpo: 0.3, nivel: 'INEFICAZ', deficiencies: 9 },
      ],
    });
    expect(buf.subarray(0, 4).toString()).toBe('%PDF');
    expect(buf.length).toBeGreaterThan(3000);
  });
});

describe('renderMapaRiesgosPdf', () => {
  it('produce un PDF con heatmap (%PDF)', async () => {
    const buf = await renderMapaRiesgosPdf({
      projectName: 'YPFB',
      clientName: 'YPFB Refinación',
      generatedBy: 'Test Auditor', generatedAt: new Date(),
      matrix: [
        { probability: 5, impact: 5, riskLevel: 'CRITICO', count: 2 },
        { probability: 3, impact: 4, riskLevel: 'ALTO', count: 4 },
        { probability: 2, impact: 2, riskLevel: 'MEDIO', count: 5 },
        { probability: 1, impact: 1, riskLevel: 'BAJO', count: 3 },
      ],
    });
    expect(buf.subarray(0, 4).toString()).toBe('%PDF');
    expect(buf.length).toBeGreaterThan(3000);
  });

  it('no rompe con matriz vacía', async () => {
    const buf = await renderMapaRiesgosPdf({
      projectName: 'X', clientName: 'Y', generatedBy: 'Test Auditor', generatedAt: new Date(), matrix: [],
    });
    expect(buf.subarray(0, 4).toString()).toBe('%PDF');
  });
});

describe('reportes estadísticos F2', () => {
  const now = new Date();
  it('Tablero KRI', async () => {
    const b = await renderTableroKriPdf({
      projectName: 'P', clientName: 'C', generatedBy: 'Test Auditor', generatedAt: now,
      counts: { total: 6, GREEN: 3, YELLOW: 2, RED: 1, SIN_MEDICION: 0 },
      kris: [{ name: 'Liquidez', status: 'GREEN', value: 1.2 }, { name: 'Morosidad', status: 'RED', value: 8 }],
    });
    expect(isPdf(b)).toBe(true);
  });

  it('Deficiencias CGR', async () => {
    const b = await renderDeficienciasCgrPdf({
      projectName: 'P', clientName: 'C', generatedBy: 'Test Auditor', generatedAt: now, total: 12,
      significatividad: { MUY_SIGNIFICATIVAS: 2, SIGNIFICATIVAS: 8, NO_SIGNIFICATIVAS: 2 },
      tipoDeficiencia: { CONTROL_INEXISTENTE: 7, CONTROL_NO_DISENADO: 3, CONTROL_MAL_APLICADO: 2 },
      byComponent: [{ name: 'Ambiente', deficiencies: 7 }, { name: 'Riesgos', deficiencies: 5 }],
    });
    expect(isPdf(b)).toBe(true);
  });

  it('Comparativo Portafolio', async () => {
    const b = await renderComparativoPortafolioPdf({
      generatedBy: 'Test Auditor', generatedAt: now,
      projects: [{ name: 'A', cpo: 0.7, nivel: 'EFICAZ' }, { name: 'B', cpo: 0.3, nivel: 'INEFICAZ' }],
      componentLabels: ['Ambiente', 'Riesgos'],
      projectLabels: ['A', 'B'],
      heatmap: [[0, 0, 72], [1, 0, 60], [0, 1, 30]],
    });
    expect(isPdf(b)).toBe(true);
  });

  it('Evolución Cliente', async () => {
    const b = await renderEvolucionClientePdf({
      clientName: 'C', generatedBy: 'Test Auditor', generatedAt: now, avgCpo: 0.55,
      perProject: [
        { name: '2023', date: '2023-06-01', cpo: 0.4, nivel: 'EFICAZ_CON_SALVEDADES' },
        { name: '2024', date: '2024-06-01', cpo: 0.6, nivel: 'EFICAZ_CON_SALVEDADES' },
        { name: '2025', date: '2025-06-01', cpo: 0.7, nivel: 'EFICAZ' },
      ],
    });
    expect(isPdf(b)).toBe(true);
  });

  it('Ejecutivo Visual', async () => {
    const b = await renderEjecutivoVisualPdf({
      projectName: 'P', clientName: 'C', generatedBy: 'Test Auditor', generatedAt: now, cpoProject: 0.62, nivelProject: 'EFICAZ_CON_SALVEDADES',
      radar: [{ name: 'A', score: 0.7 }, { name: 'B', score: 0.4 }, { name: 'C', score: 0.6 }],
      significatividad: { MUY_SIGNIFICATIVAS: 2, SIGNIFICATIVAS: 8, NO_SIGNIFICATIVAS: 2 }, totalDeficiencias: 12,
    });
    expect(isPdf(b)).toBe(true);
  });

  it('Cobertura y Avance', async () => {
    const b = await renderCoberturaAvancePdf({
      projectName: 'P', clientName: 'C', generatedBy: 'Test Auditor', generatedAt: now,
      reportFunnel: [
        { stage: 'PENDIENTE', reached: true, current: false },
        { stage: 'EVALUACION_COMPLETA', reached: true, current: true },
        { stage: 'INFORME_FINAL', reached: false, current: false },
      ],
      instancesByStatus: { EN_PROGRESO: 2, APROBADO: 3 }, progressPct: 60,
    });
    expect(isPdf(b)).toBe(true);
  });
});
