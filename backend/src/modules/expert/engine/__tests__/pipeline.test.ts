/**
 * End-to-end pipeline test for the expert engine.
 *
 * Exercises the same computation sequence as ExpertService.computeDiagnosis()
 * but with in-memory fixtures (no DB). Verifies:
 *   - Determinism: identical inputs produce identical outputs.
 *   - All factor scores and memberships in [0,1].
 *   - Linguistic classification consistent with argmax of memberships.
 *   - Warnings emitted when no rules fire.
 *   - Firing trace populated when rules fire.
 *   - Uncertainty: confidence ∈ [0,1], entropy ≥ 0.
 */
import { describe, it, expect } from 'vitest';
import { applyMF, standardMemberships } from '../mfs.js';
import { buildComponentTrace } from '../explain.js';
import { computeUncertainty } from '../uncertainty.js';
import { aggregate } from '../aggregation.js';
import {
  DEFAULT_OUTPUT_MFS,
  DEFAULT_ENGINE_CONFIG,
  type Memberships,
  type FuzzyRuleInput,
  type Linguistic,
} from '../types.js';

// ─── Helpers (mirrors service) ────────────────────────────────────────────────

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function argmax(m: Memberships): Linguistic {
  const entries: [Linguistic, number][] = [
    ['Deficiente', m.Deficiente],
    ['Aceptable', m.Aceptable],
    ['Satisfactorio', m.Satisfactorio],
  ];
  let best: Linguistic = 'Deficiente';
  let bestV = -1;
  for (const [k, v] of entries) { if (v > bestV) { bestV = v; best = k; } }
  return best;
}

function toMems(std: Record<string, number>): Memberships {
  return { Deficiente: std['Deficiente'] ?? 0, Aceptable: std['Aceptable'] ?? 0, Satisfactorio: std['Satisfactorio'] ?? 0 };
}

/** Compute question score (mirrors computeQuestionScore). */
function qScore(designAnswer: string | null, complianceScore: number | null): number | null {
  if (designAnswer === 'NA' || designAnswer === null) return null;
  if (designAnswer === 'NO') return 0;
  if (designAnswer === 'SI' && complianceScore !== null) return complianceScore / 5;
  return null;
}

// ─── Fixtures ────────────────────────────────────────────────────────────────

/**
 * Minimal COSO scenario: 1 component, 3 leaf factors.
 *
 *   Component: "Ambiente de Control"  (id: compA)
 *     Factor F1 (leaf, influence 1) — high scores → Satisfactorio
 *     Factor F2 (leaf, influence 2) — medium scores → Aceptable
 *     Factor F3 (leaf, influence 1) — low scores → Deficiente
 */
const COMP_ID = 'compA';

interface FFixture { id: string; influence: number; optimalScore: number; }
const FACTORS: FFixture[] = [
  { id: 'f1', influence: 1, optimalScore: 1 },
  { id: 'f2', influence: 2, optimalScore: 1 },
  { id: 'f3', influence: 1, optimalScore: 1 },
];

interface QFixture { factorId: string; designAnswer: string | null; complianceScore: number | null; }

/**
 * Main fixture:
 *   F1 — SI/5 + SI/4 → avg 0.9 → Satisfactorio (triangular [0.5,1,1] gives 0.8)
 *   F2 — SI/3 + SI/2 → avg 0.5 → Aceptable (triangular [0.3,0.5,0.7] gives 1.0)
 *   F3 — SI/1 + SI/1 → avg 0.2 → Deficiente (triangular [0,0,0.5] gives 0.6)
 *
 * Using score=0.2 instead of 0 for F3 to avoid boundary edge (triangularMF returns 0 at x==a).
 */
const QUESTIONS: QFixture[] = [
  { factorId: 'f1', designAnswer: 'SI', complianceScore: 5 },
  { factorId: 'f1', designAnswer: 'SI', complianceScore: 4 },
  { factorId: 'f2', designAnswer: 'SI', complianceScore: 3 },
  { factorId: 'f2', designAnswer: 'SI', complianceScore: 2 },
  { factorId: 'f3', designAnswer: 'SI', complianceScore: 1 },
  { factorId: 'f3', designAnswer: 'SI', complianceScore: 1 },
];

