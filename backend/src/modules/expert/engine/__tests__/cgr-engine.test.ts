import { describe, it, expect } from 'vitest';
import {
  classifyByCPO,
  classifyDeficiency,
  computeCGRSystem,
  DEFAULT_CGR_CONFIG,
  deriveBinary,
  deriveDeficiencyType,
  type CGRSystemInput,
} from '../cgr-engine.js';

// Helpers
const mkQ = (designAnswer: string | null, complianceScore: number | null, id = 'q') => ({
  questionId: id,
  designAnswer,
  complianceScore,
});

const mkFactor = (
  id: string,
  questions: Array<{ questionId: string; designAnswer: string | null; complianceScore: number | null }>,
) => ({ factorId: id, name: id, code: null, questions });

const mkComponent = (id: string, factors: ReturnType<typeof mkFactor>[]) => ({
  componentId: id,
  name: id,
  factors,
});

describe('classifyByCPO — Tabla Nº 4 G/CE-018 v2', () => {
  it('CPO=1.0 → EFICAZ', () => {
    expect(classifyByCPO(1.0)).toBe('EFICAZ');
  });
  it('CPO=0.67 (límite inferior) → EFICAZ', () => {
    expect(classifyByCPO(0.67)).toBe('EFICAZ');
  });
  it('CPO=0.5 → EFICAZ_CON_SALVEDADES', () => {
    expect(classifyByCPO(0.5)).toBe('EFICAZ_CON_SALVEDADES');
  });
  it('CPO=0.34 (límite inferior salvedades) → EFICAZ_CON_SALVEDADES', () => {
    expect(classifyByCPO(0.34)).toBe('EFICAZ_CON_SALVEDADES');
  });
  it('CPO=0.20 → INEFICAZ', () => {
    expect(classifyByCPO(0.2)).toBe('INEFICAZ');
  });
  it('CPO=0 → INEFICAZ', () => {
    expect(classifyByCPO(0)).toBe('INEFICAZ');
  });
});

describe('classifyDeficiency — Tabla Nº 6 G/CE-018 v2', () => {
  it('CPO=1.0 → NO_SIGNIFICATIVAS', () => {
    expect(classifyDeficiency(1.0)).toBe('NO_SIGNIFICATIVAS');
  });
  it('CPO=0.5 → SIGNIFICATIVAS', () => {
    expect(classifyDeficiency(0.5)).toBe('SIGNIFICATIVAS');
  });
  it('CPO=0.2 → MUY_SIGNIFICATIVAS', () => {
    expect(classifyDeficiency(0.2)).toBe('MUY_SIGNIFICATIVAS');
  });
});

describe('deriveBinary — escala 0-5 → binaria CGR', () => {
  it('score >= threshold → 1', () => {
    expect(deriveBinary(3, 3)).toBe(1);
    expect(deriveBinary(5, 3)).toBe(1);
  });
  it('score < threshold → 0', () => {
    expect(deriveBinary(2, 3)).toBe(0);
    expect(deriveBinary(0, 3)).toBe(0);
  });
  it('null score → 0', () => {
    expect(deriveBinary(null, 3)).toBe(0);
  });
  it('threshold configurable (≥4)', () => {
    expect(deriveBinary(3, 4)).toBe(0);
    expect(deriveBinary(4, 4)).toBe(1);
  });
});

