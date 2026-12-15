import { describe, expect, it } from 'vitest';
import {
  classifyDeficiency,
  deriveBinary,
  deriveDeficiencyType,
  inferirDeficienciaControl,
  type NivelEficacia,
} from '../cgr-engine.js';
import { type PipelineInput, runGce018Pipeline } from '../gce018-pipeline.js';
import { H, REGLAS_PRODUCCION_GCE018 } from '../knowledge-base/gce018-produccion.js';
import {
  encadenarHaciaAdelante,
  InconsistenciaBaseConocimiento,
  type ReglaProduccion,
  type ValorHecho,
} from '../production.js';

// Oráculo: implementación nítida previa de la Tabla Nº 5 (if/else en cgr-engine), conservada
// aquí para demostrar que pasarla a reglas de producción NO cambia ningún resultado.
function tabla5Legacy(
  design: string | null | undefined,
  score: number | null | undefined,
  thr: number,
) {
  if (design === 'NA' || design === null || design === undefined) return null;
  const e = (score ?? 0) >= thr ? 1 : 0;
  if (design === 'NO' && e === 0) return 'CONTROL_INEXISTENTE';
  if (design === 'NO' && e === 1) return 'CONTROL_NO_DISENADO';
  if (design === 'SI' && e === 0) return 'CONTROL_MAL_APLICADO';
  if (design === 'SI' && e === 1) return 'NINGUNA';
  return null;
}

const NIVELES: NivelEficacia[] = ['EFICAZ', 'EFICAZ_CON_SALVEDADES', 'INEFICAZ'];
const CPO_DE_NIVEL: Record<NivelEficacia, number> = {
  EFICAZ: 0.8,
  EFICAZ_CON_SALVEDADES: 0.5,
  INEFICAZ: 0.2,
};

describe('Motor de reglas de producción — encadenamiento hacia adelante', () => {
  const r = (
    code: string,
    si: ReglaProduccion['si'],
    entonces: Record<string, ValorHecho>,
  ): ReglaProduccion => ({
    code,
    descripcion: code,
    fuente: 'test',
    si,
    entonces,
  });

  it('encadena: la conclusión de una regla habilita a la siguiente (A → B → C)', () => {
    const reglas = [
      r('R3', [{ hecho: 'b', igual: true }], { c: true }),
      r('R2', [{ hecho: 'a', igual: 1 }], { b: true }),
    ];
    const res = encadenarHaciaAdelante({ a: 1 }, reglas);
    expect(res.hechos).toEqual({ a: 1, b: true, c: true });
    expect(res.disparos.map((d) => d.code)).toEqual(['R2', 'R3']);
    expect(res.disparos[1]!.usa).toEqual(['b']);
  });

  it('antecedente compuesto: requiere TODAS las condiciones (Y)', () => {
    const reglas = [
      r(
        'R',
        [
          { hecho: 'x', igual: 'SI' },
          { hecho: 'y', en: [1, 2] },
        ],
        { z: 'ok' },
      ),
    ];
    expect(encadenarHaciaAdelante({ x: 'SI', y: 3 }, reglas).hechos.z).toBeUndefined();
    expect(encadenarHaciaAdelante({ x: 'SI' }, reglas).hechos.z).toBeUndefined();
    expect(encadenarHaciaAdelante({ x: 'SI', y: 2 }, reglas).hechos.z).toBe('ok');
  });

  it('refracción: cada regla dispara una sola vez por caso', () => {
    const reglas = [r('R', [{ hecho: 'a', distinto: 0 }], { b: 1 })];
    expect(encadenarHaciaAdelante({ a: 1 }, reglas).disparos).toHaveLength(1);
  });

  it('rechaza conclusiones contradictorias (base inconsistente)', () => {
    const reglas = [
      r('R1', [{ hecho: 'a', igual: 1 }], { b: 'x' }),
      r('R2', [{ hecho: 'a', igual: 1 }], { b: 'y' }),
    ];
    expect(() => encadenarHaciaAdelante({ a: 1 }, reglas)).toThrow(InconsistenciaBaseConocimiento);
  });

  it('no muta los hechos iniciales', () => {
    const ini = { a: 1 };
    encadenarHaciaAdelante(ini, [r('R', [{ hecho: 'a', igual: 1 }], { b: 2 })]);
    expect(ini).toEqual({ a: 1 });
  });
});

