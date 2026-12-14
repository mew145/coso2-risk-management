// Base de conocimiento — REGLAS DE PRODUCCIÓN (simbólicas, nítidas) de la G/CE-018 v2.
//
// Conocimiento compuesto de la guía que relaciona varios hechos de un control:
//   - Tabla Nº 5 "Alternativas de Niveles de Eficacia" (p. 78): DISEÑO × EFICACIA → deficiencia.
//   - Tabla Nº 6 "Cuadro de significatividad de las deficiencias en los controles" (p. 78):
//     la significatividad de una deficiencia depende del nivel (CPO) de su componente.
//   - p. 79: cómo se agrupan e informan las deficiencias (subtítulo, condición y causa).
//
// Las reglas encadenan: T5 concluye el tipo de deficiencia → T6 la clasifica según el nivel
// del componente → INF fija el subtítulo y los atributos del hallazgo.
//
// Hechos de un control (marco del encadenamiento):
//   entrada:   diseno ('SI'|'NO'), eficacia (0|1), nivelComponente ('EFICAZ'|'EFICAZ_CON_SALVEDADES'|'INEFICAZ')
//   derivados: tipoDeficiencia, afectaEficacia, significatividad, subtitulo, condicion, causa

import type { ReglaProduccion } from '../production.js';

export const H = {
  DISENO: 'diseno',
  EFICACIA: 'eficacia',
  NIVEL_COMPONENTE: 'nivelComponente',
  TIPO: 'tipoDeficiencia',
  AFECTA: 'afectaEficacia',
  SIGNIFICATIVIDAD: 'significatividad',
  SUBTITULO: 'subtitulo',
  CONDICION: 'condicion',
  CAUSA: 'causa',
} as const;

const SRC_T5 = 'G/CE-018 v2, Tabla Nº 5 "Alternativas de Niveles de Eficacia", p. 78';
const SRC_T6 =
  'G/CE-018 v2, Tabla Nº 6 "Cuadro de significatividad de las deficiencias en los controles", p. 78';
const SRC_P79_GRUPO =
  'G/CE-018 v2, p. 79: "También se informarán bajo este subtítulo, las deficiencias de diseño de los controles que se relacionen con dichos componentes"';
const SRC_P79_INEXISTENTE =
  'G/CE-018 v2, p. 79: "Si las deficiencias de diseño representan un control inexistente (no aplicado), la causa de la ineficacia del control será la falta del diseño correspondiente. En este caso la condición de la deficiencia debe manifestar el control no aplicado"';
const SRC_P79_NO_DISENADO =
  'G/CE-018 v2, p. 79: "podrán existir deficiencias en el diseño de controles que se aplican eficazmente. En estos casos, sólo se informará como deficiencia el control no diseñado cuyo funcionamiento se ha evidenciado adecuadamente"';
const SRC_P79_MAL_APLICADO =
  'G/CE-018 v2, p. 78-79: "No funciona el control diseñado o existen deficiencias en su aplicación" — "Estas deficiencias se relacionan con controles no aplicados o mal aplicados"';

