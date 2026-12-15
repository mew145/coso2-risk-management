// Base de conocimiento del sistema experto — fuente: Contraloría General del Estado (Bolivia),
// "Guía para la Evaluación del Proceso de Control Interno" G/CE-018 v2 (Vigencia 12/2008),
// y sus cuestionarios F-6209 a F-6213.
//
// EL EXPERTO ES EL DOCUMENTO. Toda regla, umbral y texto de esta base cita la página de la
// guía de la que se extrae. Lo que la guía NO define (porque es un procedimiento nítido, no
// difuso) se declara explícitamente en SUPUESTOS_DE_DISENO con su justificación.
//
// Esta base es la definición versionada. El seed la persiste en BD (FuzzyRule /
// RecommendationRule / MFs) para que el administrador pueda auditarla y ajustarla.

import type { Linguistic, OutputMFSet, RuleNode } from '../types.js';

// KB-6: + reglas de producción compuestas (Tablas Nº 5, Nº 6 y p. 79) en gce018-produccion.ts
export const KB_VERSION = 'GCE018-KB-6';
export const KB_FUENTE = 'G/CE-018 v2 (CGE Bolivia, vigencia 12/2008) + cuestionarios F-6209..F-6213';

// ── Variables simbólicas del antecedente ─────────────────────────────────────
// El motor las resuelve en tiempo de inferencia contra la memoria de trabajo.
export const VAR = {
  /** CPO del componente que se está infiriendo (o del factor, en recomendaciones de factor) */
  SELF: 'SELF',
  /** CPO del Ambiente de Control (F-6209): de la misma instancia o, si no, del diagnóstico F-6209 del proyecto */
  AMBIENTE_CONTROL: 'AMBIENTE_CONTROL',
  /** CPO del Proceso de Control Interno (Tabla Nº 5) */
  PCI: 'PCI',
  /** "Algún componente": Ineficaz = máx. de pertenencia Ineficaz entre las salidas por componente */
  ALGUN_COMPONENTE: 'ALGUN_COMPONENTE',
  /** Salida inferida del componente al que pertenece el factor (recomendaciones de factor) */
  COMPONENTE: 'COMPONENTE',
} as const;

// ── Supuestos de diseño (NO están en la guía; se declaran) ───────────────────
export const SUPUESTOS_DE_DISENO = {
  anchoTransicion: {
    valor: 0.10,
    justificacion:
      'La Tabla Nº 4 define cortes nítidos (0.34 y 0.67). El sistema difuso modela la incertidumbre ' +
      'de clasificar valores próximos al corte con una banda de ±0.10 alrededor de cada corte. ' +
      'Las funciones cruzan μ = 0.5 EXACTAMENTE en 0.34 y 0.67, por lo que el nivel por máxima ' +
      'pertenencia coincide con la clasificación nítida de la guía.',
  },
  influenciaAmbienteControl: {
    valor: 'sin ajuste posterior',
    justificacion:
      'p. 53: la influencia del Ambiente de Control "estará reconocida en las calificaciones de los ' +
      'componentes" (es decir, en cómo el auditor califica sus controles). No se aplica una degradación ' +
      'mecánica adicional: el nivel de cada componente y del PCI es el de la Tabla Nº 4 sobre su CPO. ' +
      'Solo se emite una recomendación de priorizar el Ambiente de Control cuando es ineficaz.',
  },
  componentesIneficacesConPciEficaz: {
    valor: 'permitido',
    justificacion:
      'p. 81: "Aunque el PCI resulte con una calificación de eficaz podrían existir algunos componentes ' +
      'con una CPO relacionadas con rangos de 2° y 3° nivel". El PCI no se degrada por componentes ineficaces.',
  },
} as const;

const T = SUPUESTOS_DE_DISENO.anchoTransicion.valor;

// ── Funciones de pertenencia (Tabla Nº 4, p. 52) ─────────────────────────────
//   1° nivel 0.67 ≤ CPO ≤ 1      Eficaz                 → clave interna Satisfactorio
//   2° nivel 0.34 ≤ CPO < 0.67   Eficaz con salvedades  → clave interna Aceptable
//   3° nivel 0    ≤ CPO < 0.34   Ineficaz               → clave interna Deficiente
// Partición de Ruspini (Σμ = 1 en todo el universo), cruces μ=0.5 en 0.34 y 0.67.
export const CORTES_TABLA4 = { ineficaz: 0.34, eficaz: 0.67 } as const;

const r2 = (n: number) => Math.round(n * 100) / 100;
const c1 = CORTES_TABLA4.ineficaz;
const c2 = CORTES_TABLA4.eficaz;

