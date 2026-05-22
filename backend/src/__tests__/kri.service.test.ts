import { describe, it, expect } from 'vitest';
import { computeKRIStatus } from '../modules/kri/kri.repository.js';
import { KRIStatus } from '../generated/prisma/client.js';

describe('computeKRIStatus', () => {
  it('retorna GREEN cuando value <= greenMax', () => {
    expect(computeKRIStatus(5, 10, 20)).toBe(KRIStatus.GREEN);
    expect(computeKRIStatus(10, 10, 20)).toBe(KRIStatus.GREEN);
    expect(computeKRIStatus(0, 10, 20)).toBe(KRIStatus.GREEN);
  });

  it('retorna YELLOW cuando greenMax < value <= yellowMax', () => {
    expect(computeKRIStatus(11, 10, 20)).toBe(KRIStatus.YELLOW);
    expect(computeKRIStatus(15, 10, 20)).toBe(KRIStatus.YELLOW);
    expect(computeKRIStatus(20, 10, 20)).toBe(KRIStatus.YELLOW);
  });

  it('retorna RED cuando value > yellowMax', () => {
    expect(computeKRIStatus(21, 10, 20)).toBe(KRIStatus.RED);
    expect(computeKRIStatus(100, 10, 20)).toBe(KRIStatus.RED);
  });

  it('soporta valores negativos en zona verde', () => {
    expect(computeKRIStatus(-5, 0, 10)).toBe(KRIStatus.GREEN);
  });

  it('soporta thresholds con decimales', () => {
    expect(computeKRIStatus(1.4, 1.5, 2.5)).toBe(KRIStatus.GREEN);
    expect(computeKRIStatus(1.6, 1.5, 2.5)).toBe(KRIStatus.YELLOW);
    expect(computeKRIStatus(2.51, 1.5, 2.5)).toBe(KRIStatus.RED);
  });
});
