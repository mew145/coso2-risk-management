/** Paleta de marca Delta Consult + colores de dominio para gráficos. */
export const BRAND = {
  navy: '#1B3A5C',
  navySoft: '#2a4d73',
  gold: '#E8A838',
  green: '#10B981',
  yellow: '#F59E0B',
  red: '#EF4444',
  slate: '#64748B',
  blue: '#3B82F6',
  violet: '#7C3AED',
  grid: '#E2E8F0',
  text: '#1F2937',
  textMuted: '#6B7280',
} as const;

/** Secuencia de categórico para series sin color explícito. */
export const CATEGORICAL = [
  BRAND.navy,
  BRAND.gold,
  BRAND.blue,
  BRAND.green,
  BRAND.violet,
  BRAND.slate,
  BRAND.yellow,
  BRAND.red,
];

/** Nivel de eficacia CGR → color. */
export const NIVEL_COLORS: Record<string, string> = {
  EFICAZ: BRAND.green,
  EFICAZ_CON_SALVEDADES: BRAND.yellow,
  INEFICAZ: BRAND.red,
  NO_EVALUADO: BRAND.slate,
};

/** Significatividad de deficiencia → color. */
export const SIG_COLORS: Record<string, string> = {
  MUY_SIGNIFICATIVAS: BRAND.red,
  SIGNIFICATIVAS: BRAND.yellow,
  NO_SIGNIFICATIVAS: BRAND.green,
};

/** Semáforo KRI → color. */
export const KRI_COLORS: Record<string, string> = {
  GREEN: BRAND.green,
  YELLOW: BRAND.yellow,
  RED: BRAND.red,
};

/** Escala de calor para CPO/score 0..1 (rojo→amarillo→verde). */
export function heatColor(value01: number): string {
  const v = Math.max(0, Math.min(1, value01));
  if (v < 0.34) return BRAND.red;
  if (v < 0.67) return BRAND.yellow;
  return BRAND.green;
}