describe('deriveDeficiencyType — Tabla Nº 5 G/CE-018 v2', () => {
  it('diseño=SI, eficacia=1 → NINGUNA', () => {
    expect(deriveDeficiencyType('SI', 5)).toBe('NINGUNA');
  });
  it('diseño=SI, eficacia=0 → CONTROL_MAL_APLICADO', () => {
    expect(deriveDeficiencyType('SI', 1)).toBe('CONTROL_MAL_APLICADO');
  });
  it('diseño=NO, eficacia=0 → CONTROL_INEXISTENTE', () => {
    expect(deriveDeficiencyType('NO', 0)).toBe('CONTROL_INEXISTENTE');
  });
  it('diseño=NO, eficacia=1 → CONTROL_NO_DISENADO', () => {
    expect(deriveDeficiencyType('NO', 5)).toBe('CONTROL_NO_DISENADO');
  });
  it('diseño=NA → null (excluida)', () => {
    expect(deriveDeficiencyType('NA', 5)).toBeNull();
  });
  it('diseño=null → null', () => {
    expect(deriveDeficiencyType(null, 3)).toBeNull();
  });
  it('threshold configurable cambia eficacia', () => {
    expect(deriveDeficiencyType('SI', 3, 3)).toBe('NINGUNA');
    expect(deriveDeficiencyType('SI', 3, 4)).toBe('CONTROL_MAL_APLICADO');
  });
});

describe('computeCGRSystem — factor', () => {
  it('todas respondidas SI/score=5 → CPO=1 EFICAZ', () => {
    const input: CGRSystemInput = {
      components: [
        mkComponent('c1', [
          mkFactor('f1', [mkQ('SI', 5, 'q1'), mkQ('SI', 5, 'q2'), mkQ('SI', 5, 'q3')]),
        ]),
      ],
    };
    const result = computeCGRSystem(input);
    expect(result.cpoSystem).toBe(1);
    expect(result.nivelSystem).toBe('EFICAZ');
    expect(result.components[0]?.factors[0]?.cpo).toBe(1);
  });

  it('mitad NO → CPO≈0.5 EFICAZ_CON_SALVEDADES', () => {
    const input: CGRSystemInput = {
      components: [
        mkComponent('c1', [
          mkFactor('f1', [mkQ('SI', 5, 'q1'), mkQ('SI', 5, 'q2'), mkQ('NO', 0, 'q3'), mkQ('NO', 0, 'q4')]),
        ]),
      ],
    };
    const result = computeCGRSystem(input);
    expect(result.cpoSystem).toBe(0.5);
    expect(result.nivelSystem).toBe('EFICAZ_CON_SALVEDADES');
  });

  it('todas NO → CPO=0 INEFICAZ', () => {
    const input: CGRSystemInput = {
      components: [
        mkComponent('c1', [
          mkFactor('f1', [mkQ('NO', 0, 'q1'), mkQ('NO', 0, 'q2')]),
        ]),
      ],
    };
    const result = computeCGRSystem(input);
    expect(result.cpoSystem).toBe(0);
    expect(result.nivelSystem).toBe('INEFICAZ');
  });

  it('NA reduce VO (no cuenta en denominador)', () => {
    const input: CGRSystemInput = {
      components: [
        mkComponent('c1', [
          mkFactor('f1', [mkQ('SI', 5, 'q1'), mkQ('NA', null, 'q2'), mkQ('NA', null, 'q3')]),
        ]),
      ],
    };
    const result = computeCGRSystem(input);
    expect(result.components[0]?.factors[0]?.vo).toBe(1);
    expect(result.components[0]?.factors[0]?.vr).toBe(1);
    expect(result.components[0]?.factors[0]?.naCount).toBe(2);
    expect(result.cpoSystem).toBe(1);
  });

  it('todas NA → VO=0 CPO=0', () => {
    const input: CGRSystemInput = {
      components: [
        mkComponent('c1', [mkFactor('f1', [mkQ('NA', null, 'q1'), mkQ('NA', null, 'q2')])]),
      ],
    };
    const result = computeCGRSystem(input);
    expect(result.components[0]?.vo).toBe(0);
    expect(result.cpoSystem).toBe(0);
  });
});