describe('Base de conocimiento de producción G/CE-018 (Tablas Nº 5, Nº 6 y p. 79)', () => {
  it('toda regla tiene código único y cita la guía con página', () => {
    const codes = REGLAS_PRODUCCION_GCE018.map((x) => x.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const regla of REGLAS_PRODUCCION_GCE018) {
      expect(regla.fuente).toMatch(/G\/CE-018 v2.*p\. \d+/);
      expect(regla.descripcion).toMatch(/^SI .+ ENTONCES /);
      expect(regla.si.length).toBeGreaterThan(0);
    }
  });

  it('las reglas de la Tabla Nº 5 y Nº 6 son compuestas (≥ 2 condiciones)', () => {
    const compuestas = REGLAS_PRODUCCION_GCE018.filter((x) => /^GCE-T[56]-/.test(x.code));
    expect(compuestas).toHaveLength(7);
    for (const regla of compuestas) expect(regla.si.length).toBeGreaterThanOrEqual(2);
  });

  it('es consistente: ningún caso del dominio produce conclusiones contradictorias', () => {
    for (const diseno of ['SI', 'NO']) {
      for (const eficacia of [0, 1]) {
        for (const nivel of [...NIVELES, undefined]) {
          const ini: Record<string, ValorHecho> = { [H.DISENO]: diseno, [H.EFICACIA]: eficacia };
          if (nivel) ini[H.NIVEL_COMPONENTE] = nivel;
          expect(() => encadenarHaciaAdelante(ini, REGLAS_PRODUCCION_GCE018)).not.toThrow();
        }
      }
    }
  });

  it('cadena de 3 niveles: T5 → T6 → INF (control inexistente en componente ineficaz)', () => {
    const res = inferirDeficienciaControl('NO', 0, 'INEFICAZ')!;
    expect(res.disparos.map((d) => d.code)).toEqual([
      'GCE-T5-01',
      'GCE-T6-01',
      'GCE-INF-01',
      'GCE-INF-03',
    ]);
    expect(res.hechos).toMatchObject({
      tipoDeficiencia: 'CONTROL_INEXISTENTE',
      afectaEficacia: true,
      significatividad: 'MUY_SIGNIFICATIVAS',
      subtitulo: 'Deficiencias Muy Significativas',
      condicion: 'Control no aplicado',
      causa: 'Falta del diseño del control',
    });
  });

  it('sin deficiencia (SI × 1) no dispara significatividad ni atributos de hallazgo', () => {
    const res = inferirDeficienciaControl('SI', 1, 'INEFICAZ')!;
    expect(res.disparos.map((d) => d.code)).toEqual(['GCE-T5-04']);
    expect(res.hechos.significatividad).toBeUndefined();
  });

  it('N/A o sin diseño: el control no se evalúa', () => {
    expect(inferirDeficienciaControl('NA', 1)).toBeNull();
    expect(inferirDeficienciaControl(null, 0)).toBeNull();
  });
});

describe('Equivalencia: reglas de producción vs. implementación nítida anterior', () => {
  it('deriveDeficiencyType coincide con la Tabla Nº 5 anterior en TODO el dominio', () => {
    for (const design of ['SI', 'NO', 'NA', null, undefined]) {
      for (const score of [null, undefined, 0, 1, 2, 3, 4, 5]) {
        for (const thr of [1, 3]) {
          expect(deriveDeficiencyType(design, score, thr)).toBe(tabla5Legacy(design, score, thr));
        }
      }
    }
  });

  it('la significatividad inferida coincide con classifyDeficiency(CPO del componente) para toda deficiencia', () => {
    for (const design of ['SI', 'NO']) {
      for (const score of [0, 5]) {
        for (const nivel of NIVELES) {
          const res = inferirDeficienciaControl(design, deriveBinary(score, 3), nivel)!;
          if (res.hechos.tipoDeficiencia === 'NINGUNA') continue;
          expect(res.hechos.significatividad).toBe(classifyDeficiency(CPO_DE_NIVEL[nivel]));
        }
      }
    }
  });
});

