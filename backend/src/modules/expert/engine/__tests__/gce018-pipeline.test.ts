import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  runGce018Pipeline,
  fuzzify,
  argmaxNivel,
  type PipelineInput,
  type PipelineResponse,
} from '../gce018-pipeline.js';
import { classifyByCPO } from '../cgr-engine.js';
import {
  MF_TABLA4,
  REGLAS_GCE018,
  RECOMENDACIONES_GCE018,
} from '../knowledge-base/gce018.js';
import { ETIQUETA_CGR, type FuzzyRuleInput } from '../types.js';

const toRule = (r: (typeof REGLAS_GCE018)[number]): FuzzyRuleInput => ({
  id: r.code,
  code: r.code,
  source: r.source,
  componentId: null,
  antecedent: r.antecedent,
  consequent: { linguisticValue: r.consequent },
  weight: r.weight,
});

const COMPONENT_RULES = REGLAS_GCE018.filter((r) => r.scope === 'COMPONENTE').map(toRule);
const PCI_RULES = REGLAS_GCE018.filter((r) => r.scope === 'PCI').map(toRule);
const REC_RULES = RECOMENDACIONES_GCE018.map((r) => ({
  id: r.name,
  name: r.name,
  scope: r.scope,
  scopeId: null,
  antecedent: r.antecedent,
  templateEs: r.templateEs,
  severity: r.severity,
  minMu: r.minMu,
  source: r.source,
}));

/**
 * Construye una instancia con un factor hoja por componente y 100 preguntas por factor,
 * de modo que CPO = (#preguntas con calificación ≥ 3) / 100.
 */
function build(cpos: Record<string, number>, opts: { ac?: string } = {}): PipelineInput {
  const names = Object.keys(cpos);
  const components = names.map((n) => ({ id: `c-${n}`, name: n, esAmbienteControl: n === (opts.ac ?? 'Ambiente de Control') }));
  const factors = names.map((n) => ({ id: `f-${n}`, name: `Factor ${n}`, code: `F-${n}`, componentId: `c-${n}`, parentId: null }));
  const questions: { id: string; factorId: string }[] = [];
  const responses: PipelineResponse[] = [];
  for (const n of names) {
    const ok = Math.round(cpos[n]! * 100);
    for (let i = 0; i < 100; i++) {
      const id = `q-${n}-${i}`;
      questions.push({ id, factorId: `f-${n}` });
      responses.push({ mainQuestionId: id, designAnswer: 'SI', complianceScore: i < ok ? 5 : 0 });
    }
  }
  return {
    components,
    factors,
    questions,
    responses,
    binaryThreshold: 3,
    componentRules: COMPONENT_RULES,
    pciRules: PCI_RULES,
    recommendationRules: REC_RULES,
  };
}

describe('Base de conocimiento — funciones de pertenencia Tabla Nº 4', () => {
  it('cruzan μ = 0.5 exactamente en los cortes 0.34 y 0.67', () => {
    const at034 = fuzzify(0.34, MF_TABLA4);
    const at067 = fuzzify(0.67, MF_TABLA4);
    expect(at034.Deficiente).toBeCloseTo(0.5);
    expect(at034.Aceptable).toBeCloseTo(0.5);
    expect(at067.Aceptable).toBeCloseTo(0.5);
    expect(at067.Satisfactorio).toBeCloseTo(0.5);
  });

  it('valen 1 en los extremos del universo (hombros)', () => {
    expect(fuzzify(0, MF_TABLA4).Deficiente).toBe(1);
    expect(fuzzify(1, MF_TABLA4).Satisfactorio).toBe(1);
  });

  it('forman una partición (Σμ = 1) en todo [0,1]', () => {
    fc.assert(fc.property(fc.double({ min: 0, max: 1, noNaN: true }), (x) => {
      const m = fuzzify(x, MF_TABLA4);
      return Math.abs(m.Deficiente + m.Aceptable + m.Satisfactorio - 1) < 1e-9;
    }));
  });

  it('el nivel por máxima pertenencia coincide con la clasificación nítida de la guía', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 1000 }), (k) => {
      const x = k / 1000;
      const lv = argmaxNivel(fuzzify(x, MF_TABLA4));
      const esperado = classifyByCPO(x);
      const mapa = { EFICAZ: 'Satisfactorio', EFICAZ_CON_SALVEDADES: 'Aceptable', INEFICAZ: 'Deficiente' } as const;
      return lv === mapa[esperado];
    }));
  });
});

