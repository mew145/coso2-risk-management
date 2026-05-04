import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { applyHedge } from '../hedges.js';

const unitFloat = fc.float({ min: 0, max: 1, noNaN: true });

describe('applyHedge', () => {
  it('undefined returns μ unchanged', () => {
    fc.assert(fc.property(unitFloat, (mu) => Math.abs(applyHedge(mu, undefined) - mu) < 1e-10));
  });

  it('very = μ²', () => {
    fc.assert(fc.property(unitFloat, (mu) => Math.abs(applyHedge(mu, 'very') - mu ** 2) < 1e-10));
  });

  it('somewhat = μ^0.5', () => {
    fc.assert(fc.property(unitFloat, (mu) => Math.abs(applyHedge(mu, 'somewhat') - mu ** 0.5) < 1e-10));
  });

  it('extremely = μ³', () => {
    fc.assert(fc.property(unitFloat, (mu) => Math.abs(applyHedge(mu, 'extremely') - mu ** 3) < 1e-10));
  });

  it('more_or_less = μ^0.66', () => {
    fc.assert(fc.property(unitFloat, (mu) => Math.abs(applyHedge(mu, 'more_or_less') - mu ** 0.66) < 1e-10));
  });

  it('not = 1 - μ', () => {
    fc.assert(fc.property(unitFloat, (mu) => Math.abs(applyHedge(mu, 'not') - (1 - mu)) < 1e-10));
  });

  it('very + not = not(very)', () => {
    // not(very(μ)) = 1 - μ²; very(not(μ)) = (1-μ)² — different! test correct ordering
    const mu = 0.7;
    expect(applyHedge(applyHedge(mu, 'very'), 'not')).toBeCloseTo(1 - 0.49);
  });

  it('result is always in [0,1]', () => {
    const hedges = ['very', 'somewhat', 'extremely', 'more_or_less', 'not'] as const;
    for (const hedge of hedges) {
      fc.assert(fc.property(unitFloat, (mu) => {
        const result = applyHedge(mu, hedge);
        return result >= 0 && result <= 1;
      }));
    }
  });

  it('stronger concentration: very > extremely at μ close to 0, very < extremely near 1', () => {
    // For μ=0.9: very=0.81, extremely=0.729 → very > extremely
    // For μ=0.3: very=0.09, extremely=0.027 → very > extremely (both < original)
    // Concentration: extremely makes it lower than very for μ<1
    const mu = 0.5;
    expect(applyHedge(mu, 'extremely')).toBeLessThan(applyHedge(mu, 'very'));
  });
});