export const MF_TABLA4: OutputMFSet = {
  Deficiente: { type: 'trapezoidal', params: [0, 0, r2(c1 - T), r2(c1 + T)] },
  Aceptable: { type: 'trapezoidal', params: [r2(c1 - T), r2(c1 + T), r2(c2 - T), r2(c2 + T)] },
  Satisfactorio: { type: 'trapezoidal', params: [r2(c2 - T), r2(c2 + T), 1, 1] },
};

export const FUENTE_MF = 'G/CE-018 v2, Tabla Nº 4 "Cuadro de los Niveles de Eficacia", p. 52 (cortes 0.34 / 0.67)';

// ── Hechos de entrada: cómo se califican las preguntas ───────────────────────
export const FUENTE_EFICACIA_BINARIA =
  'G/CE-018 v2 §5.16.2 f), p. 51: "La calificación tiene exclusivamente dos posibilidades: \'0\' ó \'1\'"';
export const FUENTE_NA =
  'G/CE-018 v2 §5.16.2 a) y d), p. 49-50: los N/A se deducen del óptimo';
export const FUENTE_SIN_CALIFICAR =
  'G/CE-018 v2 p. 49: todos los controles del cuestionario deben ser calificados; un control sin calificar vuelve preliminar el diagnóstico';
export const FUENTE_CPO =
  'G/CE-018 v2 §5.16.2 j) y k), p. 52: CPO = Σ valores reales / óptimo del componente o factor';
export const FUENTE_CPO_FC =
  'G/CE-018 v2 p. 53 a)-g) y cuadros resumen F-6209..F-6213 (Valor Óptimo, FC, VOP): igual importancia por nivel; CPO = ΣVRP / ΣVOP';
export const FUENTE_CPO_PCI =
  'G/CE-018 v2 Tabla Nº 5 y p. 53 a)-g): componentes igualmente importantes (FC); CPO PCI = ΣVRP / ΣVOP';

// ── Reglas de inferencia ─────────────────────────────────────────────────────
export interface ReglaKB {
  code: string;
  scope: 'COMPONENTE' | 'PCI';
  antecedent: RuleNode;
  consequent: Linguistic;
  weight: number;
  source: string;
  descripcion: string;
}

const term = (variable: string, v: Linguistic): RuleNode => ({ type: 'TERM', factorId: variable, linguisticValue: v });
const and = (...children: RuleNode[]): RuleNode => ({ type: 'AND', children });
const not = (child: RuleNode): RuleNode => ({ type: 'NOT', child });

const SRC_T4 = 'G/CE-018 v2, Tabla Nº 4, p. 52';
const SRC_AC =
  'G/CE-018 v2, p. 53: "el ambiente de control constituye la base de todos los demás componentes … ' +
  'cuando el ambiente de control sea ineficaz, afectará las calificaciones del resto de los componentes"';
const SRC_FC =
  'G/CE-018 v2, p. 53 a)-g): igualdad de importancia mediante Factor de Corrección (FC)';
const SRC_P81 =
  'G/CE-018 v2, p. 81: "Aunque el PCI resulte con una calificación de eficaz podrían existir algunos componentes con una CPO relacionadas con rangos de 2° y 3° nivel"';