describe('Hechos de entrada — calificación binaria (§5.16.2 f)', () => {
  it('calificación ≥ umbral → 1; NA se excluye del óptimo; diseño NO no anula la eficacia', () => {
    const input: PipelineInput = {
      components: [{ id: 'c', name: 'Ambiente de Control', esAmbienteControl: true }],
      factors: [{ id: 'f', name: 'F', code: null, componentId: 'c', parentId: null }],
      questions: [{ id: 'q1', factorId: 'f' }, { id: 'q2', factorId: 'f' }, { id: 'q3', factorId: 'f' }, { id: 'q4', factorId: 'f' }],
      responses: [
        { mainQuestionId: 'q1', designAnswer: 'SI', complianceScore: 3 },  // 1
        { mainQuestionId: 'q2', designAnswer: 'SI', complianceScore: 2 },  // 0
        { mainQuestionId: 'q3', designAnswer: 'NO', complianceScore: 5 },  // 1: control no diseñado que funciona (Tabla Nº 5)
        { mainQuestionId: 'q4', designAnswer: 'NA', complianceScore: null }, // excluida
      ],
      binaryThreshold: 3,
      componentRules: COMPONENT_RULES,
      pciRules: PCI_RULES,
      recommendationRules: [],
    };
    const out = runGce018Pipeline(input);
    const f = out.factorResults[0]!;
    expect(f.vo).toBe(3);
    expect(f.vr).toBe(2);
    expect(f.score).toBeCloseTo(2 / 3, 4);
  });
});

describe('Reglas G/CE-018 — inferencia por componente', () => {
  it('sin efecto del Ambiente de Control, el nivel inferido coincide con la Tabla Nº 4', () => {
    const out = runGce018Pipeline(build({ 'Ambiente de Control': 0.9, Supervisión: 0.5, 'Evaluación de Riesgos': 0.1 }));
    const byName = Object.fromEntries(out.componentResults.map((c) => [c.name, c]));
    expect(byName['Ambiente de Control']!.nivelCGR).toBe('Eficaz');
    expect(byName['Supervisión']!.nivelCGR).toBe('Eficaz con salvedades');
    expect(byName['Evaluación de Riesgos']!.nivelCGR).toBe('Ineficaz');
  });

  it('p. 53: un Ambiente de Control ineficaz NO degrada mecánicamente a los demás componentes', () => {
    const out = runGce018Pipeline(build({ 'Ambiente de Control': 0.1, Supervisión: 0.9 }));
    const sup = out.componentResults.find((c) => c.name === 'Supervisión')!;
    expect(sup.nivelTabla4).toBe('EFICAZ');
    expect(sup.nivelCGR).toBe('Eficaz');
    const fired = out.firingTraces.find((t) => t.componentId === sup.componentId)!.rules.map((r) => r.code);
    expect(fired.some((c) => (c ?? '').startsWith('GCE-AC'))).toBe(false);
  });

  it('el Ambiente de Control no se degrada a sí mismo', () => {
    const out = runGce018Pipeline(build({ 'Ambiente de Control': 0.5, Supervisión: 0.9 }));
    const ac = out.componentResults.find((c) => c.name === 'Ambiente de Control')!;
    expect(ac.nivelCGR).toBe('Eficaz con salvedades');
  });
});

describe('Reglas G/CE-018 — inferencia del PCI', () => {
  it('p. 81: el PCI puede ser Eficaz aunque algún componente sea Ineficaz', () => {
    const out = runGce018Pipeline(build({ 'Ambiente de Control': 0.95, Supervisión: 0.95, 'Actividades de Control': 0.95, 'Información y Comunicación': 0.95, 'Evaluación de Riesgos': 0.2 }));
    expect(out.pci.nivelTabla4).toBe('EFICAZ');          // promedio = 0.80
    expect(out.pci.nivelCGR).toBe('Eficaz');
    expect(out.componentResults.find((c) => c.name === 'Evaluación de Riesgos')!.nivelCGR).toBe('Ineficaz');
  });

  it('PCI eficaz y todos los componentes eficaces → Eficaz', () => {
    const out = runGce018Pipeline(build({ 'Ambiente de Control': 0.9, Supervisión: 0.8 }));
    expect(out.pci.nivelCGR).toBe('Eficaz');
    expect(out.overallAssessment).toMatch(/^Eficaz \(CPO 0\.85\)$/);
  });

  it('CPO del PCI = promedio de CPO de componentes (FC: igualdad de importancia)', () => {
    const out = runGce018Pipeline(build({ 'Ambiente de Control': 0.4, Supervisión: 0.8 }));
    expect(out.pci.cpo).toBeCloseTo(0.6, 4);
  });
});

