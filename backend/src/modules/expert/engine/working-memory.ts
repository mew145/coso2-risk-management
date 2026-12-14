// Memoria de trabajo del sistema experto.
//
// Contiene los HECHOS del caso que se está diagnosticando (una QuestionnaireInstance):
//   - hechos iniciales: respuestas del auditor (diseño SI/NO/NA + calificación)
//   - hechos derivados: eficacia binaria, VR/VO/CPO, pertenencias difusas,
//     inferencias por componente y del PCI, recomendaciones.
//
// Cada hecho registra QUÉ lo derivó (regla, fórmula o "entrada") y la FUENTE de
// conocimiento (G/CE-018 v2) más los hechos de los que depende. Así el módulo de
// explicación puede reconstruir la cadena de razonamiento completa.
//
// Es independiente de la base de conocimiento (reglas) y del motor de inferencia:
// el motor lee hechos, dispara reglas y aserta nuevos hechos aquí.

export type TipoHecho =
  | 'RESPUESTA'              // hecho inicial: respuesta del cuestionario
  | 'EFICACIA_PREGUNTA'      // 0/1 por pregunta (§5.16.2 f)
  | 'CPO_FACTOR'             // VR, VO, CPO del factor (§5.16.2 j-k)
  | 'CPO_COMPONENTE'         // VR, VO, CPO del componente
  | 'CPO_PCI'                // CPO del Proceso de Control Interno (Tabla Nº 5, p. 53)
  | 'PERTENENCIA'            // grados de pertenencia a los niveles de la Tabla Nº 4
  | 'INFERENCIA_COMPONENTE'  // salida Mamdani por componente
  | 'INFERENCIA_PCI'         // salida Mamdani del PCI
  | 'RECOMENDACION'          // recomendación disparada
  | 'REGLA_PRODUCCION';      // conclusión de una regla de producción sobre un control (Tablas Nº 5-6, p. 79)

export interface Hecho<V = unknown> {
  clave: string;
  tipo: TipoHecho;
  valor: V;
  derivadoPor: string;      // 'ENTRADA' | código de regla | nombre de la fórmula
  fuente?: string;          // cita G/CE-018 v2
  dependeDe?: string[];     // claves de los hechos usados
  orden: number;            // orden de aserción (secuencia del razonamiento)
}

export interface AsercionOpts {
  fuente?: string;
  dependeDe?: string[];
}

export class WorkingMemory {
  private readonly hechos = new Map<string, Hecho>();
  private secuencia = 0;

  /** Agrega o reemplaza un hecho. Reemplazar conserva la trazabilidad (nuevo orden). */
  assert<V>(clave: string, tipo: TipoHecho, valor: V, derivadoPor: string, opts: AsercionOpts = {}): Hecho<V> {
    const hecho: Hecho<V> = {
      clave,
      tipo,
      valor,
      derivadoPor,
      ...(opts.fuente !== undefined && { fuente: opts.fuente }),
      ...(opts.dependeDe !== undefined && opts.dependeDe.length > 0 && { dependeDe: opts.dependeDe }),
      orden: ++this.secuencia,
    };
    this.hechos.set(clave, hecho as Hecho);
    return hecho;
  }

  has(clave: string): boolean {
    return this.hechos.has(clave);
  }

  get<V>(clave: string): V | undefined {
    return this.hechos.get(clave)?.valor as V | undefined;
  }

  /** Igual que get pero falla si el hecho no existe (error de programación del motor). */
  require<V>(clave: string): V {
    const h = this.hechos.get(clave);
    if (!h) throw new Error(`Memoria de trabajo: hecho inexistente "${clave}"`);
    return h.valor as V;
  }

  hecho(clave: string): Hecho | undefined {
    return this.hechos.get(clave);
  }

  porTipo<V>(tipo: TipoHecho): Hecho<V>[] {
    return [...this.hechos.values()].filter((h) => h.tipo === tipo) as Hecho<V>[];
  }

  get size(): number {
    return this.hechos.size;
  }

  /** Cadena de razonamiento que sostiene un hecho (DFS por dependeDe, sin repetir). */
  cadena(clave: string): Hecho[] {
    const visto = new Set<string>();
    const out: Hecho[] = [];
    const visitar = (k: string) => {
      if (visto.has(k)) return;
      visto.add(k);
      const h = this.hechos.get(k);
      if (!h) return;
      for (const d of h.dependeDe ?? []) visitar(d);
      out.push(h);
    };
    visitar(clave);
    return out;
  }

  /** Foto serializable, ordenada por secuencia de aserción. */
  snapshot(): { totalHechos: number; porTipo: Record<string, number>; hechos: Hecho[] } {
    const hechos = [...this.hechos.values()].sort((a, b) => a.orden - b.orden);
    const porTipo: Record<string, number> = {};
    for (const h of hechos) porTipo[h.tipo] = (porTipo[h.tipo] ?? 0) + 1;
    return { totalHechos: hechos.length, porTipo, hechos };
  }
}

// Claves canónicas de hechos (evita strings sueltos en el motor)
export const clave = {
  respuesta: (questionId: string) => `respuesta:${questionId}`,
  eficacia: (questionId: string) => `eficacia:${questionId}`,
  cpoFactor: (factorId: string) => `cpo:factor:${factorId}`,
  cpoComponente: (componentId: string) => `cpo:componente:${componentId}`,
  cpoPci: () => 'cpo:pci',
  pertFactor: (factorId: string) => `pert:factor:${factorId}`,
  pertComponente: (componentId: string) => `pert:componente:${componentId}`,
  pertPci: () => 'pert:pci',
  cpoAmbienteControlProyecto: () => 'cpo:ambiente_control:proyecto',
  pertAmbienteControlProyecto: () => 'pert:ambiente_control:proyecto',
  infComponente: (componentId: string) => `inf:componente:${componentId}`,
  infPci: () => 'inf:pci',
  recomendacion: (code: string, sujeto: string) => `rec:${code}:${sujeto}`,
  produccion: (code: string, questionId: string) => `prod:${code}:${questionId}`,
};