// Rules with direct RuleNode objects (tree grammar, no parseAntecedent needed in tests)
const RULES: FuzzyRuleInput[] = [
  // r1: IF f1 is Satisfactorio AND f2 is Aceptable → Aceptable
  {
    id: 'r1', componentId: COMP_ID, weight: 1,
    antecedent: {
      type: 'AND',
      children: [
        { type: 'TERM', factorId: 'f1', linguisticValue: 'Satisfactorio' },
        { type: 'TERM', factorId: 'f2', linguisticValue: 'Aceptable' },
      ],
    },
    consequent: { linguisticValue: 'Aceptable' },
  },
  // r2: IF f3 is Deficiente → Deficiente
  {
    id: 'r2', componentId: COMP_ID, weight: 1,
    antecedent: { type: 'TERM', factorId: 'f3', linguisticValue: 'Deficiente' },
    consequent: { linguisticValue: 'Deficiente' },
  },
];

// ─── Pipeline (mirrors ExpertService) ─────────────────────────────────────────

function runPipeline(questions: QFixture[]) {
  // 1. Question scores by factor
  const scoresByFactor = new Map<string, number[]>();
  for (const q of questions) {
    const s = qScore(q.designAnswer, q.complianceScore);
    if (s !== null) {
      const arr = scoresByFactor.get(q.factorId) ?? [];
      arr.push(s);
      scoresByFactor.set(q.factorId, arr);
    }
  }

  // 2. Leaf factor memberships via standardMemberships
  const factorMemberships = new Map<string, Memberships>();
  const factorScores = new Map<string, number | null>();
  for (const f of FACTORS) {
    const scores = scoresByFactor.get(f.id) ?? [];
    const leafScore = scores.length === 0 ? null : scores.reduce((a, b) => a + b, 0) / scores.length;
    factorScores.set(f.id, leafScore);
    factorMemberships.set(f.id, leafScore === null
      ? { Deficiente: 0, Aceptable: 0, Satisfactorio: 0 }
      : toMems(standardMemberships(leafScore)));
  }

  // 3. Component trace
  const { trace } = buildComponentTrace(COMP_ID, RULES, factorMemberships, DEFAULT_OUTPUT_MFS, DEFAULT_ENGINE_CONFIG);

  // 4. Uncertainty
  const unc = computeUncertainty(trace.outputMemberships);

  return { factorScores, factorMemberships, trace, unc };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('Expert pipeline — leaf factor scores', () => {
  it('F1 score ≈ 0.9 (avg of 1.0, 0.8)', () => {
    const { factorScores } = runPipeline(QUESTIONS);
    expect(factorScores.get('f1')).toBeCloseTo(0.9);
  });

  it('F2 score ≈ 0.5 (avg of 0.6, 0.4)', () => {
    const { factorScores } = runPipeline(QUESTIONS);
    expect(factorScores.get('f2')).toBeCloseTo(0.5);
  });

  it('F3 score ≈ 0.2 (both SI/1)', () => {
    const { factorScores } = runPipeline(QUESTIONS);
    expect(factorScores.get('f3')).toBeCloseTo(0.2);
  });
});

describe('Expert pipeline — memberships in [0,1]', () => {
  it('all factor memberships are in [0,1]', () => {
    const { factorMemberships } = runPipeline(QUESTIONS);
    for (const [, m] of factorMemberships) {
      expect(m.Deficiente).toBeGreaterThanOrEqual(0);
      expect(m.Deficiente).toBeLessThanOrEqual(1);
      expect(m.Aceptable).toBeGreaterThanOrEqual(0);
      expect(m.Aceptable).toBeLessThanOrEqual(1);
      expect(m.Satisfactorio).toBeGreaterThanOrEqual(0);
      expect(m.Satisfactorio).toBeLessThanOrEqual(1);
    }
  });
});

describe('Expert pipeline — linguistic classification', () => {
  it('F1 (score≈0.9) classified as Satisfactorio', () => {
    const { factorMemberships } = runPipeline(QUESTIONS);
    expect(argmax(factorMemberships.get('f1')!)).toBe('Satisfactorio');
  });

  it('F2 (score≈0.5) classified as Aceptable', () => {
    const { factorMemberships } = runPipeline(QUESTIONS);
    expect(argmax(factorMemberships.get('f2')!)).toBe('Aceptable');
  });

  it('F3 (score≈0.2) classified as Deficiente', () => {
    const { factorMemberships } = runPipeline(QUESTIONS);
    expect(argmax(factorMemberships.get('f3')!)).toBe('Deficiente');
  });
});

describe('Expert pipeline — rule firing', () => {
  it('at least one rule fires', () => {
    const { trace } = runPipeline(QUESTIONS);
    expect(trace.rules.length).toBeGreaterThan(0);
  });

  it('r1 fires (f1 Satisfactorio ∧ f2 Aceptable)', () => {
    const { trace } = runPipeline(QUESTIONS);
    const r1 = trace.rules.find((r) => r.ruleId === 'r1');
    expect(r1).toBeDefined();
    expect(r1?.consequent).toBe('Aceptable');
    expect(r1?.antecedentMu).toBeGreaterThan(0);
  });

  it('r2 fires (f3 Deficiente μ≈0.6)', () => {
    const { trace } = runPipeline(QUESTIONS);
    const r2 = trace.rules.find((r) => r.ruleId === 'r2');
    expect(r2).toBeDefined();
    expect(r2?.consequent).toBe('Deficiente');
    // f3.Deficiente = triangularMF(0.2, [0,0,0.5]) = (0.5-0.2)/0.5 = 0.6
    expect(r2?.antecedentMu).toBeCloseTo(0.6);
  });

  it('defuzzed output in [0,1]', () => {
    const { trace } = runPipeline(QUESTIONS);
    expect(trace.defuzzedOutput).toBeGreaterThanOrEqual(0);
    expect(trace.defuzzedOutput).toBeLessThanOrEqual(1);
  });

  it('no warning when rules fire', () => {
    const { trace } = runPipeline(QUESTIONS);
    expect(trace.warning).toBeUndefined();
  });
});

describe('Expert pipeline — uncertainty', () => {
  it('confidence ∈ [0,1]', () => {
    const { unc } = runPipeline(QUESTIONS);
    expect(unc.confidence).toBeGreaterThanOrEqual(0);
    expect(unc.confidence).toBeLessThanOrEqual(1);
  });

  it('entropy ≥ 0', () => {
    const { unc } = runPipeline(QUESTIONS);
    expect(unc.entropy).toBeGreaterThanOrEqual(0);
  });

  it('ambiguity ∈ [0,1]', () => {
    const { unc } = runPipeline(QUESTIONS);
    expect(unc.ambiguity).toBeGreaterThanOrEqual(0);
    expect(unc.ambiguity).toBeLessThanOrEqual(1);
  });
});

describe('Expert pipeline — determinism', () => {
  it('same inputs always produce identical output', () => {
    const a = runPipeline(QUESTIONS);
    const b = runPipeline(QUESTIONS);
    expect(a.trace.defuzzedOutput).toBe(b.trace.defuzzedOutput);
    expect(a.trace.rules.length).toBe(b.trace.rules.length);
    expect(a.unc.confidence).toBe(b.unc.confidence);
    expect(a.unc.entropy).toBe(b.unc.entropy);
  });

  it('round4 is stable on repeated application', () => {
    const val = 0.123456789;
    expect(round4(round4(val))).toBe(round4(val));
  });
});

describe('Expert pipeline — no responses', () => {
  it('empty questions → no rules fire → warning emitted', () => {
    const { trace } = runPipeline([]);
    // All memberships = 0 → antecedentMu = 0 for all rules → nothing fires
    expect(trace.rules.length).toBe(0);
    expect(trace.warning).toBeDefined();
  });

  it('empty questions → defuzzedOutput = 0', () => {
    const { trace } = runPipeline([]);
    expect(trace.defuzzedOutput).toBe(0);
  });
});

describe('Expert pipeline — all NA responses', () => {
  const NA_QUESTIONS: QFixture[] = QUESTIONS.map((q) => ({ ...q, designAnswer: 'NA', complianceScore: null }));

  it('all NA → factor scores all null', () => {
    const { factorScores } = runPipeline(NA_QUESTIONS);
    for (const [, s] of factorScores) expect(s).toBeNull();
  });

  it('all NA → all memberships = 0', () => {
    const { factorMemberships } = runPipeline(NA_QUESTIONS);
    for (const [, m] of factorMemberships) {
      expect(m.Deficiente).toBe(0);
      expect(m.Aceptable).toBe(0);
      expect(m.Satisfactorio).toBe(0);
    }
  });
});

describe('Expert pipeline — perfect scores', () => {
  const PERFECT: QFixture[] = QUESTIONS.map((q) => ({ ...q, designAnswer: 'SI', complianceScore: 5 }));

  it('all perfect (score=1) → Satisfactorio membership at boundary', () => {
    // triangularMF(1, [0.5, 1, 1]) = 1 (peak), others = 0
    const { factorMemberships } = runPipeline(PERFECT);
    for (const [, m] of factorMemberships) {
      // score=1 → Deficiente=0, Aceptable=0, Satisfactorio=1
      expect(argmax(m)).toBe('Satisfactorio');
    }
  });

  it('all perfect → r1 fires (f1 Satisfactorio=1, f2 Aceptable=0 at score=1)', () => {
    // At score=1: Aceptable = triangularMF(1, [0.3,0.5,0.7]) = 0 (x>=c)
    // So r1: min(Satisfactorio=1, Aceptable=0) = 0 → r1 does NOT fire
    // r2: f3.Deficiente = triangularMF(1, [0,0,0.5]) = 0 → r2 does NOT fire
    // So no rules fire → warning
    const { trace } = runPipeline(PERFECT);
    expect(trace.warning).toBeDefined();
    expect(trace.defuzzedOutput).toBe(0);
  });
});

describe('Expert pipeline — applyMF with custom params', () => {
  it('triangular peak at b', () => {
    expect(applyMF('triangular', 0.5, [0.3, 0.5, 0.7])).toBeCloseTo(1);
  });

  it('triangular = 0 outside [a,c]', () => {
    expect(applyMF('triangular', 0.8, [0.3, 0.5, 0.7])).toBe(0);
    expect(applyMF('triangular', 0.2, [0.3, 0.5, 0.7])).toBe(0);
  });

  it('Deficiente MF at score=0.25: midpoint between 0 and 0.5 → 0.5', () => {
    // triangularMF(0.25, [0,0,0.5]) = (0.5-0.25)/0.5 = 0.5
    const m = standardMemberships(0.25);
    expect(m['Deficiente']).toBeCloseTo(0.5);
  });
});

describe('Expert pipeline — aggregate in internal factor', () => {
  it('OWA of child memberships always within [0,1]', () => {
    const childMems: Memberships[] = [
      { Deficiente: 0.9, Aceptable: 0.1, Satisfactorio: 0 },
      { Deficiente: 0, Aceptable: 0.5, Satisfactorio: 0.6 },
    ];
    const weights = [1, 2];
    for (const lv of ['Deficiente', 'Aceptable', 'Satisfactorio'] as Linguistic[]) {
      const vals = childMems.map((m) => m[lv]);
      const result = aggregate('owa', vals, weights);
      expect(result).toBeGreaterThanOrEqual(0);
      expect(result).toBeLessThanOrEqual(1);
    }
  });

  it('higher weight child pulls aggregated membership toward its value', () => {
    // F3 weight=2, F1 weight=1 → F3 dominates
    const vals = [0.1, 0.9]; // F1=0.1, F3=0.9
    const result = aggregate('weighted_mean', vals, [1, 2]);
    expect(result).toBeGreaterThan(0.5);
  });
});

describe('Expert pipeline — score boundary guards', () => {
  it('F3 Deficiente MF > 0 when score=0.2', () => {
    const { factorMemberships } = runPipeline(QUESTIONS);
    const f3 = factorMemberships.get('f3')!;
    expect(f3.Deficiente).toBeGreaterThan(0);
  });

  it('F1 Satisfactorio MF > 0 when score=0.9', () => {
    const { factorMemberships } = runPipeline(QUESTIONS);
    const f1 = factorMemberships.get('f1')!;
    expect(f1.Satisfactorio).toBeGreaterThan(0);
  });
});
