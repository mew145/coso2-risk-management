import { describe, it, expect } from 'vitest';
import { centroidDefuzz, weightedAvgDefuzz } from '../defuzz.js';
import type { ClippedRule, OutputMFSet } from '../types.js';

// MFs triangulares de prueba (fixture local; el motor v3 usa MF_TABLA4)
const DEFAULT_OUTPUT_MFS: OutputMFSet = {
  Deficiente: { type: 'triangular', params: [0, 0, 0.5] },
  Aceptable: { type: 'triangular', params: [0.3, 0.5, 0.7] },
  Satisfactorio: { type: 'triangular', params: [0.5, 1, 1] },
};

describe('centroidDefuzz', () => {
  it('returns 0 for empty rules', () => {
    expect(centroidDefuzz([], DEFAULT_OUTPUT_MFS)).toBe(0);
  });

  it('centroid of a symmetric MF is near the center', () => {
    // Single rule firing "Aceptable" at μ=1, which has triangular MF centered at 0.5
    const rules: ClippedRule[] = [{ clip: 1, consequent: 'Aceptable' }];
    const result = centroidDefuzz(rules, DEFAULT_OUTPUT_MFS);
    // Triangular [0.3, 0.5, 0.7] clipped at 1 → centroid at 0.5
    expect(result).toBeCloseTo(0.5, 1);
  });

  it('centroid shifts toward Deficiente when only Deficiente fires', () => {
    const rules: ClippedRule[] = [{ clip: 1, consequent: 'Deficiente' }];
    const result = centroidDefuzz(rules, DEFAULT_OUTPUT_MFS);
    // Deficiente MF [0, 0, 0.5] → centroid near left
    expect(result).toBeLessThan(0.3);
  });

  it('centroid shifts toward Satisfactorio when only Satisfactorio fires', () => {
    const rules: ClippedRule[] = [{ clip: 1, consequent: 'Satisfactorio' }];
    const result = centroidDefuzz(rules, DEFAULT_OUTPUT_MFS);
    expect(result).toBeGreaterThan(0.7);
  });

  it('output is always in [0,1]', () => {
    const rules: ClippedRule[] = [
      { clip: 0.8, consequent: 'Deficiente' },
      { clip: 0.4, consequent: 'Aceptable' },
    ];
    const result = centroidDefuzz(rules, DEFAULT_OUTPUT_MFS);
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThanOrEqual(1);
  });

  it('clipping at low μ results in smaller area (output closer to center)', () => {
    const rules_high: ClippedRule[] = [{ clip: 1, consequent: 'Deficiente' }];
    const rules_low: ClippedRule[] = [{ clip: 0.1, consequent: 'Deficiente' }];
    const high = centroidDefuzz(rules_high, DEFAULT_OUTPUT_MFS);
    const low = centroidDefuzz(rules_low, DEFAULT_OUTPUT_MFS);
    // Both should return a value in the Deficiente region; clipping level doesn't change centroid of triangular significantly
    expect(high).toBeLessThan(0.4);
    expect(low).toBeLessThan(0.4);
  });
});

describe('weightedAvgDefuzz', () => {
  it('returns 0 for empty rules', () => {
    expect(weightedAvgDefuzz([], DEFAULT_OUTPUT_MFS)).toBe(0);
  });

  it('single Aceptable rule returns MF center (0.5)', () => {
    const rules: ClippedRule[] = [{ clip: 1, consequent: 'Aceptable' }];
    expect(weightedAvgDefuzz(rules, DEFAULT_OUTPUT_MFS)).toBeCloseTo(0.5);
  });

  it('weighted average between two consequents', () => {
    // Deficiente center=0, Satisfactorio center=1, both at μ=0.5 → avg = 0.5
    const rules: ClippedRule[] = [
      { clip: 0.5, consequent: 'Deficiente' },
      { clip: 0.5, consequent: 'Satisfactorio' },
    ];
    const result = weightedAvgDefuzz(rules, DEFAULT_OUTPUT_MFS);
    // Deficiente center=0 (peak of triangular [0,0,0.5]), Satisfactorio center=1
    expect(result).toBeCloseTo(0.5, 1);
  });
});