export const REGLAS_PRODUCCION_GCE018: readonly ReglaProduccion[] = [
  // ── Tabla Nº 5: DISEÑO × EFICACIA → tipo de deficiencia ──
  {
    code: 'GCE-T5-01',
    descripcion:
      'SI diseño = NO Y eficacia = 0 ENTONCES control inexistente que afecta la eficacia',
    fuente: SRC_T5,
    si: [
      { hecho: H.DISENO, igual: 'NO' },
      { hecho: H.EFICACIA, igual: 0 },
    ],
    entonces: { [H.TIPO]: 'CONTROL_INEXISTENTE', [H.AFECTA]: true },
  },
  {
    code: 'GCE-T5-02',
    descripcion:
      'SI diseño = NO Y eficacia = 1 ENTONCES control no diseñado que no afecta la eficacia',
    fuente: SRC_T5,
    si: [
      { hecho: H.DISENO, igual: 'NO' },
      { hecho: H.EFICACIA, igual: 1 },
    ],
    entonces: { [H.TIPO]: 'CONTROL_NO_DISENADO', [H.AFECTA]: false },
  },
  {
    code: 'GCE-T5-03',
    descripcion: 'SI diseño = SI Y eficacia = 0 ENTONCES control no aplicado o mal aplicado',
    fuente: SRC_T5,
    si: [
      { hecho: H.DISENO, igual: 'SI' },
      { hecho: H.EFICACIA, igual: 0 },
    ],
    entonces: { [H.TIPO]: 'CONTROL_MAL_APLICADO', [H.AFECTA]: true },
  },
  {
    code: 'GCE-T5-04',
    descripcion: 'SI diseño = SI Y eficacia = 1 ENTONCES ninguna deficiencia',
    fuente: SRC_T5,
    si: [
      { hecho: H.DISENO, igual: 'SI' },
      { hecho: H.EFICACIA, igual: 1 },
    ],
    entonces: { [H.TIPO]: 'NINGUNA', [H.AFECTA]: false },
  },

  // ── Tabla Nº 6 + p. 79: deficiencia × nivel del componente → significatividad ──
  {
    code: 'GCE-T6-01',
    descripcion:
      'SI existe deficiencia Y el componente está en 3° nivel (CPO < 0.34) ENTONCES la deficiencia es muy significativa',
    fuente: `${SRC_T6}; ${SRC_P79_GRUPO}`,
    si: [
      { hecho: H.TIPO, distinto: 'NINGUNA' },
      { hecho: H.NIVEL_COMPONENTE, igual: 'INEFICAZ' },
    ],
    entonces: { [H.SIGNIFICATIVIDAD]: 'MUY_SIGNIFICATIVAS' },
  },
  {
    code: 'GCE-T6-02',
    descripcion:
      'SI existe deficiencia Y el componente está en 2° nivel (0.34 ≤ CPO < 0.67) ENTONCES la deficiencia es significativa',
    fuente: `${SRC_T6}; ${SRC_P79_GRUPO}`,
    si: [
      { hecho: H.TIPO, distinto: 'NINGUNA' },
      { hecho: H.NIVEL_COMPONENTE, igual: 'EFICAZ_CON_SALVEDADES' },
    ],
    entonces: { [H.SIGNIFICATIVIDAD]: 'SIGNIFICATIVAS' },
  },
  {
    code: 'GCE-T6-03',
    descripcion:
      'SI existe deficiencia Y el componente está en 1° nivel (CPO ≥ 0.67) ENTONCES la deficiencia no es significativa',
    fuente: SRC_T6,
    si: [
      { hecho: H.TIPO, distinto: 'NINGUNA' },
      { hecho: H.NIVEL_COMPONENTE, igual: 'EFICAZ' },
    ],
    entonces: { [H.SIGNIFICATIVIDAD]: 'NO_SIGNIFICATIVAS' },
  },

  // ── p. 79: agrupación en el informe ──
  {
    code: 'GCE-INF-01',
    descripcion:
      'SI la deficiencia es muy significativa ENTONCES se informa bajo "Deficiencias Muy Significativas"',
    fuente:
      'G/CE-018 v2, p. 79: "Estas deficiencias se agrupan bajo el subtítulo de \'Deficiencias Muy Significativas\'"',
    si: [{ hecho: H.SIGNIFICATIVIDAD, igual: 'MUY_SIGNIFICATIVAS' }],
    entonces: { [H.SUBTITULO]: 'Deficiencias Muy Significativas' },
  },
  {
    code: 'GCE-INF-02',
    descripcion:
      'SI la deficiencia es significativa ENTONCES se informa bajo "Deficiencias Significativas"',
    fuente:
      'G/CE-018 v2, p. 79: "Estas se agrupan bajo el subtítulo de \'Deficiencias Significativas\'"',
    si: [{ hecho: H.SIGNIFICATIVIDAD, igual: 'SIGNIFICATIVAS' }],
    entonces: { [H.SUBTITULO]: 'Deficiencias Significativas' },
  },

  // ── p. 79: atributos del hallazgo según el tipo ──
  {
    code: 'GCE-INF-03',
    descripcion:
      'SI el control es inexistente ENTONCES la condición manifiesta el control no aplicado Y la causa es la falta de diseño',
    fuente: SRC_P79_INEXISTENTE,
    si: [{ hecho: H.TIPO, igual: 'CONTROL_INEXISTENTE' }],
    entonces: { [H.CONDICION]: 'Control no aplicado', [H.CAUSA]: 'Falta del diseño del control' },
  },
  {
    code: 'GCE-INF-04',
    descripcion:
      'SI el control no está diseñado pero funciona ENTONCES se informa solo como control no diseñado',
    fuente: SRC_P79_NO_DISENADO,
    si: [{ hecho: H.TIPO, igual: 'CONTROL_NO_DISENADO' }],
    entonces: {
      [H.CONDICION]: 'Control no diseñado cuyo funcionamiento se evidenció adecuadamente',
    },
  },
  {
    code: 'GCE-INF-05',
    descripcion:
      'SI el control diseñado no se aplica o se aplica mal ENTONCES la condición es control no aplicado o mal aplicado',
    fuente: SRC_P79_MAL_APLICADO,
    si: [{ hecho: H.TIPO, igual: 'CONTROL_MAL_APLICADO' }],
    entonces: { [H.CONDICION]: 'Control no aplicado o mal aplicado' },
  },
];