export const REGLAS_GCE018: ReglaKB[] = [
  // ── Nivel componente: Tabla Nº 4 sobre el CPO del componente ──
  {
    code: 'GCE-T4-01',
    scope: 'COMPONENTE',
    antecedent: term(VAR.SELF, 'Deficiente'),
    consequent: 'Deficiente',
    weight: 1,
    source: SRC_T4,
    descripcion: 'SI CPO del componente ES Ineficaz (0 ≤ CPO < 0.34) ENTONCES el componente ES Ineficaz',
  },
  {
    code: 'GCE-T4-02',
    scope: 'COMPONENTE',
    antecedent: term(VAR.SELF, 'Aceptable'),
    consequent: 'Aceptable',
    weight: 1,
    source: SRC_T4,
    descripcion: 'SI CPO del componente ES Eficaz con salvedades (0.34 ≤ CPO < 0.67) ENTONCES Eficaz con salvedades',
  },
  {
    code: 'GCE-T4-03',
    scope: 'COMPONENTE',
    antecedent: term(VAR.SELF, 'Satisfactorio'),
    consequent: 'Satisfactorio',
    weight: 1,
    source: SRC_T4,
    descripcion: 'SI CPO del componente ES Eficaz (0.67 ≤ CPO ≤ 1) ENTONCES el componente ES Eficaz',
  },
  // ── Nivel agregado (formulario de la instancia o PCI): Tabla Nº 4 sobre el CPO con FC ──
  {
    code: 'GCE-PCI-01',
    scope: 'PCI',
    antecedent: term(VAR.PCI, 'Deficiente'),
    consequent: 'Deficiente',
    weight: 1,
    source: `${SRC_T4}; ${SRC_FC}`,
    descripcion: 'SI CPO agregado ES Ineficaz ENTONCES ES Ineficaz',
  },
  {
    code: 'GCE-PCI-02',
    scope: 'PCI',
    antecedent: term(VAR.PCI, 'Aceptable'),
    consequent: 'Aceptable',
    weight: 1,
    source: `${SRC_T4}; ${SRC_FC}`,
    descripcion: 'SI CPO agregado ES Eficaz con salvedades ENTONCES ES Eficaz con salvedades',
  },
  {
    code: 'GCE-PCI-03',
    scope: 'PCI',
    antecedent: term(VAR.PCI, 'Satisfactorio'),
    consequent: 'Satisfactorio',
    weight: 1,
    source: `${SRC_T4}; ${SRC_FC}; ${SRC_P81}`,
    descripcion: 'SI CPO agregado ES Eficaz ENTONCES ES Eficaz (aunque algún componente esté en 2° o 3° nivel, p. 81)',
  },
];

/**
 * Reglas retiradas por contradecir la guía. La sincronización las desactiva (no las borra:
 * diagnósticos anteriores las citan en su traza).
 */
export const REGLAS_RETIRADAS: { code: string; motivo: string }[] = [
  { code: 'GCE-AC-01', motivo: 'p. 53: la influencia del Ambiente de Control ya está reconocida en las calificaciones; no hay ajuste posterior' },
  { code: 'GCE-AC-02', motivo: 'p. 53: idem GCE-AC-01' },
  { code: 'GCE-PCI-04', motivo: 'p. 81: el PCI puede ser eficaz con componentes en 2° y 3° nivel' },
  { code: 'GCE-PCI-05', motivo: 'p. 53: idem GCE-AC-01' },
  { code: 'GCE-PCI-06', motivo: 'p. 53: idem GCE-AC-01' },
];

// ── Reglas de recomendación ──────────────────────────────────────────────────
// scope: 'component' → SELF = salida inferida del componente
//        'factor'    → SELF = CPO del factor hoja
//        'global'    → PCI = salida inferida del PCI; AMBIENTE_CONTROL = CPO del Ambiente de Control
// Placeholders del texto: ${nombre} ${codigo} ${cpo} ${nivel} ${ajuste}
// ${ajuste} = causa cuando el nivel inferido difiere del de la Tabla Nº 4 (vacío si coinciden)
export interface RecomendacionKB {
  name: string;
  scope: 'component' | 'factor' | 'global';
  antecedent: RuleNode;
  templateEs: string;
  severity: 'critical' | 'warning' | 'info';
  minMu: number;
  source: string;
}

