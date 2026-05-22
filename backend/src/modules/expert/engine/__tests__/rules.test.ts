import { describe, it, expect } from 'vitest';
import { evaluateRuleNode, legacyToRuleNode, parseAntecedent, isLegacyAntecedent } from '../rules.js';
import type { Memberships, RuleNode, LegacyAntecedent } from '../types.js';

function makeMap(entries: Array<[string, Memberships]>): Map<string, Memberships> {
  return new Map(entries);
}

const highDef: Memberships = { Deficiente: 0.8, Aceptable: 0.2, Satisfactorio: 0 };
const highAce: Memberships = { Deficiente: 0.1, Aceptable: 0.9, Satisfactorio: 0.3 };
const highSat: Memberships = { Deficiente: 0, Aceptable: 0.3, Satisfactorio: 0.95 };

describe('evaluateRuleNode — TERM', () => {
  it('returns correct membership', () => {
    const map = makeMap([['f1', highDef]]);
    const node: RuleNode = { type: 'TERM', factorId: 'f1', linguisticValue: 'Deficiente' };
    expect(evaluateRuleNode(node, map)).toBeCloseTo(0.8);
  });

  it('returns 0 for missing factor', () => {
    const node: RuleNode = { type: 'TERM', factorId: 'missing', linguisticValue: 'Aceptable' };
    expect(evaluateRuleNode(node, makeMap([]))).toBe(0);
  });

  it('applies hedge "very" (μ²)', () => {
    const map = makeMap([['f1', highDef]]);
    const node: RuleNode = { type: 'TERM', factorId: 'f1', linguisticValue: 'Deficiente', hedge: 'very' };
    expect(evaluateRuleNode(node, map)).toBeCloseTo(0.64);
  });

  it('applies hedge "not" (1-μ)', () => {
    const map = makeMap([['f1', highSat]]);
    const node: RuleNode = { type: 'TERM', factorId: 'f1', linguisticValue: 'Satisfactorio', hedge: 'not' };
    expect(evaluateRuleNode(node, map)).toBeCloseTo(0.05);
  });
});

describe('evaluateRuleNode — AND', () => {
  it('returns min of children', () => {
    const map = makeMap([['f1', highDef], ['f2', highAce]]);
    const node: RuleNode = {
      type: 'AND',
      children: [
        { type: 'TERM', factorId: 'f1', linguisticValue: 'Deficiente' },
        { type: 'TERM', factorId: 'f2', linguisticValue: 'Aceptable' },
      ],
    };
    expect(evaluateRuleNode(node, map)).toBeCloseTo(Math.min(0.8, 0.9));
  });

  it('empty AND returns 1', () => {
    const node: RuleNode = { type: 'AND', children: [] };
    expect(evaluateRuleNode(node, makeMap([]))).toBe(1);
  });
});

describe('evaluateRuleNode — OR', () => {
  it('returns max of children (with t-conorm=max)', () => {
    const map = makeMap([['f1', highDef], ['f2', highSat]]);
    const node: RuleNode = {
      type: 'OR',
      children: [
        { type: 'TERM', factorId: 'f1', linguisticValue: 'Deficiente' },
        { type: 'TERM', factorId: 'f2', linguisticValue: 'Satisfactorio' },
      ],
    };
    expect(evaluateRuleNode(node, map)).toBeCloseTo(Math.max(0.8, 0.95));
  });

  it('empty OR returns 0', () => {
    const node: RuleNode = { type: 'OR', children: [] };
    expect(evaluateRuleNode(node, makeMap([]))).toBe(0);
  });
});

describe('evaluateRuleNode — NOT', () => {
  it('returns 1 - child evaluation', () => {
    const map = makeMap([['f1', highDef]]);
    const node: RuleNode = {
      type: 'NOT',
      child: { type: 'TERM', factorId: 'f1', linguisticValue: 'Deficiente' },
    };
    expect(evaluateRuleNode(node, map)).toBeCloseTo(1 - 0.8);
  });
});

describe('legacyToRuleNode', () => {
  it('converts single antecedent to TERM', () => {
    const ants: LegacyAntecedent[] = [{ factorId: 'f1', linguisticValue: 'Aceptable' }];
    const node = legacyToRuleNode(ants);
    expect(node.type).toBe('TERM');
    if (node.type === 'TERM') expect(node.factorId).toBe('f1');
  });

  it('converts multiple antecedents to AND', () => {
    const ants: LegacyAntecedent[] = [
      { factorId: 'f1', linguisticValue: 'Deficiente' },
      { factorId: 'f2', linguisticValue: 'Aceptable' },
    ];
    const node = legacyToRuleNode(ants);
    expect(node.type).toBe('AND');
    if (node.type === 'AND') expect(node.children.length).toBe(2);
  });
});

describe('isLegacyAntecedent', () => {
  it('detects legacy format', () => {
    expect(isLegacyAntecedent([{ factorId: 'f1', linguisticValue: 'Aceptable' }])).toBe(true);
    expect(isLegacyAntecedent({ type: 'TERM', factorId: 'f1', linguisticValue: 'Aceptable' })).toBe(false);
    expect(isLegacyAntecedent([])).toBe(false);
  });
});

describe('parseAntecedent', () => {
  it('converts legacy to RuleNode', () => {
    const raw = [{ factorId: 'f1', linguisticValue: 'Deficiente' }];
    const node = parseAntecedent(raw);
    expect(node.type).toBe('TERM');
  });

  it('passes through tree grammar unchanged', () => {
    const raw = { type: 'AND', children: [] };
    const node = parseAntecedent(raw);
    expect(node.type).toBe('AND');
  });
});
