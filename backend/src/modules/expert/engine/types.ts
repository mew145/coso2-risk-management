// Tipos compartidos del motor de inferencia difusa (Mamdani) — motor v3 G/CE-018

export type Linguistic = 'Deficiente' | 'Aceptable' | 'Satisfactorio';
export type Memberships = Record<Linguistic, number>;

// Equivalencia de las claves internas con los niveles oficiales de la Tabla Nº 4 (G/CE-018 v2, p. 52).
// Las claves internas se conservan por compatibilidad con reglas/MFs ya persistidas.
export const ETIQUETA_CGR: Record<Linguistic, 'Ineficaz' | 'Eficaz con salvedades' | 'Eficaz'> = {
  Deficiente: 'Ineficaz',
  Aceptable: 'Eficaz con salvedades',
  Satisfactorio: 'Eficaz',
};

export type MFType = 'triangular' | 'trapezoidal' | 'gaussian' | 'bell' | 'singleton';

export interface MFDef {
  type: MFType;
  params: number[];
}

export type TNorm = 'min' | 'product' | 'lukasiewicz';
export type TConorm = 'max' | 'bounded_sum' | 'algebraic_sum';
export type DefuzzMethod = 'centroid' | 'mom' | 'som' | 'lom' | 'bisector' | 'weighted_avg';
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
  componentId: string | null;
  code?: string | null;
  source?: string | null;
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

export interface EngineConfig {
  tNorm: TNorm;
  tConorm: TConorm;
  defuzzMethod: DefuzzMethod;
}

export const DEFAULT_ENGINE_CONFIG: EngineConfig = {
  tNorm: 'min',
  tConorm: 'max',
  defuzzMethod: 'centroid',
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
  code?: string | null;
  source?: string | null;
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