describe('Recomendaciones desde la base de conocimiento', () => {
  it('se disparan con su fuente y se ordenan por severidad', () => {
    const out = runGce018Pipeline(build({ 'Ambiente de Control': 0.1, Supervisión: 0.5 }));
    const codes = out.recommendations.map((r) => r.code);
    expect(codes).toContain('GCE-REC-AMBIENTE-CONTROL');
    expect(codes).toContain('GCE-REC-COMP-MUY-SIGNIFICATIVAS');
    expect(out.recommendations.every((r) => r.fuente && r.fuente.includes('G/CE-018'))).toBe(true);
    expect(out.recommendations[0]!.severity).toBe('critical');
    expect(out.recommendations.some((r) => r.texto.includes('${'))).toBe(false);
  });
});

describe('Memoria de trabajo', () => {
  it('registra hechos iniciales y derivados, y la cadena del PCI llega hasta las respuestas', () => {
    const out = runGce018Pipeline(build({ 'Ambiente de Control': 0.9, Supervisión: 0.5 }));
    const snap = out.wm.snapshot();
    expect(snap.porTipo['RESPUESTA']).toBe(200);
    expect(snap.porTipo['EFICACIA_PREGUNTA']).toBe(200);
    expect(snap.porTipo['INFERENCIA_COMPONENTE']).toBe(2);
    expect(snap.porTipo['INFERENCIA_PCI']).toBe(1);
    const cadena = out.wm.cadena('inf:pci');
    expect(cadena.some((h) => h.tipo === 'RESPUESTA')).toBe(true);
    expect(cadena[cadena.length - 1]!.clave).toBe('inf:pci');
  });

  it('cada hecho derivado de conocimiento cita la guía', () => {
    const out = runGce018Pipeline(build({ 'Ambiente de Control': 0.9 }));
    for (const tipo of ['EFICACIA_PREGUNTA', 'CPO_FACTOR', 'CPO_COMPONENTE', 'CPO_PCI', 'PERTENENCIA'] as const) {
      expect(out.wm.porTipo(tipo).every((h) => (h.fuente ?? '').includes('G/CE-018'))).toBe(true);
    }
  });
});

describe('Sensibilidad (override de CPO de factor)', () => {
  it('forzar el CPO de un factor cambia el nivel inferido', () => {
    const input = build({ 'Ambiente de Control': 0.9, Supervisión: 0.5 });
    const base = runGce018Pipeline(input);
    const hypo = runGce018Pipeline({ ...input, factorCpoOverride: new Map([['f-Supervisión', 0.9]]) });
    expect(base.componentResults.find((c) => c.name === 'Supervisión')!.nivelCGR).toBe(ETIQUETA_CGR.Aceptable);
    expect(hypo.componentResults.find((c) => c.name === 'Supervisión')!.nivelCGR).toBe(ETIQUETA_CGR.Satisfactorio);
  });
});

describe('Ambiente de Control del proyecto (otra instancia F-6209)', () => {
  it('registra el Ambiente de Control del proyecto como hecho y recomienda priorizarlo, sin degradar', () => {
    const input = { ...build({ Supervisión: 0.9 }), nombreEvaluacion: 'Supervisión', ambienteControlExterno: { cpo: 0.1, instanceId: 'inst-ac', diagnosisId: 'd-ac', aprobado: true } };
    const out = runGce018Pipeline(input);
    const sup = out.componentResults[0]!;
    expect(sup.nivelCGR).toBe('Eficaz');
    expect(out.pci.ambienteControl).toMatchObject({ origen: 'PROYECTO', cpo: 0.1, instanceId: 'inst-ac', diagnosisId: 'd-ac', aprobado: true });
    expect(out.wm.has('cpo:ambiente_control:proyecto')).toBe(true);
    expect(out.recommendations.map((r) => r.code)).toContain('GCE-REC-AMBIENTE-CONTROL');
  });

  it('sin diagnóstico F-6209 en el proyecto advierte y no degrada', () => {
    const out = runGce018Pipeline({ ...build({ Supervisión: 0.9 }), nombreEvaluacion: 'Supervisión' });
    expect(out.componentResults[0]!.nivelCGR).toBe('Eficaz');
    expect(out.pci.ambienteControl.origen).toBe('NO_DISPONIBLE');
    expect(out.warnings.some((w) => w.includes('F-6209'))).toBe(true);
  });

  it('las recomendaciones globales nombran el formulario evaluado, no el PCI', () => {
    const out = runGce018Pipeline({ ...build({ Supervisión: 0.1 }), nombreEvaluacion: 'Supervisión' });
    const rec = out.recommendations.find((r) => r.code === 'GCE-REC-PCI-INEFICAZ')!;
    expect(rec.texto.startsWith('Supervisión es INEFICAZ')).toBe(true);
    expect(out.pci.ambito).toBe('Supervisión');
  });
});