describe('computeCGRSystem — FC normaliza igualdad importancia entre componentes', () => {
  it('2 componentes con distinto VO → FC compensa', () => {
    const input: CGRSystemInput = {
      components: [
        mkComponent('c1', [mkFactor('f1', [mkQ('SI', 5, 'q1'), mkQ('SI', 5, 'q2')])]),
        mkComponent('c2', [mkFactor('f2', Array.from({ length: 10 }, (_, i) => mkQ('SI', 5, `q${i}`)))]),
      ],
    };
    const result = computeCGRSystem(input);
    // totalVO = 12, idealPerComp = 6
    // c1: vo=2, fc=6/2=3, vrp=2*3=6
    // c2: vo=10, fc=6/10=0.6, vrp=10*0.6=6
    expect(result.components[0]?.fc).toBe(3);
    expect(result.components[1]?.fc).toBe(0.6);
    expect(result.components[0]?.vrp).toBe(6);
    expect(result.components[1]?.vrp).toBe(6);
    // Sistema: ambos eficaces, CPO=1
    expect(result.cpoSystem).toBe(1);
  });

  it('FC garantiza que sistema=eficaz aunque componente pequeño con muchos errores', () => {
    const input: CGRSystemInput = {
      components: [
        // c1 perfecto (10/10 → CPO=1)
        mkComponent('c1', [mkFactor('f1', Array.from({ length: 10 }, (_, i) => mkQ('SI', 5, `a${i}`)))]),
        // c2 perfecto (10/10)
        mkComponent('c2', [mkFactor('f2', Array.from({ length: 10 }, (_, i) => mkQ('SI', 5, `b${i}`)))]),
        // c3 muy pequeño con 0/2
        mkComponent('c3', [mkFactor('f3', [mkQ('NO', 0, 'c1'), mkQ('NO', 0, 'c2')])]),
      ],
    };
    const result = computeCGRSystem(input);
    // totalVO = 22, ideal = 22/3 ≈ 7.33
    // c1: vrp = 10 * 7.33/10 = 7.33
    // c2: vrp = 10 * 7.33/10 = 7.33
    // c3: vrp = 0 * 7.33/2 = 0
    // totalVOP = 22, totalVRP ≈ 14.67
    // CPO sistema ≈ 14.67/22 ≈ 0.6667 → EFICAZ_CON_SALVEDADES (< 0.67, frontera)
    expect(result.cpoSystem).toBeCloseTo(0.6667, 3);
    expect(result.nivelSystem).toBe('EFICAZ_CON_SALVEDADES');
    expect(result.components[2]?.nivel).toBe('INEFICAZ');
  });
});

describe('computeCGRSystem — sistema completo con escala G/CE-018', () => {
  it('5 componentes balanceados (VO total grande) → CPO sistema correcto', () => {
    const input: CGRSystemInput = {
      components: Array.from({ length: 5 }, (_, ci) =>
        mkComponent(`c${ci}`, [
          mkFactor(`f${ci}`, Array.from({ length: 30 }, (_, qi) => mkQ('SI', 5, `c${ci}q${qi}`))),
        ]),
      ),
    };
    const result = computeCGRSystem(input);
    expect(result.totalVO).toBe(150);
    expect(result.cpoSystem).toBe(1);
    expect(result.nivelSystem).toBe('EFICAZ');
  });
});

describe('computeCGRSystem — threshold configurable', () => {
  it('threshold=4 → score=3 ya no califica como eficaz', () => {
    const input: CGRSystemInput = {
      components: [
        mkComponent('c1', [mkFactor('f1', [mkQ('SI', 3, 'q1'), mkQ('SI', 3, 'q2')])]),
      ],
    };
    const r3 = computeCGRSystem(input, { binaryThreshold: 3 });
    const r4 = computeCGRSystem(input, { binaryThreshold: 4 });
    expect(r3.cpoSystem).toBe(1);
    expect(r4.cpoSystem).toBe(0);
  });

  it('default config = 3', () => {
    expect(DEFAULT_CGR_CONFIG.binaryThreshold).toBe(3);
  });
});

