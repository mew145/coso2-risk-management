import type { HedgeType } from './types.js';

export function applyHedge(mu: number, hedge: HedgeType | undefined): number {
  const clamped = Math.max(0, Math.min(1, mu));
  if (!hedge) return clamped;
  switch (hedge) {
    case 'very': return clamped ** 2;
    case 'somewhat': return clamped ** 0.5;
    case 'extremely': return clamped ** 3;
    case 'more_or_less': return clamped ** 0.66;
    case 'not': return 1 - clamped;
    default: return clamped;
  }
}
