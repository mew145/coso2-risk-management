import { applyMF } from './mfs.js';
import type { ClippedRule, DefuzzMethod, Linguistic, OutputMFSet } from './types.js';

const RESOLUTION = 200;

// Build aggregated output curve via Mamdani clipping + max aggregation
function buildCurve(firedRules: ClippedRule[], outputMFs: OutputMFSet, resolution: number): Float64Array {
  const curve = new Float64Array(resolution);
  const step = 1 / (resolution - 1);
  for (let i = 0; i < resolution; i++) {
    const x = i * step;
    let maxMu = 0;
    for (const rule of firedRules) {
      const mf = outputMFs[rule.consequent as Linguistic];
      if (!mf) continue;
      const clipped = Math.min(rule.clip, applyMF(mf.type, x, mf.params));
      if (clipped > maxMu) maxMu = clipped;
    }
    curve[i] = maxMu;
  }
  return curve;
}

// True centroid via 200-point numerical integration
export function centroidDefuzz(
  firedRules: ClippedRule[],
  outputMFs: OutputMFSet,
  resolution = RESOLUTION,
): number {
  if (firedRules.length === 0) return 0;
  const curve = buildCurve(firedRules, outputMFs, resolution);
  const step = 1 / (resolution - 1);
  let num = 0;
  let den = 0;
  for (let i = 0; i < resolution; i++) {
    const mu = curve[i]!;
    num += i * step * mu;
    den += mu;
  }
  return den === 0 ? 0 : num / den;
}

// Mean of Maxima
export function momDefuzz(firedRules: ClippedRule[], outputMFs: OutputMFSet, resolution = RESOLUTION): number {
  if (firedRules.length === 0) return 0;
  const curve = buildCurve(firedRules, outputMFs, resolution);
  const step = 1 / (resolution - 1);
  const maxMu = Math.max(...curve);
  if (maxMu === 0) return 0;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < resolution; i++) {
    if (Math.abs(curve[i]! - maxMu) < 1e-9) { sum += i * step; count++; }
  }
  return count === 0 ? 0 : sum / count;
}

// Smallest of Maxima
export function somDefuzz(firedRules: ClippedRule[], outputMFs: OutputMFSet, resolution = RESOLUTION): number {
  if (firedRules.length === 0) return 0;
  const curve = buildCurve(firedRules, outputMFs, resolution);
  const step = 1 / (resolution - 1);
  const maxMu = Math.max(...curve);
  if (maxMu === 0) return 0;
  for (let i = 0; i < resolution; i++) {
    if (Math.abs(curve[i]! - maxMu) < 1e-9) return i * step;
  }
  return 0;
}

// Largest of Maxima
export function lomDefuzz(firedRules: ClippedRule[], outputMFs: OutputMFSet, resolution = RESOLUTION): number {
  if (firedRules.length === 0) return 0;
  const curve = buildCurve(firedRules, outputMFs, resolution);
  const step = 1 / (resolution - 1);
  const maxMu = Math.max(...curve);
  if (maxMu === 0) return 0;
  for (let i = resolution - 1; i >= 0; i--) {
    if (Math.abs(curve[i]! - maxMu) < 1e-9) return i * step;
  }
  return 1;
}

// Bisector: x where ∫₀ˣ μ(t)dt = ½ ∫₀¹ μ(t)dt
export function bisectorDefuzz(firedRules: ClippedRule[], outputMFs: OutputMFSet, resolution = RESOLUTION): number {
  if (firedRules.length === 0) return 0;
  const curve = buildCurve(firedRules, outputMFs, resolution);
  const step = 1 / (resolution - 1);
  const total = curve.reduce((a, b) => a + b, 0);
  if (total === 0) return 0;
  const half = total / 2;
  let cumsum = 0;
  for (let i = 0; i < resolution; i++) {
    cumsum += curve[i]!;
    if (cumsum >= half) return i * step;
  }
  return 1;
}

function getMFCenter(mf: { type: string; params: number[] }): number {
  const { type, params } = mf;
  switch (type) {
    case 'triangular': return params[1]!;
    case 'trapezoidal': return (params[1]! + params[2]!) / 2;
    case 'gaussian': return params[0]!;
    case 'bell': return params[2]!;
    case 'singleton': return params[0]!;
    default: return params[1] ?? params[0] ?? 0.5;
  }
}

// Weighted average (Takagi-Sugeno style, using MF centers)
export function weightedAvgDefuzz(firedRules: ClippedRule[], outputMFs: OutputMFSet): number {
  if (firedRules.length === 0) return 0;
  // Aggregate by consequent: take max clip per linguistic value
  const maxClip = new Map<Linguistic, number>();
  for (const rule of firedRules) {
    const prev = maxClip.get(rule.consequent) ?? 0;
    if (rule.clip > prev) maxClip.set(rule.consequent, rule.clip);
  }
  let num = 0;
  let den = 0;
  for (const [lv, clip] of maxClip) {
    const mf = outputMFs[lv];
    if (!mf) continue;
    const center = getMFCenter(mf);
    num += clip * center;
    den += clip;
  }
  return den === 0 ? 0 : num / den;
}

export function defuzzify(
  method: DefuzzMethod,
  firedRules: ClippedRule[],
  outputMFs: OutputMFSet,
): number {
  switch (method) {
    case 'centroid': return centroidDefuzz(firedRules, outputMFs);
    case 'mom': return momDefuzz(firedRules, outputMFs);
    case 'som': return somDefuzz(firedRules, outputMFs);
    case 'lom': return lomDefuzz(firedRules, outputMFs);
    case 'bisector': return bisectorDefuzz(firedRules, outputMFs);
    case 'weighted_avg': return weightedAvgDefuzz(firedRules, outputMFs);
    default: return centroidDefuzz(firedRules, outputMFs);
  }
}
