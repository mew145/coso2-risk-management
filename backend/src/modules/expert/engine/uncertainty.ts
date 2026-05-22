import type { ComponentUncertainty, Memberships } from './types.js';

function safeLog(x: number): number {
  if (x <= 0 || x >= 1) return 0; // boundary: -0·log(0) = 0 by convention
  return Math.log(x);
}

// De Luca-Termini entropy for a vector of membership degrees
// H = -Σ(μ·ln(μ) + (1-μ)·ln(1-μ)) / n   in [0, ln(2)]
export function deLucaTerminiEntropy(memberships: number[]): number {
  if (memberships.length === 0) return 0;
  const sum = memberships.reduce((acc, mu) => {
    const m = Math.max(0, Math.min(1, mu));
    return acc + (m * safeLog(m) + (1 - m) * safeLog(1 - m));
  }, 0);
  return -sum / memberships.length;
}

// Ambiguity: gap between highest and second-highest membership
// High ambiguity → clear winner; low ambiguity → uncertain classification
export function ambiguity(memberships: Memberships): number {
  const vals = Object.values(memberships).sort((a, b) => b - a);
  return (vals[0] ?? 0) - (vals[1] ?? 0);
}

// Confidence: 1 - H_normalized, where H is in [0, ln(2)]
const LN2 = Math.LN2;
export function confidence(entropy: number): number {
  return Math.max(0, 1 - entropy / LN2);
}

export function computeUncertainty(memberships: Memberships): ComponentUncertainty {
  const vals = Object.values(memberships);
  const H = deLucaTerminiEntropy(vals);
  return {
    entropy: H,
    ambiguity: ambiguity(memberships),
    confidence: confidence(H),
  };
}
