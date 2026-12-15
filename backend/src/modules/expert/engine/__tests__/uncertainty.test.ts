import { describe, it, expect } from 'vitest';
import { deLucaTerminiEntropy, ambiguity, confidence, computeUncertainty } from '../uncertainty.js';

describe('deLucaTerminiEntropy', () => {
  it('empty returns 0', () => {
    expect(deLucaTerminiEntropy([])).toBe(0);
  });

  it('maximum entropy at μ=0.5', () => {
    const H = deLucaTerminiEntropy([0.5]);
    const LN2 = Math.LN2;
    expect(H).toBeCloseTo(LN2, 5);
  });

  it('minimum entropy at μ=0 or μ=1', () => {
    expect(deLucaTerminiEntropy([0])).toBeCloseTo(0, 10);
    expect(deLucaTerminiEntropy([1])).toBeCloseTo(0, 10);
  });

  it('entropy is non-negative', () => {
    const cases = [[0.5, 0.5, 0.5], [0.1, 0.9, 0.3], [0, 0, 1]];
    for (const c of cases) {
      expect(deLucaTerminiEntropy(c)).toBeGreaterThanOrEqual(0);
    }
  });

  it('max entropy when all memberships = 0.5', () => {
    const H = deLucaTerminiEntropy([0.5, 0.5, 0.5]);
    const LN2 = Math.LN2;
    expect(H).toBeCloseTo(LN2, 5);
  });

  it('min entropy when clear winner {1, 0, 0}', () => {
    expect(deLucaTerminiEntropy([1, 0, 0])).toBeCloseTo(0, 5);
  });
});

describe('ambiguity', () => {
  it('large gap = high ambiguity (clear winner)', () => {
    const A = ambiguity({ Deficiente: 0, Aceptable: 0, Satisfactorio: 1 });
    expect(A).toBeCloseTo(1);
  });

  it('no gap = low ambiguity (uncertain)', () => {
    const A = ambiguity({ Deficiente: 0.5, Aceptable: 0.5, Satisfactorio: 0.5 });
    expect(A).toBeCloseTo(0);
  });
});

describe('confidence', () => {
  it('entropy=0 → confidence=1', () => {
    expect(confidence(0)).toBe(1);
  });

  it('entropy=ln(2) → confidence=0', () => {
    expect(confidence(Math.LN2)).toBeCloseTo(0);
  });

  it('is non-negative', () => {
    const testEntropies = [0, Math.LN2 / 2, Math.LN2, Math.LN2 * 1.5];
    for (const H of testEntropies) {
      expect(confidence(H)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('computeUncertainty', () => {
  it('clear winner has high confidence', () => {
    const result = computeUncertainty({ Deficiente: 0, Aceptable: 0, Satisfactorio: 1 });
    expect(result.confidence).toBeCloseTo(1);
    expect(result.entropy).toBeCloseTo(0, 5);
    expect(result.ambiguity).toBeCloseTo(1);
  });

  it('even distribution has low confidence', () => {
    const result = computeUncertainty({ Deficiente: 0.5, Aceptable: 0.5, Satisfactorio: 0.5 });
    expect(result.confidence).toBeCloseTo(0, 2);
    expect(result.ambiguity).toBeCloseTo(0);
  });
});
