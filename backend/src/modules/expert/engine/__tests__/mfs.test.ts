import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { triangularMF, trapezoidalMF, gaussianMF, bellMF, singletonMF, applyMF } from '../mfs.js';

describe('triangularMF', () => {
  it('returns 1 at peak', () => {
    expect(triangularMF(0.5, [0, 0.5, 1])).toBeCloseTo(1);
  });

  it('returns 0 at boundaries', () => {
    expect(triangularMF(0, [0, 0.5, 1])).toBe(0);
    expect(triangularMF(1, [0, 0.5, 1])).toBe(0);
  });

  it('is always in [0,1]', () => {
    fc.assert(fc.property(
      fc.float({ min: 0, max: 1, noNaN: true }),
      (x) => {
        const mu = triangularMF(x, [0, 0.5, 1]);
        return mu >= 0 && mu <= 1;
      },
    ));
  });

  it('is symmetric around peak for symmetric params', () => {
    const mu1 = triangularMF(0.3, [0, 0.5, 1]);
    const mu2 = triangularMF(0.7, [0, 0.5, 1]);
    expect(mu1).toBeCloseTo(mu2, 5);
  });
});

describe('trapezoidalMF', () => {
  it('returns 1 in flat top region', () => {
    expect(trapezoidalMF(0.5, [0.2, 0.4, 0.6, 0.8])).toBe(1);
    expect(trapezoidalMF(0.4, [0.2, 0.4, 0.6, 0.8])).toBe(1);
    expect(trapezoidalMF(0.6, [0.2, 0.4, 0.6, 0.8])).toBe(1);
  });

  it('returns 1 at universe edges for shoulder trapezoids', () => {
    expect(trapezoidalMF(0, [0, 0, 0.24, 0.44])).toBe(1);
    expect(trapezoidalMF(1, [0.57, 0.77, 1, 1])).toBe(1);
  });

  it('returns 0 outside support', () => {
    expect(trapezoidalMF(0.1, [0.2, 0.4, 0.6, 0.8])).toBe(0);
    expect(trapezoidalMF(0.9, [0.2, 0.4, 0.6, 0.8])).toBe(0);
  });

  it('is always in [0,1]', () => {
    fc.assert(fc.property(
      fc.float({ min: 0, max: 1, noNaN: true }),
      (x) => {
        const mu = trapezoidalMF(x, [0.2, 0.4, 0.6, 0.8]);
        return mu >= 0 && mu <= 1;
      },
    ));
  });
});

describe('gaussianMF', () => {
  it('returns 1 at center', () => {
    expect(gaussianMF(0.5, [0.5, 0.2])).toBeCloseTo(1);
  });

  it('decreases away from center', () => {
    const mu_center = gaussianMF(0.5, [0.5, 0.2]);
    const mu_far = gaussianMF(0.9, [0.5, 0.2]);
    expect(mu_center).toBeGreaterThan(mu_far);
  });

  it('is always in (0,1]', () => {
    fc.assert(fc.property(
      fc.float({ min: 0, max: 1, noNaN: true }),
      (x) => {
        const mu = gaussianMF(x, [0.5, 0.2]);
        return mu > 0 && mu <= 1;
      },
    ));
  });
});

describe('bellMF', () => {
  it('returns 1 at center', () => {
    expect(bellMF(0.5, [0.25, 2, 0.5])).toBeCloseTo(1);
  });

  it('is in (0, 1]', () => {
    fc.assert(fc.property(
      fc.float({ min: 0, max: 1, noNaN: true }),
      (x) => {
        const mu = bellMF(x, [0.25, 2, 0.5]);
        return mu > 0 && mu <= 1;
      },
    ));
  });
});

describe('singletonMF', () => {
  it('returns 1 only at exact point', () => {
    expect(singletonMF(0.5, [0.5])).toBe(1);
    expect(singletonMF(0.50001, [0.5])).toBe(0);
    expect(singletonMF(0, [0.5])).toBe(0);
  });
});

describe('applyMF dispatcher', () => {
  it('routes to correct implementation', () => {
    expect(applyMF('triangular', 0.5, [0, 0.5, 1])).toBeCloseTo(1);
    expect(applyMF('trapezoidal', 0.5, [0.2, 0.4, 0.6, 0.8])).toBe(1);
    expect(applyMF('gaussian', 0.5, [0.5, 0.2])).toBeCloseTo(1);
  });
});