describe('computeCGRSystem — significatividad por componente', () => {
  it('clasifica componentes por nivel correctamente', () => {
    const input: CGRSystemInput = {
      components: [
        mkComponent('eficaz', [mkFactor('f', [mkQ('SI', 5, 'a'), mkQ('SI', 5, 'b'), mkQ('SI', 5, 'c')])]),
        mkComponent('salvedades', [mkFactor('f', [mkQ('SI', 5, 'a'), mkQ('NO', 0, 'b')])]),
        mkComponent('ineficaz', [mkFactor('f', [mkQ('NO', 0, 'a'), mkQ('NO', 0, 'b'), mkQ('NO', 0, 'c')])]),
      ],
    };
    const result = computeCGRSystem(input);
    expect(result.components[0]?.nivel).toBe('EFICAZ');
    expect(result.components[0]?.significatividadDeficiencias).toBe('NO_SIGNIFICATIVAS');
    expect(result.components[1]?.nivel).toBe('EFICAZ_CON_SALVEDADES');
    expect(result.components[1]?.significatividadDeficiencias).toBe('SIGNIFICATIVAS');
    expect(result.components[2]?.nivel).toBe('INEFICAZ');
    expect(result.components[2]?.significatividadDeficiencias).toBe('MUY_SIGNIFICATIVAS');
  });
});

describe('computeCGRSystem — conclusión textual G/CE-018 § 7.2.1 f)', () => {
  it('EFICAZ — conclusión con cliente', () => {
    const input: CGRSystemInput = {
      components: [mkComponent('c1', [mkFactor('f1', [mkQ('SI', 5, 'q1')])])],
    };
    const result = computeCGRSystem(input, DEFAULT_CGR_CONFIG, 'ACME S.A.');
    expect(result.conclusion).toContain('ACME S.A.');
    expect(result.conclusion).toContain('EFICAZ');
  });

  it('INEFICAZ — conclusión menciona efectos muy significativos', () => {
    const input: CGRSystemInput = {
      components: [mkComponent('c1', [mkFactor('f1', [mkQ('NO', 0, 'q1')])])],
    };
    const result = computeCGRSystem(input);
    expect(result.conclusion).toContain('INEFICAZ');
    expect(result.conclusion).toContain('muy significativos');
  });
});

describe('computeCGRSystem — FC por nivel (G/CE-018 v2, cuadros resumen)', () => {
  const q = (id: string, ok: boolean) => ({ questionId: id, designAnswer: 'SI', complianceScore: ok ? 1 : 0 });
  it('CPO del componente = promedio de CPO de factores raíz (no ΣVR/ΣVO) y anidación por parentId', () => {
    const r = computeCGRSystem({
      components: [{
        componentId: 'c', name: 'Actividades de Control',
        factors: [
          { factorId: 'a', name: 'A', code: null, questions: Array.from({ length: 10 }, (_, i) => q(`a${i}`, true)) },
          { factorId: 's', name: 'Cumplimiento', code: null, questions: [] },
          { factorId: 's1', name: 'S1', code: null, parentId: 's', questions: [q('x1', true), q('x2', true)] },
          { factorId: 's2', name: 'S2', code: null, parentId: 's', questions: [q('y1', false), q('y2', false), q('y3', false), q('y4', false)] },
        ],
      }],
    }, { binaryThreshold: 1 });
    const comp = r.components[0]!;
    // s = (1 + 0)/2 = 0.5 ; componente = (1 + 0.5)/2 = 0.75  (ΣVR/ΣVO daría 12/16 = 0.75 por casualidad → validar s)
    expect(comp.factors.find((f) => f.factorId === 's')!.cpo).toBe(0.5);
    expect(comp.cpo).toBe(0.75);
    expect(comp.factors.find((f) => f.factorId === 's1')!.fc).toBeCloseTo(1.5, 4); // (2+4)/2 / 2
    expect(comp.sinDatos).toBe(false);
  });
  it('componente todo N/A → sinDatos', () => {
    const r = computeCGRSystem({ components: [{ componentId: 'c', name: 'X', factors: [{ factorId: 'f', name: 'F', code: null, questions: [{ questionId: 'q', designAnswer: 'NA', complianceScore: null }] }] }] });
    expect(r.components[0]!.sinDatos).toBe(true);
  });
});
