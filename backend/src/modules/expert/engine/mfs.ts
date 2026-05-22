// Membership functions: triangular, trapezoidal, gaussian, bell, singleton

export function triangularMF(x: number, params: number[]): number {
  const [a, b, c] = params;
  // Check peak first so shoulder MFs (a=b or b=c) return 1 at the degenerate edge
  if (x === b) return 1;
  if (x < a! || x > c!) return 0;
  const left = b === a ? 1 : (x - a!) / (b! - a!);
  const right = c === b ? 1 : (c! - x) / (c! - b!);
  return Math.max(0, Math.min(left, right));
}

export function trapezoidalMF(x: number, params: number[]): number {
  const [a, b, c, d] = params;
  if (x <= a! || x >= d!) return 0;
  if (x >= b! && x <= c!) return 1;
  if (x > a! && x < b!) return b === a ? 1 : (x - a!) / (b! - a!);
  return d === c ? 1 : (d! - x) / (d! - c!);
}

// Gaussian: exp(-0.5 * ((x - c) / sigma)^2)
export function gaussianMF(x: number, params: number[]): number {
  const [c, sigma] = params;
  if (sigma === 0) return x === c ? 1 : 0;
  return Math.exp(-0.5 * ((x - c!) / sigma!) ** 2);
}

// Generalized bell: 1 / (1 + |((x - c) / a)|^(2b))
export function bellMF(x: number, params: number[]): number {
  const [a, b, c] = params;
  if (a === 0) return x === c ? 1 : 0;
  return 1 / (1 + Math.abs((x - c!) / a!) ** (2 * b!));
}

// Singleton: μ = 1 only at exact point; for continuous defuzz use small epsilon window
export function singletonMF(x: number, params: number[]): number {
  const [p] = params;
  return Math.abs(x - p!) < 1e-9 ? 1 : 0;
}

export function applyMF(type: string, x: number, params: number[]): number {
  switch (type) {
    case 'triangular': return triangularMF(x, params);
    case 'trapezoidal': return trapezoidalMF(x, params);
    case 'gaussian': return gaussianMF(x, params);
    case 'bell': return bellMF(x, params);
    case 'singleton': return singletonMF(x, params);
    default: return triangularMF(x, params);
  }
}

// Standard COSO MFs (hardcoded defaults, overridable via DB)
export const STANDARD_MF_PARAMS: Record<string, number[]> = {
  Deficiente: [0, 0, 0.5],
  Aceptable: [0.3, 0.5, 0.7],
  Satisfactorio: [0.5, 1, 1],
};

export function standardMemberships(score: number): Record<string, number> {
  return {
    Deficiente: triangularMF(score, STANDARD_MF_PARAMS['Deficiente']!),
    Aceptable: triangularMF(score, STANDARD_MF_PARAMS['Aceptable']!),
    Satisfactorio: triangularMF(score, STANDARD_MF_PARAMS['Satisfactorio']!),
  };
}
