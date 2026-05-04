import type {
  AntecedentBreakdown,
  ClippedRule,
  ComponentFiringTrace,
  EngineConfig,
  FuzzyRuleInput,
  Linguistic,
  Memberships,
  OutputMFSet,
  RuleNode,
  RuleFiringTrace,
  RuleTermNode,
} from './types.js';
import { applyHedge } from './hedges.js';
import { evaluateRuleNode } from './rules.js';
import { defuzzify } from './defuzz.js';

function collectTerms(node: RuleNode): RuleTermNode[] {
  switch (node.type) {
    case 'TERM': return [node];
    case 'NOT': return collectTerms(node.child);
    case 'AND':
    case 'OR': return node.children.flatMap(collectTerms);
  }
}

export function buildComponentTrace(
  componentId: string,
  rules: FuzzyRuleInput[],
  factorMemberships: Map<string, Memberships>,
  outputMFs: OutputMFSet,
  config: EngineConfig,
): { trace: ComponentFiringTrace; clippedRules: ClippedRule[] } {
  const fired: RuleFiringTrace[] = [];
  const clippedRules: ClippedRule[] = [];

  for (const rule of rules) {
    const antMu = evaluateRuleNode(rule.antecedent, factorMemberships, config.tNorm, config.tConorm);
    const weighted = antMu * rule.weight;
    if (weighted <= 0) continue;

    const terms = collectTerms(rule.antecedent);
    const breakdown: AntecedentBreakdown[] = terms.map((t) => {
      const mems = factorMemberships.get(t.factorId);
      const raw = mems?.[t.linguisticValue] ?? 0;
      return {
        factorId: t.factorId,
        linguisticValue: t.linguisticValue,
        hedge: t.hedge,
        mu: applyHedge(raw, t.hedge),
      };
    });

    clippedRules.push({ clip: weighted, consequent: rule.consequent.linguisticValue });
    fired.push({
      ruleId: rule.id,
      antecedentMu: weighted,
      antecedentBreakdown: breakdown,
      consequent: rule.consequent.linguisticValue,
      contribution: weighted,
    });
  }

  // Output memberships: max aggregation across fired rules per linguistic value
  const outMems: Memberships = { Deficiente: 0, Aceptable: 0, Satisfactorio: 0 };
  for (const cr of clippedRules) {
    if (cr.clip > outMems[cr.consequent as Linguistic]) {
      outMems[cr.consequent as Linguistic] = cr.clip;
    }
  }

  const defuzzed = fired.length > 0 ? defuzzify(config.defuzzMethod, clippedRules, outputMFs) : 0;
  const warning =
    fired.length === 0
      ? `Componente ${componentId}: ninguna regla disparó; se usará fallback crisp`
      : undefined;

  return {
    trace: {
      componentId,
      rules: fired,
      defuzzedOutput: defuzzed,
      outputMemberships: outMems,
      warning,
    },
    clippedRules,
  };
}

// Sensitivity: hypothetical defuzz if one factor's score changes by delta
export function sensitivityDelta(
  componentId: string,
  rules: FuzzyRuleInput[],
  factorMemberships: Map<string, Memberships>,
  targetFactorId: string,
  targetMemberships: Memberships,
  outputMFs: OutputMFSet,
  config: EngineConfig,
): number {
  const hypothetical = new Map(factorMemberships);
  hypothetical.set(targetFactorId, targetMemberships);
  const { trace } = buildComponentTrace(componentId, rules, hypothetical, outputMFs, config);
  return trace.defuzzedOutput;
}
