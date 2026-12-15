import type { TNorm, TConorm } from './types.js';

// T-norms (AND operators)
export function tNormMin(a: number, b: number): number {
  return Math.min(a, b);
}

export function tNormProduct(a: number, b: number): number {
  return a * b;
}

export function tNormLukasiewicz(a: number, b: number): number {
  return Math.max(0, a + b - 1);
}

export function applyTNorm(norm: TNorm, a: number, b: number): number {
  switch (norm) {
    case 'min': return tNormMin(a, b);
    case 'product': return tNormProduct(a, b);
    case 'lukasiewicz': return tNormLukasiewicz(a, b);
    default: return tNormMin(a, b);
  }
}

export function reduceTNorm(norm: TNorm, values: number[]): number {
  if (values.length === 0) return 1;
  return values.reduce((acc, v) => applyTNorm(norm, acc, v), 1);
}

// T-conorms (OR operators)
export function tConormMax(a: number, b: number): number {
  return Math.max(a, b);
}

export function tConormBoundedSum(a: number, b: number): number {
  return Math.min(1, a + b);
}

export function tConormAlgebraicSum(a: number, b: number): number {
  return a + b - a * b;
}

export function applyTConorm(conorm: TConorm, a: number, b: number): number {
  switch (conorm) {
    case 'max': return tConormMax(a, b);
    case 'bounded_sum': return tConormBoundedSum(a, b);
    case 'algebraic_sum': return tConormAlgebraicSum(a, b);
    default: return tConormMax(a, b);
  }
}

export function reduceTConorm(conorm: TConorm, values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((acc, v) => applyTConorm(conorm, acc, v), 0);
}