describe('Pipeline v3 — reglas de producción en la memoria de trabajo', () => {
  // Un componente, un factor, 4 controles: CPO = 1/3 < 0.34 → componente INEFICAZ (3° nivel)
  const input: PipelineInput = {
    components: [{ id: 'c1', name: 'Actividades de Control', esAmbienteControl: false }],
    factors: [{ id: 'f1', name: 'Factor 1', code: '1', componentId: 'c1', parentId: null }],
    questions: ['q1', 'q2', 'q3', 'q4'].map((id) => ({ id, factorId: 'f1' })),
    responses: [
      { mainQuestionId: 'q1', designAnswer: 'NO', complianceScore: 0 }, // inexistente
      { mainQuestionId: 'q2', designAnswer: 'NO', complianceScore: 1 }, // no diseñado
      { mainQuestionId: 'q3', designAnswer: 'SI', complianceScore: 0 }, // mal aplicado
      {
        mainQuestionId: 'q4',
        designAnswer: 'NA',
        complianceScore: null,
        naJustification: 'no aplica',
      },
    ],
    binaryThreshold: 1,
    componentRules: [],
    pciRules: [],
    recommendationRules: [],
  };

  it('aserta cada disparo con su cadena hasta la respuesta del auditor', () => {
    const out = runGce018Pipeline(input);
    const prod = out.wm.porTipo('REGLA_PRODUCCION');
    expect(prod.length).toBeGreaterThan(0);
    // q1: T5-01 → T6-01 → INF-01; la cadena de INF-01 incluye respuesta, eficacia y CPO del componente
    const cadena = out.wm.cadena('prod:GCE-INF-01:q1').map((h) => h.clave);
    expect(cadena).toEqual(
      expect.arrayContaining([
        'respuesta:q1',
        'eficacia:q1',
        'cpo:componente:c1',
        'prod:GCE-T5-01:q1',
        'prod:GCE-T6-01:q1',
        'prod:GCE-INF-01:q1',
      ]),
    );
    // q4 (N/A) no se evalúa
    expect(prod.some((h) => h.clave.endsWith(':q4'))).toBe(false);
  });

  it('resume las deficiencias del componente por tipo y significatividad', () => {
    const c = runGce018Pipeline(input).componentResults[0]!;
    expect(c.nivelTabla4).toBe('INEFICAZ');
    expect(c.deficiencias.controlesEvaluados).toBe(3);
    expect(c.deficiencias.porTipo).toEqual({
      CONTROL_INEXISTENTE: 1,
      CONTROL_NO_DISENADO: 1,
      CONTROL_MAL_APLICADO: 1,
    });
    expect(c.deficiencias.porSignificatividad).toEqual({ MUY_SIGNIFICATIVAS: 3 });
    expect(c.deficiencias.reglasDisparadas['GCE-T6-01']).toBe(3);
  });

  it('la Tabla Nº 5 en el pipeline coincide con deriveDeficiencyType (lo que persiste upsertResponse)', () => {
    const out = runGce018Pipeline(input);
    for (const r of input.responses) {
      const tipo =
        out.wm
          .porTipo<Record<string, unknown>>('REGLA_PRODUCCION')
          .find(
            (h) => h.clave.startsWith('prod:GCE-T5-') && h.clave.endsWith(`:${r.mainQuestionId}`),
          )?.valor.tipoDeficiencia ?? null;
      expect(tipo).toBe(
        deriveDeficiencyType(r.designAnswer, r.complianceScore, input.binaryThreshold),
      );
    }
  });
});
