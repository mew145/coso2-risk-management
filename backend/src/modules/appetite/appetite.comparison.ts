/**
 * COSO ERM comp 8 · Supervisión — comparación exposición vs apetito.
 *
 * REGLA ÚNICA (reusada por exposure / portfolio / comparison):
 * todo en escala 1-25 vs 1-25, agregación por **MÁXIMO** (NUNCA suma cruda —
 * sumar N riesgos de hasta 25 rebasaría 25 y daría "sobre apetito" casi siempre).
 *  - maxResidualScore     = máximo score residual de la categoría
 *  - withinAppetite       = maxResidualScore <= appetiteMaxExposureScore (null si no hay apetito)
 *  - countOverTolerance   = nº de riesgos cuyo residual supera su tolerancia (complementario)
 */
import { ObjectiveCategory } from '../../generated/prisma/client.js';

/** Una fila de riesgo aplanada para la comparación (residual ya resuelto a score). */
export interface RiskExposureRow {
  category: ObjectiveCategory | null; // categoría del objetivo vinculado (null → sin objetivo)
  residualScore: number;              // residualP×residualI, o inherente si aún no hay residual
  toleranceThreshold: number | null;  // del objetivo vinculado
}

export interface CategoryComparison {
  category: ObjectiveCategory;
  maxResidualScore: number;
  appetiteMaxExposureScore: number | null;
  withinAppetite: boolean | null;
  countOverTolerance: number;
  pctOverTolerance: number;
  totalRisks: number;
}

/** Desglose (categoría, proyecto) para la lectura informativa por cliente. */
export interface ClientComparisonBreakdown {
  category: ObjectiveCategory;
  projectId: string;
  projectName: string;
  evaluationPeriod: { start: string; end: string };
  maxResidualScore: number;
}

/**
 * Función PURA. Agrupa filas por categoría de objetivo (descarta category=null) y
 * compara el MÁXIMO residual contra el apetito de esa categoría.
 */
export function computeAppetiteComparison(
  rows: RiskExposureRow[],
  appetiteByCategory: Map<ObjectiveCategory, number>,
): CategoryComparison[] {
  const byCat = new Map<ObjectiveCategory, RiskExposureRow[]>();
  for (const r of rows) {
    if (r.category == null) continue; // sin objetivo → no entra a la comparación por categoría
    const list = byCat.get(r.category) ?? [];
    list.push(r);
    byCat.set(r.category, list);
  }

  const result: CategoryComparison[] = [];
  for (const [category, list] of byCat) {
    const maxResidualScore = list.reduce((m, r) => Math.max(m, r.residualScore), 0);
    const appetiteMaxExposureScore = appetiteByCategory.get(category) ?? null;
    const withinAppetite = appetiteMaxExposureScore != null ? maxResidualScore <= appetiteMaxExposureScore : null;
    const countOverTolerance = list.filter((r) => r.toleranceThreshold != null && r.residualScore > r.toleranceThreshold).length;
    const totalRisks = list.length;
    const pctOverTolerance = totalRisks > 0 ? Math.round((countOverTolerance / totalRisks) * 100) : 0;
    result.push({ category, maxResidualScore, appetiteMaxExposureScore, withinAppetite, countOverTolerance, pctOverTolerance, totalRisks });
  }
  return result.sort((a, b) => a.category.localeCompare(b.category));
}

/** Score residual de un riesgo (usa inherente si aún no hay residual). */
export function residualScoreOf(r: {
  probability: number; impact: number;
  residualProbability: number | null; residualImpact: number | null;
}): number {
  return r.residualProbability != null && r.residualImpact != null
    ? r.residualProbability * r.residualImpact
    : r.probability * r.impact;
}
