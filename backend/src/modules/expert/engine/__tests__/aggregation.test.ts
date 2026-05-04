import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { owa, fuzzyWeightedMean, aggregate } from '../aggregation.js';

describe('owa', () => {
  it('empty returns 0', () => {
    expect(owa([])).toBe(0);
  });

  it('single value returns that value', () => {
    expect(owa([0.7])).toBe(0.7);
  });

  it('with equal values returns the value regardless of weights', () => {
    fc.assert(fc.property(
      fc.float({ min: 0, max: 1, noNaN: true }),
      (v) => Math.abs(owa([v, v, v]) - v) < 1e-10,
    ));
  });

  it('result is in [min, max] of input', () => {
    fc.assert(fc.property(
      fc.array(fc.float({ min: 0, max: 1, noNaN: true }), { minLength: 1, maxLength: 5 }),
      (vals) => {
        const result = owa(vals);
        return result >= Math.min(...vals) - 1e-10 && result <= Math.max(...vals) + 1e-10;
      },
    ));
  });

  it('with extreme weights [1, 0, 0] (andlike) = max of sorted = overall max', () => {
    // Weights [1, 0, 0] → only highest value
    const result = owa([0.3, 0.8, 0.5], [1, 0, 0]);
    expect(result).toBeCloseTo(0.8);
  });

  it('with extreme weights [0, 0, 1] (orlike) = min of sorted = overall min', () => {
    // Weights [0, 0, 1] → only lowest ranked (smallest) value
    const result = owa([0.3, 0.8, 0.5], [0, 0, 1]);
    expect(result).toBeCloseTo(0.3);
  });
});

describe('fuzzyWeightedMean', () => {
  it('empty returns 0', () => {
    expect(fuzzyWeightedMean([], [])).toBe(0);
  });

  it('uniform weights = arithmetic mean', () => {
    const result = fuzzyWeightedMean([0.2, 0.4, 0.6], [1, 1, 1]);
    expect(result).toBeCloseTo(0.4);
  });

  it('higher weight pulls result toward that value', () => {
    const result = fuzzyWeightedMean([0.0, 1.0], [1, 10]);
    expect(result).toBeGreaterThan(0.8);
  });

  it('result in range of inputs', () => {
    fc.assert(fc.property(
      fc.array(fc.float({ min: 0, max: 1, noNaN: true }), { minLength: 1, maxLength: 5 }),
      (vals) => {
        const weights = vals.map(() => 1);
        const result = fuzzyWeightedMean(vals, weights);
        return result >= Math.min(...vals) - 1e-10 && result <= Math.max(...vals) + 1e-10;
      },
    ));
  });
});

describe('aggregate dispatcher', () => {
  it('owa dispatches', () => {
    const result = aggregate('owa', [0.5, 0.5]);
    expect(result).toBeCloseTo(0.5);
  });

  it('min dispatches', () => {
    expect(aggregate('min', [0.3, 0.7, 0.5])).toBe(0.3);
  });

  it('max dispatches', () => {
    expect(aggregate('max', [0.3, 0.7, 0.5])).toBe(0.7);
  });

  it('weighted_mean dispatches', () => {
    expect(aggregate('weighted_mean', [0.0, 1.0], [1, 1])).toBeCloseTo(0.5);
  });
});