describe('Explicación del ajuste respecto de la Tabla Nº 4', () => {
  it('sin reglas de ajuste, el nivel coincide con la Tabla Nº 4 y no se agrega explicación', () => {
    const out = runGce018Pipeline({ ...build({ 'Evaluación de Riesgos': 0.5 }), nombreEvaluacion: 'Evaluación de Riesgos', ambienteControlExterno: { cpo: 0, instanceId: 'ac' } });
    expect(out.overallAssessment).toBe('Eficaz con salvedades (CPO 0.50)');
  });

  it('componente sin datos: linguistic null y "Sin datos" (no se muestra como Eficaz)', () => {
    const input = build({ Supervisión: 0.9 });
    input.responses = input.responses.map((r) => ({ ...r, designAnswer: 'NA' }));
    const out = runGce018Pipeline(input);
    expect(out.componentResults[0]!.linguistic).toBeNull();
    expect(out.componentResults[0]!.nivelCGR).toBe('Sin datos');
    expect(out.pci.linguistic).toBeNull();
    expect(out.factorResults[0]!.linguistic).toBeNull();
  });

  it('sin ajuste el texto no agrega explicación', () => {
    const out = runGce018Pipeline({ ...build({ Supervisión: 0.1 }), nombreEvaluacion: 'Supervisión' });
    expect(out.overallAssessment).toBe('Ineficaz (CPO 0.10)');
  });
});

describe('Factor de Corrección por factor (igual importancia, cuadros resumen F-6209..F-6213)', () => {
  it('el CPO del componente promedia los CPO de sus factores, no Σ VR / Σ VO', () => {
    const qs = (f: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${f}-${i}`, factorId: f }));
    const questions = [...qs('fA', 10), ...qs('fB', 2)];
    const responses = questions.map((q) => ({ mainQuestionId: q.id, designAnswer: 'SI', complianceScore: q.factorId === 'fA' ? 1 : 0 }));
    const out = runGce018Pipeline({
      components: [{ id: 'c', name: 'Ambiente de Control', esAmbienteControl: true }],
      factors: [
        { id: 'fA', name: 'A', code: null, componentId: 'c', parentId: null },
        { id: 'fB', name: 'B', code: null, componentId: 'c', parentId: null },
      ],
      questions, responses, binaryThreshold: 1,
      componentRules: COMPONENT_RULES, pciRules: PCI_RULES, recommendationRules: [],
    });
    // Σ VR/Σ VO = 10/12 = 0.83 (Eficaz); con FC = (1 + 0)/2 = 0.5 (Eficaz con salvedades)
    expect(out.componentResults[0]!.cpo).toBe(0.5);
    expect(out.componentResults[0]!.vr).toBe(10);
    expect(out.componentResults[0]!.vo).toBe(12);
    expect(out.componentResults[0]!.nivelCGR).toBe('Eficaz con salvedades');
  });

  it('factores anidados: el factor padre promedia a sus hijos', () => {
    const questions = [{ id: 'q1', factorId: 'h1' }, { id: 'q2', factorId: 'h1' }, { id: 'q3', factorId: 'h1' }, { id: 'q4', factorId: 'h2' }];
    const responses = questions.map((q) => ({ mainQuestionId: q.id, designAnswer: 'SI', complianceScore: q.factorId === 'h1' ? 1 : 0 }));
    const out = runGce018Pipeline({
      components: [{ id: 'c', name: 'Actividades de Control', esAmbienteControl: false }],
      factors: [
        { id: 'p', name: 'Sistema', code: null, componentId: 'c', parentId: null },
        { id: 'h1', name: 'H1', code: null, componentId: 'c', parentId: 'p' },
        { id: 'h2', name: 'H2', code: null, componentId: 'c', parentId: 'p' },
      ],
      questions, responses, binaryThreshold: 1,
      componentRules: COMPONENT_RULES, pciRules: PCI_RULES, recommendationRules: [],
    });
    expect(out.factorResults.find((f) => f.factorId === 'p')!.score).toBe(0.5);
    expect(out.componentResults[0]!.cpo).toBe(0.5);
  });
});

describe('Agregado de la instancia usa el CPO con FC (no ΣVR/ΣVO)', () => {
  it('pci.cpo coincide con el CPO del componente corregido por FC', () => {
    const qs = (f: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${f}-${i}`, factorId: f }));
    const questions = [...qs('fA', 10), ...qs('fB', 2)];
    const responses = questions.map((q) => ({ mainQuestionId: q.id, designAnswer: 'SI', complianceScore: q.factorId === 'fA' ? 1 : 0 }));
    const out = runGce018Pipeline({
      components: [{ id: 'c', name: 'Ambiente de Control', esAmbienteControl: true }],
      factors: [
        { id: 'fA', name: 'A', code: null, componentId: 'c', parentId: null },
        { id: 'fB', name: 'B', code: null, componentId: 'c', parentId: null },
      ],
      questions, responses, binaryThreshold: 1,
      componentRules: COMPONENT_RULES, pciRules: PCI_RULES, recommendationRules: [],
    });
    expect(out.pci.cpo).toBe(0.5);
  });
});

