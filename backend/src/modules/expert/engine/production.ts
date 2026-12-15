// Motor de reglas de producción (encadenamiento hacia adelante) del sistema experto.
//
// Complementa al motor difuso Mamdani: el Mamdani razona sobre magnitudes continuas
// (CPO → nivel de eficacia con incertidumbre cerca de los cortes); este motor razona
// sobre HECHOS SIMBÓLICOS nítidos (diseño SI/NO, eficacia 0/1, nivel del componente)
// con reglas compuestas SI <c1> Y <c2> … ENTONCES <hechos>, tal como las Tablas Nº 5
// y Nº 6 y la p. 79 de la G/CE-018 v2.
//
// Ciclo reconocer–actuar clásico:
//   1. Equiparación: se buscan las reglas cuyo antecedente se cumple con los hechos actuales.
//   2. Resolución de conflictos: orden de la base (prioridad declarada) + refracción
//      (cada regla dispara a lo sumo una vez por caso).
//   3. Acción: la regla aserta sus conclusiones como hechos nuevos, que pueden habilitar
//      otras reglas (encadenamiento). Se repite hasta que ninguna regla es aplicable.
//
// Una conclusión que contradice un hecho ya existente es un error de la base de
// conocimiento (reglas inconsistentes) y se rechaza con excepción.

export type ValorHecho = string | number | boolean;

export type Condicion =
  | { hecho: string; igual: ValorHecho }
  | { hecho: string; distinto: ValorHecho }
  | { hecho: string; en: readonly ValorHecho[] };

export interface ReglaProduccion {
  code: string;
  /** Lectura natural de la regla: "SI … Y … ENTONCES …" */
  descripcion: string;
  /** Cita textual de la G/CE-018 v2 (página) */
  fuente: string;
  /** Antecedente: conjunción (Y) de condiciones sobre hechos */
  si: readonly Condicion[];
  /** Consecuente: hechos que la regla aserta */
  entonces: Readonly<Record<string, ValorHecho>>;
}

export interface Disparo {
  code: string;
  fuente: string;
  ciclo: number;
  /** Hechos del antecedente que la regla consumió */
  usa: string[];
  /** Hechos asertados */
  aserta: Record<string, ValorHecho>;
}

export interface ResultadoEncadenamiento {
  hechos: Record<string, ValorHecho>;
  disparos: Disparo[];
}

export class InconsistenciaBaseConocimiento extends Error {
  constructor(code: string, hecho: string, actual: ValorHecho, nuevo: ValorHecho) {
    super(
      `Regla ${code}: concluye ${hecho} = ${String(nuevo)} pero la memoria ya tiene ${hecho} = ${String(actual)}`,
    );
    this.name = 'InconsistenciaBaseConocimiento';
  }
}

export function cumple(c: Condicion, hechos: Record<string, ValorHecho>): boolean {
  if (!(c.hecho in hechos)) return false;
  const v = hechos[c.hecho]!;
  if ('igual' in c) return v === c.igual;
  if ('distinto' in c) return v !== c.distinto;
  return c.en.includes(v);
}

/**
 * Encadenamiento hacia adelante sobre un caso (marco de hechos).
 * Puro: no muta `hechosIniciales`.
 */
export function encadenarHaciaAdelante(
  hechosIniciales: Record<string, ValorHecho>,
  reglas: readonly ReglaProduccion[],
  maxCiclos = 50,
): ResultadoEncadenamiento {
  const hechos: Record<string, ValorHecho> = { ...hechosIniciales };
  const disparadas = new Set<string>();
  const disparos: Disparo[] = [];

  for (let ciclo = 1; ciclo <= maxCiclos; ciclo++) {
    // Equiparación + resolución de conflictos: primera regla aplicable no disparada
    const regla = reglas.find(
      (r) => !disparadas.has(r.code) && r.si.every((c) => cumple(c, hechos)),
    );
    if (!regla) return { hechos, disparos };

    disparadas.add(regla.code);
    for (const [h, v] of Object.entries(regla.entonces)) {
      if (h in hechos && hechos[h] !== v)
        throw new InconsistenciaBaseConocimiento(regla.code, h, hechos[h]!, v);
      hechos[h] = v;
    }
    disparos.push({
      code: regla.code,
      fuente: regla.fuente,
      ciclo,
      usa: [...new Set(regla.si.map((c) => c.hecho))],
      aserta: { ...regla.entonces },
    });
  }
  throw new Error(`Encadenamiento sin punto fijo tras ${maxCiclos} ciclos (¿reglas cíclicas?)`);
}
