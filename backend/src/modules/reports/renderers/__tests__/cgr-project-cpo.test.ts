import { describe, it, expect } from 'vitest';
import { computeProjectCPO, normalizeFormCode, thresholdForEscala } from '../../cgr-project-cpo.js';
import { CONCLUSION_GUIA, renderCGRExecutivePdf } from '../executive-report-cgr.js';
import { renderCGRAnalyticalPdf } from '../analytical-report-cgr.js';

const ev = (componentId: string, vo: number, vr: number, cpo: number, sinDatos = false) => ({
  cpoSystem: cpo,
  components: [{ componentId, componentName: componentId, vo, vr, cpo, sinDatos, factors: [] }],
});

describe('computeProjectCPO (cuadro resumen PCI, G/CE-018 v2 p. 52)', () => {
  it('FC = (ΣVO/n)/VO con n componentes evaluados; CPO PCI = promedio de CPO', () => {
    const r = computeProjectCPO([
      { instanceId: 'a', formCode: 'F-6209', cgrEvaluation: ev('c1', 118, 30, 0.25) },
      { instanceId: 'b', formCode: 'F-6210', cgrEvaluation: ev('c2', 28, 20, 0.7) },
      { instanceId: 'c', formCode: 'F-6211', cgrEvaluation: ev('c3', 526, 400, 0.76) },
      { instanceId: 'd', formCode: 'F-6212', cgrEvaluation: ev('c4', 37, 20, 0.54) },
      { instanceId: 'e', formCode: 'F-6213', cgrEvaluation: ev('c5', 33, 20, 0.6) },
    ]);
    expect(r.n).toBe(5);
    expect(r.completo).toBe(true);
    expect(r.totalVO).toBe(742);
    const f = r.forms.find((x) => x.formCode === 'F-6209')!;
    expect(f.fc).toBeCloseTo(1.2576, 4); // valor de ejemplo de la guía
    expect(f.vop).toBeCloseTo(148.4, 2);
    expect(r.cpo).toBeCloseTo((0.25 + 0.7 + 0.76 + 0.54 + 0.6) / 5, 4);
    expect(r.nivel).toBe('EFICAZ_CON_SALVEDADES');
  });

  it('excluye componentes sin datos (no cuentan como CPO 0) y marca evaluación incompleta', () => {
    const r = computeProjectCPO([
      { instanceId: 'a', formCode: 'F-6209', cgrEvaluation: ev('c1', 10, 8, 0.8) },
      { instanceId: 'b', formCode: 'F-6210', cgrEvaluation: ev('c2', 0, 0, 0, true) },
      { instanceId: 'c', formCode: 'F-6211', cgrEvaluation: null },
    ]);
    expect(r.n).toBe(1);
    expect(r.cpo).toBe(0.8);
    expect(r.completo).toBe(false);
    expect(r.formsSinDatos).toEqual(['F-6210']);
    expect(r.formsFaltantes).toEqual(['F-6211', 'F-6212', 'F-6213']);
  });

  it('agrupa formularios legacy -CE18 con su código base e ignora plantillas no oficiales', () => {
    const r = computeProjectCPO([
      { instanceId: 'a', formCode: 'F-6209-CE18', cgrEvaluation: ev('c1', 10, 5, 0.5) },
      { instanceId: 'x', formCode: 'OTRO-1', cgrEvaluation: ev('cx', 10, 0, 0) },
    ]);
    expect(r.forms.map((f) => f.formCode)).toEqual(['F-6209']);
    expect(r.formsNoOficiales).toEqual(['OTRO-1']);
    expect(r.cpo).toBe(0.5);
  });

  it('sin diagnósticos → cpo null', () => {
    expect(computeProjectCPO([]).cpo).toBeNull();
  });
});

describe('helpers', () => {
  it('normalizeFormCode / thresholdForEscala', () => {
    expect(normalizeFormCode('F-6213-CE18')).toBe('F-6213');
    expect(thresholdForEscala('BINARIA', 3)).toBe(1);
    expect(thresholdForEscala('ESCALA_0_5', 4)).toBe(4);
    expect(thresholdForEscala('ESCALA_0_5', null)).toBe(3);
  });

  it('conclusiones literales de la guía (§7.2.1 f)', () => {
    expect(CONCLUSION_GUIA.EFICAZ).toBe('El Proceso de Control Interno evaluado es eficaz sin perjuicio de las deficiencias mencionadas en los resultados de la evaluación.');
  });
});

describe('renderers CGR', () => {
  const pci = computeProjectCPO([{ instanceId: 'a', formCode: 'F-6209', cgrEvaluation: ev('c1', 10, 2, 0.2) }]);
  const common = {
    projectName: 'P', clientName: 'Entidad', evaluationPeriodStart: new Date('2024-01-01'), evaluationPeriodEnd: new Date('2024-12-31'),
    fechaEmision: new Date('2025-02-01'), fechaEmisionDefinitiva: false, fechaEmisionNota: 'BORRADOR', generatedAt: new Date(),
    destinatarioRole: 'Máxima Autoridad Ejecutiva', auditorName: 'A', auditorRole: 'GERENTE', auditorLicense: null,
  };

  it('genera el informe ejecutivo (PDF) con evaluación parcial', async () => {
    const buf = await renderCGRExecutivePdf({
      ...common, reportNumber: 'X', fechaCorte: new Date('2024-12-31'), fechaCorteRegistrada: false,
      origenOrden: null, alcance: null, categoriasObjetivos: ['OPERACIONES'], questionnaireCodes: ['F-6209'], muestreos: [],
      pci, deficiencias: [{ numero: 1, titulo: 'T'.repeat(280), formCode: 'F-6209', componentName: 'Ambiente de Control', factorName: 'F', deficiencyType: 'CONTROL_MAL_APLICADO', significatividad: 'MUY_SIGNIFICATIVAS' }],
      strengths: [], paragraphEmphasis: null, informesResponsabilidad: [],
    });
    expect(buf.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('genera el informe analítico (PDF) con textos largos sin truncar', async () => {
    const buf = await renderCGRAnalyticalPdf({
      ...common, reportNumber: 'Y', reportNumberEjecutivo: 'X',
      deficiencies: [{
        id: 'd', numero: 1, formCode: 'F-6209', componentName: 'Ambiente de Control', factorName: 'F', deficiencyType: 'CONTROL_INEXISTENTE',
        significatividad: 'MUY_SIGNIFICATIVAS', titulo: 'T', condicion: 'palabra '.repeat(1500), criterio: 'k', causa: 'Falta de diseño del control.',
        efecto: 'e', recomendacion: 'r', comentariosResponsables: null, opinionResponsables: null, recomendacionAceptada: null, fechaImplantacion: null,
      }],
    });
    expect(buf.subarray(0, 4).toString()).toBe('%PDF');
  });
});