describe('Controles sin calificar → diagnóstico preliminar (G/CE-018 p. 49)', () => {
  it('cuenta diseño vacío y SI/NO sin calificación, advierte y marca preliminar', () => {
    const input = build({ Supervisión: 0.9 });
    input.responses[0] = { ...input.responses[0]!, designAnswer: null, complianceScore: null };
    input.responses[1] = { ...input.responses[1]!, designAnswer: 'SI', complianceScore: null };
    input.responses = input.responses.filter((r) => r.mainQuestionId !== 'q-Supervisión-2'); // sin respuesta
    const out = runGce018Pipeline({ ...input, nombreEvaluacion: 'Supervisión' });
    expect(out.pci.preliminar).toBe(true);
    expect(out.pci.controlesSinCalificar).toBe(3);
    expect(out.warnings).toContain('3 controles sin calificar: diagnóstico preliminar (G/CE-018 p. 49: todos los controles deben ser calificados)');
    // No se registran silenciosamente como N/A en la explicación
    const h = out.wm.porTipo('EFICACIA_PREGUNTA').filter((x) => x.derivadoPor === 'SIN_CALIFICAR');
    expect(h).toHaveLength(3);
    expect(out.wm.porTipo('EFICACIA_PREGUNTA').filter((x) => x.derivadoPor === 'EXCLUSION_NA')).toHaveLength(0);
  });

  it('cuestionario completo → no preliminar', () => {
    const out = runGce018Pipeline(build({ Supervisión: 0.9 }));
    expect(out.pci.preliminar).toBe(false);
    expect(out.pci.controlesSinCalificar).toBe(0);
  });

  it('N/A sin justificación genera advertencia (§5.16.2 d)', () => {
    const input = build({ Supervisión: 0.9 });
    input.responses[0] = { ...input.responses[0]!, designAnswer: 'NA', complianceScore: null };
    input.responses[1] = { ...input.responses[1]!, designAnswer: 'NA', complianceScore: null, naJustification: 'No aplica: sin cartera' };
    const out = runGce018Pipeline(input);
    expect(out.pci.naSinJustificar).toBe(1);
    expect(out.warnings.some((w) => w.startsWith('1 controles N/A sin justificación'))).toBe(true);
  });
});

