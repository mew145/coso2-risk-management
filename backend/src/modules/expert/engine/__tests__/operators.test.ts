import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  tNormMin, tNormProduct, tNormLukasiewicz,
  tConormMax, tConormBoundedSum, tConormAlgebraicSum,
  applyTNorm, applyTConorm, reduceTNorm, reduceTConorm,
} from '../operators.js';

const unitFloat = fc.float({ min: 0, max: 1, noNaN: true });

describe('T-norms', () => {
  describe('min', () => {
    it('is commutative', () => {
      fc.assert(fc.property(unitFloat, unitFloat, (a, b) => tNormMin(a, b) === tNormMin(b, a)));
    });
    it('identity: T(1, a) = a', () => {
      fc.assert(fc.property(unitFloat, (a) => tNormMin(1, a) === a));
    });
    it('annihilator: T(0, a) = 0', () => {
      fc.assert(fc.property(unitFloat, (a) => tNormMin(0, a) === 0));
    });
    it('is associative', () => {
      fc.assert(fc.property(unitFloat, unitFloat, unitFloat,
        (a, b, c) => Math.abs(tNormMin(tNormMin(a, b), c) - tNormMin(a, tNormMin(b, c))) < 1e-10
      ));
    });
  });

  describe('product', () => {
    it('identity: T(1, a) = a', () => {
      fc.assert(fc.property(unitFloat, (a) => Math.abs(tNormProduct(1, a) - a) < 1e-10));
    });
    it('output in [0,1]', () => {
      fc.assert(fc.property(unitFloat, unitFloat, (a, b) => {
        const r = tNormProduct(a, b);
        return r >= 0 && r <= 1;
      }));
    });
  });

  describe('lukasiewicz', () => {
    it('output in [0,1]', () => {
      fc.assert(fc.property(unitFloat, unitFloat, (a, b) => {
        const r = tNormLukasiewicz(a, b);
        return r >= 0 && r <= 1;
      }));
    });
    it('T(0.7, 0.7) = 0.4', () => {
      expect(tNormLukasiewicz(0.7, 0.7)).toBeCloseTo(0.4);
    });
  });

  describe('De Morgan duality: T(a,b) = 1 - S(1-a, 1-b)', () => {
    it('min ↔ max', () => {
      fc.assert(fc.property(unitFloat, unitFloat, (a, b) => {
        const tnorm = tNormMin(a, b);
        const dual = 1 - tConormMax(1 - a, 1 - b);
        return Math.abs(tnorm - dual) < 1e-10;
      }));
    });
    it('product ↔ algebraic-sum', () => {
      fc.assert(fc.property(unitFloat, unitFloat, (a, b) => {
        const tnorm = tNormProduct(a, b);
        const dual = 1 - tConormAlgebraicSum(1 - a, 1 - b);
        return Math.abs(tnorm - dual) < 1e-10;
      }));
    });
  });
});

describe('T-conorms', () => {
  describe('max', () => {
    it('identity: S(0, a) = a', () => {
      fc.assert(fc.property(unitFloat, (a) => tConormMax(0, a) === a));
    });
    it('annihilator: S(1, a) = 1', () => {
      fc.assert(fc.property(unitFloat, (a) => tConormMax(1, a) === 1));
    });
  });

  describe('bounded sum', () => {
    it('output in [0,1]', () => {
      fc.assert(fc.property(unitFloat, unitFloat, (a, b) => {
        const r = tConormBoundedSum(a, b);
        return r >= 0 && r <= 1;
      }));
    });
  });

  describe('algebraic sum', () => {
    it('output in [0,1]', () => {
      fc.assert(fc.property(unitFloat, unitFloat, (a, b) => {
        const r = tConormAlgebraicSum(a, b);
        return r >= 0 && r <= 1;
      }));
    });
  });
});

describe('reduceTNorm', () => {
  it('empty returns 1', () => expect(reduceTNorm('min', [])).toBe(1));
  it('single returns value', () => expect(reduceTNorm('min', [0.7])).toBe(0.7));
  it('multiple applies reduce', () => expect(reduceTNorm('min', [0.8, 0.6, 0.9])).toBe(0.6));
});

describe('reduceTConorm', () => {
  it('empty returns 0', () => expect(reduceTConorm('max', [])).toBe(0));
  it('single returns value', () => expect(reduceTConorm('max', [0.5])).toBe(0.5));
});

describe('applyTNorm / applyTConorm dispatchers', () => {
  it('dispatch to correct implementations', () => {
    expect(applyTNorm('min', 0.5, 0.7)).toBe(0.5);
    expect(applyTNorm('product', 0.5, 0.4)).toBeCloseTo(0.2);
    expect(applyTConorm('max', 0.3, 0.7)).toBe(0.7);
  });
});