export const RECOMENDACIONES_GCE018: RecomendacionKB[] = [
  {
    name: 'GCE-REC-PCI-INEFICAZ',
    scope: 'global',
    antecedent: term(VAR.PCI, 'Deficiente'),
    templateEs:
      '${nombre} es INEFICAZ (CPO ${cpo}${ajuste}). En los Resultados de la EPCI deben incluirse los títulos de las deficiencias que originaron el 3° nivel, agrupadas como "Deficiencias Muy Significativas".',
    severity: 'critical',
    minMu: 0.5,
    source: 'G/CE-018 v2, p. 78-79, "Deficiencias relacionadas con un Proceso de Control Interno ineficaz"',
  },
  {
    name: 'GCE-REC-PCI-SALVEDADES',
    scope: 'global',
    antecedent: term(VAR.PCI, 'Aceptable'),
    templateEs:
      '${nombre} es EFICAZ CON SALVEDADES (CPO ${cpo}${ajuste}) debido a los efectos significativos de sus deficiencias; informarlas bajo "Deficiencias Significativas".',
    severity: 'warning',
    minMu: 0.5,
    source: 'G/CE-018 v2, Tabla Nº 4 (p. 52) y Tabla Nº 6 (p. 78)',
  },
  {
    name: 'GCE-REC-AMBIENTE-CONTROL',
    scope: 'global',
    antecedent: term(VAR.AMBIENTE_CONTROL, 'Deficiente'),
    templateEs:
      'El Ambiente de Control es INEFICAZ: al constituir la base de los demás componentes, afecta sus calificaciones. Priorizar la corrección de sus deficiencias antes que las del resto.',
    severity: 'critical',
    minMu: 0.5,
    source: SRC_AC,
  },
  {
    name: 'GCE-REC-COMP-MUY-SIGNIFICATIVAS',
    scope: 'component',
    antecedent: term(VAR.SELF, 'Deficiente'),
    templateEs:
      'Componente ${nombre} ${nivel} (CPO ${cpo}${ajuste}): sus deficiencias son MUY SIGNIFICATIVAS. Informarlas bajo "Deficiencias Muy Significativas" indicando componente y factor; incluir las deficiencias de diseño relacionadas.',
    severity: 'critical',
    minMu: 0.5,
    source: 'G/CE-018 v2, Tabla Nº 6 (p. 78) y p. 79',
  },
  {
    name: 'GCE-REC-COMP-SIGNIFICATIVAS',
    scope: 'component',
    antecedent: term(VAR.SELF, 'Aceptable'),
    templateEs:
      'Componente ${nombre} ${nivel} (CPO ${cpo}${ajuste}): existen deficiencias SIGNIFICATIVAS. Informarlas bajo "Deficiencias Significativas" indicando componente y factor; incluir las deficiencias de diseño relacionadas.',
    severity: 'warning',
    minMu: 0.5,
    source: 'G/CE-018 v2, Tabla Nº 6 (p. 78) y p. 79',
  },
  {
    name: 'GCE-REC-FACTOR-INEFICAZ',
    scope: 'factor',
    antecedent: term(VAR.SELF, 'Deficiente'),
    templateEs:
      'Factor ${nombre} (${codigo}) con CPO ${cpo} < 0.34: revisar los controles calificados con "0" y registrarlos en la Planilla de Deficiencias en el Funcionamiento de los controles.',
    severity: 'warning',
    minMu: 0.5,
    source: 'G/CE-018 v2 §5.16.2 f)-g), p. 51 y Tabla Nº 4, p. 52',
  },

  // ── Recomendaciones COMPUESTAS (antecedente con Y): cruzan dos hechos del caso ──
  {
    name: 'GCE-REC-COMP-Y-AMBIENTE',
    scope: 'component',
    antecedent: and(term(VAR.SELF, 'Deficiente'), term(VAR.AMBIENTE_CONTROL, 'Deficiente')),
    templateEs:
      'Componente ${nombre} INEFICAZ (CPO ${cpo}) con el Ambiente de Control también INEFICAZ: la debilidad del Ambiente de Control influye negativa y significativamente en este componente. Corregir primero las deficiencias del Ambiente de Control y luego las de ${nombre}.',
    severity: 'critical',
    minMu: 0.5,
    source: `${SRC_AC} (aplicado al componente: antecedente compuesto componente Y Ambiente de Control)`,
  },
  {
    name: 'GCE-REC-FACTOR-EN-COMP-INEFICAZ',
    scope: 'factor',
    antecedent: and(term(VAR.SELF, 'Deficiente'), term(VAR.COMPONENTE, 'Deficiente')),
    templateEs:
      'Factor ${nombre} (${codigo}) con CPO ${cpo} < 0.34 en un componente INEFICAZ (${componente}): sus deficiencias son MUY SIGNIFICATIVAS (Tabla Nº 6). Priorizar sus controles calificados con "0" en "Deficiencias Muy Significativas".',
    severity: 'critical',
    minMu: 0.5,
    source: 'G/CE-018 v2, Tabla Nº 6 (p. 78) y p. 79: la significatividad de las deficiencias está condicionada al CPO del componente',
  },
  {
    name: 'GCE-REC-FACTOR-EN-COMP-EFICAZ',
    scope: 'factor',
    antecedent: and(term(VAR.SELF, 'Deficiente'), term(VAR.COMPONENTE, 'Satisfactorio')),
    templateEs:
      'Factor ${nombre} (${codigo}) con CPO ${cpo} < 0.34 dentro de un componente EFICAZ (${componente}): según la Tabla Nº 6 sus deficiencias son NO SIGNIFICATIVAS para la conclusión, pero los controles calificados con "0" deben registrarse en la Planilla de Deficiencias y corregirse.',
    severity: 'info',
    minMu: 0.5,
    source: 'G/CE-018 v2, Tabla Nº 6 (p. 78): 0.67 ≤ CPO ≤ 1 → deficiencias no significativas; §5.16.2 f)-g), p. 51',
  },
];