describe('Huella de la base de conocimiento', () => {
  it('kbHash es estable y cambia si cambian las reglas', () => {
    const a = runGce018Pipeline(build({ Supervisión: 0.9 }));
    const b = runGce018Pipeline(build({ Supervisión: 0.9 }));
    expect(a.kbHash).toMatch(/^[0-9a-f]{12}$/);
    expect(a.kbHash).toBe(b.kbHash);
    const c = runGce018Pipeline({ ...build({ Supervisión: 0.9 }), componentRules: COMPONENT_RULES.slice(1) });
    expect(c.kbHash).not.toBe(a.kbHash);
  });

  it('el Ambiente de Control no es antecedente de sí mismo en F-6209', () => {
    const selfRule = { id: 'x', code: 'X', componentId: null, antecedent: { type: 'TERM' as const, factorId: 'AMBIENTE_CONTROL', linguisticValue: 'Deficiente' as const }, consequent: { linguisticValue: 'Deficiente' as const }, weight: 1 };
    const out = runGce018Pipeline({ ...build({ 'Ambiente de Control': 0.1 }), componentRules: [...COMPONENT_RULES, selfRule] });
    const trace = out.firingTraces[0]!;
    expect(trace.rules.some((r) => r.code === 'X')).toBe(false);
  });
});

describe('Recomendaciones compuestas (antecedente con Y)', () => {
  const codes = (out: ReturnType<typeof runGce018Pipeline>, sujeto?: string) =>
    out.recommendations.filter((r) => !sujeto || r.sujeto === sujeto).map((r) => r.code);

  it('componente ineficaz Y Ambiente de Control ineficaz → priorizar el Ambiente de Control', () => {
    const out = runGce018Pipeline(build({ 'Ambiente de Control': 0.2, Actividades: 0.2 }));
    expect(codes(out, 'c-Actividades')).toContain('GCE-REC-COMP-Y-AMBIENTE');
    // El Ambiente de Control no es antecedente de sí mismo
    expect(codes(out, 'c-Ambiente de Control')).not.toContain('GCE-REC-COMP-Y-AMBIENTE');
  });

  it('no dispara si solo se cumple una de las dos condiciones', () => {
    expect(codes(runGce018Pipeline(build({ 'Ambiente de Control': 0.2, Actividades: 0.9 })))).not.toContain('GCE-REC-COMP-Y-AMBIENTE');
    expect(codes(runGce018Pipeline(build({ 'Ambiente de Control': 0.9, Actividades: 0.2 })))).not.toContain('GCE-REC-COMP-Y-AMBIENTE');
  });

  it('factor ineficaz Y componente ineficaz → deficiencias muy significativas del factor', () => {
    const out = runGce018Pipeline(build({ Actividades: 0.1 }));
    expect(codes(out, 'f-Actividades')).toContain('GCE-REC-FACTOR-EN-COMP-INEFICAZ');
    expect(codes(out, 'f-Actividades')).not.toContain('GCE-REC-FACTOR-EN-COMP-EFICAZ');
    const rec = out.recommendations.find((r) => r.code === 'GCE-REC-FACTOR-EN-COMP-INEFICAZ')!;
    expect(rec.texto).toContain('Actividades');
    // La recomendación depende del hecho inferido del componente en la memoria de trabajo
    expect(out.wm.hecho('rec:GCE-REC-FACTOR-EN-COMP-INEFICAZ:f-Actividades')?.dependeDe).toContain('inf:componente:c-Actividades');
  });

  it('factor ineficaz Y componente eficaz → deficiencias no significativas (Tabla Nº 6)', () => {
    // 3 factores raíz con CPO 0.1 / 1 / 1 → CPO componente (FC) = 0.70 → Eficaz
    const factors = ['a', 'b', 'c'].map((k) => ({ id: `f-${k}`, name: `Factor ${k}`, code: k, componentId: 'c1', parentId: null }));
    const questions: { id: string; factorId: string }[] = [];
    const responses: PipelineResponse[] = [];
    for (const f of factors) {
      for (let i = 0; i < 10; i++) {
        const id = `${f.id}-q${i}`;
        questions.push({ id, factorId: f.id });
        const ok = f.id === 'f-a' ? i < 1 : true;
        responses.push({ mainQuestionId: id, designAnswer: 'SI', complianceScore: ok ? 5 : 0 });
      }
    }
    const out = runGce018Pipeline({
      ...build({ X: 1 }),
      components: [{ id: 'c1', name: 'Información y Comunicación', esAmbienteControl: false }],
      factors,
      questions,
      responses,
    });
    expect(out.componentResults[0]!.nivelTabla4).toBe('EFICAZ');
    expect(codes(out, 'f-a')).toContain('GCE-REC-FACTOR-EN-COMP-EFICAZ');
    expect(codes(out, 'f-a')).not.toContain('GCE-REC-FACTOR-EN-COMP-INEFICAZ');
    expect(codes(out, 'f-b')).toHaveLength(0);
  });
});
