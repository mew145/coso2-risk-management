// Shared types + discriminated unions for the Mamdani fuzzy engine v2

export type Linguistic = 'Deficiente' | 'Aceptable' | 'Satisfactorio';
export type Memberships = Record<Linguistic, number>;

export type MFType = 'triangular' | 'trapezoidal' | 'gaussian' | 'bell' | 'singleton';

export interface MFDef {
  type: MFType;
  params: number[];
}

export type TNorm = 'min' | 'product' | 'lukasiewicz';
export type TConorm = 'max' | 'bounded_sum' | 'algebraic_sum';
export type DefuzzMethod = 'centroid' | 'mom' | 'som' | 'lom' | 'bisector' | 'weighted_avg';
export type AggregationOp = 'owa' | 'weighted_mean' | 'min' | 'max';
export type HedgeType = 'very' | 'somewhat' | 'extremely' | 'more_or_less' | 'not';

// Rule tree grammar (discriminated union)
export interface RuleTermNode {
  type: 'TERM';
  factorId: string;
  linguisticValue: Linguistic;
  hedge?: HedgeType;
}

export interface RuleAndNode {
  type: 'AND';
  children: RuleNode[];
}

export interface RuleOrNode {
  type: 'OR';
  children: RuleNode[];
}

export interface RuleNotNode {
  type: 'NOT';
  child: RuleNode;
}

export type RuleNode = RuleTermNode | RuleAndNode | RuleOrNode | RuleNotNode;

// Legacy antecedent format (DB stored as flat array)
export interface LegacyAntecedent {
  factorId: string;
  linguisticValue: Linguistic;
}

export interface FuzzyRuleInput {
  id: string;
  componentId: string;
  antecedent: RuleNode;
  consequent: { linguisticValue: Linguistic };
  weight: number;
}

export interface ClippedRule {
  clip: number;
  consequent: Linguistic;
}

// Output MF set for a component (3 linguistic values)
export type OutputMFSet = Record<Linguistic, MFDef>;

export const DEFAULT_OUTPUT_MFS: OutputMFSet = {
  Deficiente: { type: 'triangular', params: [0, 0, 0.5] },
  Aceptable: { type: 'triangular', params: [0.3, 0.5, 0.7] },
  Satisfactorio: { type: 'triangular', params: [0.5, 1, 1] },
};

export interface EngineConfig {
  tNorm: TNorm;
  tConorm: TConorm;
  defuzzMethod: DefuzzMethod;
  aggregationOp: AggregationOp;
}

export const DEFAULT_ENGINE_CONFIG: EngineConfig = {
  tNorm: 'min',
  tConorm: 'max',
  defuzzMethod: 'centroid',
  aggregationOp: 'owa',
};

// Firing trace types
export interface AntecedentBreakdown {
  factorId: string;
  linguisticValue: Linguistic;
  hedge?: HedgeType;
  mu: number;
}

export interface RuleFiringTrace {
  ruleId: string;
  antecedentMu: number;
  antecedentBreakdown: AntecedentBreakdown[];
  consequent: Linguistic;
  contribution: number;
}

export interface ComponentFiringTrace {
  componentId: string;
  rules: RuleFiringTrace[];
  defuzzedOutput: number;
  outputMemberships: Memberships;
  warning?: string;
}

// Uncertainty metrics
export interface ComponentUncertainty {
  entropy: number;
  ambiguity: number;
  confidence: number;
}
