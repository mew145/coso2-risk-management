export function triangularMF(x: number, params: number[]): number {
  const [a, b, c] = params;
  if (x <= a || x >= c) return 0;
  const left = b === a ? 1 : (x - a) / (b - a);
  const right = c === b ? 1 : (c - x) / (c - b);
  return Math.max(0, Math.min(left, right));
}

export function trapezoidalMF(x: number, params: number[]): number {
  const [a, b, c, d] = params;
  if (x <= a || x >= d) return 0;
  if (x >= b && x <= c) return 1;
  if (x > a && x < b) return b === a ? 1 : (x - a) / (b - a);
  if (x > c && x < d) return d === c ? 1 : (d - x) / (d - c);
  return 0;
}

const CENTERS: Record<string, number> = {
  Deficiente: 0.15,
  Aceptable: 0.5,
  Satisfactorio: 0.85,
};

export function defuzzifyCentroid(degrees: Record<string, number>): number {
  let num = 0;
  let den = 0;
  for (const key of Object.keys(degrees)) {
    const mu = degrees[key] ?? 0;
    const c = CENTERS[key];
    if (c === undefined) continue;
    num += mu * c;
    den += mu;
  }
  if (den === 0) return 0;
  return num / den;
}

export type Linguistic = 'Deficiente' | 'Aceptable' | 'Satisfactorio';

export function classifyLinguistic(score: number): Linguistic {
  if (score < 0.4) return 'Deficiente';
  if (score < 0.7) return 'Aceptable';
  return 'Satisfactorio';
}

export const STANDARD_MF_PARAMS: Record<Linguistic, number[]> = {
  Deficiente: [0, 0, 0.5],
  Aceptable: [0.3, 0.5, 0.7],
  Satisfactorio: [0.5, 1, 1],
};

export function standardMemberships(score: number): Record<Linguistic, number> {
  return {
    Deficiente: triangularMF(score, STANDARD_MF_PARAMS.Deficiente),
    Aceptable: triangularMF(score, STANDARD_MF_PARAMS.Aceptable),
    Satisfactorio: triangularMF(score, STANDARD_MF_PARAMS.Satisfactorio),
  };
}
