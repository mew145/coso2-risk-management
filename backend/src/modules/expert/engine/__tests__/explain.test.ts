import { describe, it, expect } from 'vitest';
import { buildComponentTrace } from '../explain.js';
import { DEFAULT_ENGINE_CONFIG } from '../types.js';
import type { FuzzyRuleInput, Memberships, OutputMFSet } from '../types.js';

// MFs triangulares de prueba (fixture local; el motor v3 usa MF_TABLA4)
const DEFAULT_OUTPUT_MFS: OutputMFSet = {
  Deficiente: { type: 'triangular', params: [0, 0, 0.5] },
  Aceptable: { type: 'triangular', params: [0.3, 0.5, 0.7] },
  Satisfactorio: { type: 'triangular', params: [0.5, 1, 1] },
};

function makeMap(entries: Array<[string, Memberships]>): Map<string, Memberships> {
  return new Map(entries);
}

const highDef: Memberships = { Deficiente: 0.9, Aceptable: 0.1, Satisfactorio: 0 };
const highSat: Memberships = { Deficiente: 0, Aceptable: 0.2, Satisfactorio: 0.85 };

const defRule: FuzzyRuleInput = {
  id: 'rule-def',
  componentId: 'comp1',
  antecedent: { type: 'TERM', factorId: 'f1', linguisticValue: 'Deficiente' },
  consequent: { linguisticValue: 'Deficiente' },
  weight: 1,
};

const satRule: FuzzyRuleInput = {
  id: 'rule-sat',
  componentId: 'comp1',
  antecedent: { type: 'TERM', factorId: 'f2', linguisticValue: 'Satisfactorio' },
  consequent: { linguisticValue: 'Satisfactorio' },
  weight: 1,
};

describe('buildComponentTrace — no rules', () => {
  it('returns empty trace with warning', () => {
    const { trace } = buildComponentTrace('comp1', [], makeMap([]), DEFAULT_OUTPUT_MFS, DEFAULT_ENGINE_CONFIG);
    expect(trace.rules.length).toBe(0);
    expect(trace.warning).toBeDefined();
    expect(trace.defuzzedOutput).toBe(0);
  });
});

describe('buildComponentTrace — single rule fires', () => {
  it('builds correct trace', () => {
    const firedMap = makeMap([['f1', highDef]]);
    const { trace } = buildComponentTrace('comp1', [defRule], firedMap, DEFAULT_OUTPUT_MFS, DEFAULT_ENGINE_CONFIG);
    expect(trace.rules.length).toBe(1);
    expect(trace.rules[0]?.ruleId).toBe('rule-def');
    expect(trace.rules[0]?.antecedentMu).toBeCloseTo(0.9);
    expect(trace.rules[0]?.consequent).toBe('Deficiente');
    expect(trace.warning).toBeUndefined();
    expect(trace.defuzzedOutput).toBeGreaterThan(0);
    expect(trace.defuzzedOutput).toBeLessThan(0.4);
  });
});

describe('buildComponentTrace — rule does NOT fire (μ=0)', () => {
  it('rule with μ=0 is excluded from trace', () => {
    // f1 has Satisfactorio=0, so defRule for Deficiente gets high μ — but wrong map
    const noDefMap = makeMap([['f1', highSat]]); // f1 has 0 Deficiente
    const { trace } = buildComponentTrace('comp1', [defRule], noDefMap, DEFAULT_OUTPUT_MFS, DEFAULT_ENGINE_CONFIG);
    expect(trace.rules.length).toBe(0); // defRule needs Deficiente μ, but f1 has 0
    expect(trace.warning).toBeDefined();
  });
});

describe('buildComponentTrace — multiple rules', () => {
  it('aggregates output memberships via max', () => {
    const map = makeMap([['f1', highDef], ['f2', highSat]]);
    const { trace } = buildComponentTrace('comp1', [defRule, satRule], map, DEFAULT_OUTPUT_MFS, DEFAULT_ENGINE_CONFIG);
    expect(trace.rules.length).toBe(2);
    // Output memberships: Deficiente=max from defRule, Satisfactorio=max from satRule
    expect(trace.outputMemberships.Deficiente).toBeGreaterThan(0);
    expect(trace.outputMemberships.Satisfactorio).toBeGreaterThan(0);
    // No warning since rules fired
    expect(trace.warning).toBeUndefined();
  });
});

describe('buildComponentTrace — antecedent breakdown', () => {
  it('includes breakdown for TERM nodes', () => {
    const map = makeMap([['f1', highDef]]);
    const { trace } = buildComponentTrace('comp1', [defRule], map, DEFAULT_OUTPUT_MFS, DEFAULT_ENGINE_CONFIG);
    const rule = trace.rules[0];
    expect(rule?.antecedentBreakdown.length).toBeGreaterThan(0);
    expect(rule?.antecedentBreakdown[0]?.factorId).toBe('f1');
    expect(rule?.antecedentBreakdown[0]?.mu).toBeCloseTo(0.9);
  });
});
