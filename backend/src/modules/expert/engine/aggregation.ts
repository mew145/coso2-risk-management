import type { AggregationOp } from './types.js';

// OWA (Ordered Weighted Averaging) with linear position-based weights by default
// Higher rank (larger value) gets higher weight → andlike behavior
export function owa(values: number[], weights?: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => b - a); // descending

  if (weights) {
    const wSum = weights.reduce((a, b) => a + b, 0);
    if (wSum === 0) return 0;
    let result = 0;
    for (let i = 0; i < sorted.length; i++) {
      result += (weights[i] ?? 0) * (sorted[i] ?? 0);
    }
    return result / wSum;
  }

  // Default linear weights: rank 1 (highest value) gets weight n, rank n gets weight 1
  const n = sorted.length;
  const wSum = (n * (n + 1)) / 2;
  let result = 0;
  for (let i = 0; i < n; i++) {
    const w = n - i; // position weight
    result += (w / wSum) * (sorted[i] ?? 0);
  }
  return result;
}

// Fuzzy weighted mean: Σ(w_i × v_i) / Σ(w_i)
export function fuzzyWeightedMean(values: number[], weights: number[]): number {
  if (values.length === 0) return 0;
  let num = 0;
  let den = 0;
  for (let i = 0; i < values.length; i++) {
    const w = weights[i] ?? 1;
    const v = values[i] ?? 0;
    num += w * v;
    den += w;
  }
  return den === 0 ? 0 : num / den;
}

export function aggregate(op: AggregationOp, values: number[], weights?: number[]): number {
  if (values.length === 0) return 0;
  switch (op) {
    case 'owa': return owa(values, weights);
    case 'weighted_mean': return fuzzyWeightedMean(values, weights ?? values.map(() => 1));
    case 'min': return Math.min(...values);
    case 'max': return Math.max(...values);
    default: return owa(values, weights);
  }
}
