import type { Linguistic, LegacyAntecedent, Memberships, RuleNode, TNorm, TConorm } from './types.js';
import { applyHedge } from './hedges.js';
import { applyTNorm, applyTConorm } from './operators.js';

export function evaluateRuleNode(
  node: RuleNode,
  factorMemberships: Map<string, Memberships>,
  tNorm: TNorm = 'min',
  tConorm: TConorm = 'max',
): number {
  switch (node.type) {
    case 'TERM': {
      const mems = factorMemberships.get(node.factorId);
      if (!mems) return 0;
      const raw = mems[node.linguisticValue] ?? 0;
      return applyHedge(raw, node.hedge);
    }
    case 'AND': {
      if (node.children.length === 0) return 1;
      return node.children.reduce(
        (acc, child) => applyTNorm(tNorm, acc, evaluateRuleNode(child, factorMemberships, tNorm, tConorm)),
        1,
      );
    }
    case 'OR': {
      if (node.children.length === 0) return 0;
      return node.children.reduce(
        (acc, child) => applyTConorm(tConorm, acc, evaluateRuleNode(child, factorMemberships, tNorm, tConorm)),
        0,
      );
    }
    case 'NOT': {
      return 1 - evaluateRuleNode(node.child, factorMemberships, tNorm, tConorm);
    }
  }
}

// Convert legacy flat antecedent array → tree RuleNode (backward compat)
export function legacyToRuleNode(ants: LegacyAntecedent[]): RuleNode {
  if (ants.length === 0) {
    return { type: 'AND', children: [] };
  }
  if (ants.length === 1) {
    return { type: 'TERM', factorId: ants[0]!.factorId, linguisticValue: ants[0]!.linguisticValue };
  }
  return {
    type: 'AND',
    children: ants.map((a) => ({
      type: 'TERM' as const,
      factorId: a.factorId,
      linguisticValue: a.linguisticValue as Linguistic,
    })),
  };
}

export function isLegacyAntecedent(v: unknown): v is LegacyAntecedent[] {
  if (!Array.isArray(v) || v.length === 0) return false;
  const first = v[0] as Record<string, unknown>;
  return typeof first['factorId'] === 'string' && !('type' in first);
}

export function parseAntecedent(raw: unknown): RuleNode {
  if (isLegacyAntecedent(raw)) return legacyToRuleNode(raw);
  return raw as RuleNode;
}
