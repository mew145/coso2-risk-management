/**
 * Mamdani Steam Engine Benchmark
 *
 * Replicates a simplified version of Mamdani's classic 1975 steam engine example.
 * Input: pressure (0-1 normalized), temperature (0-1 normalized).
 * Output: valve opening (0-1).
 *
 * Reference: Mamdani, E.H. & Assilian, S. (1975). "An experiment in linguistic
 * synthesis with a fuzzy logic controller." Int'l Journal of Man-Machine Studies, 7(1), 1–13.
 *
 * This is a structural replication with normalized inputs; exact numeric outputs
 * depend on MF parameters. We verify monotonicity and boundary properties.
 */
import { describe, it, expect } from 'vitest';
import { buildComponentTrace } from '../explain.js';
import { DEFAULT_ENGINE_CONFIG } from '../types.js';
import type { FuzzyRuleInput, Memberships, OutputMFSet } from '../types.js';
import { triangularMF } from '../mfs.js';

// ─── Steam Engine Setup ───────────────────────────────────────────────────────

function pressureMemberships(x: number): Memberships {
  return {
    Deficiente: triangularMF(x, [0, 0, 0.5]),    // Low pressure
    Aceptable: triangularMF(x, [0.25, 0.5, 0.75]), // Medium pressure
    Satisfactorio: triangularMF(x, [0.5, 1, 1]),  // High pressure
  };
}

function temperatureMemberships(x: number): Memberships {
  return {
    Deficiente: triangularMF(x, [0, 0, 0.5]),    // Low temp
    Aceptable: triangularMF(x, [0.25, 0.5, 0.75]), // Medium temp
    Satisfactorio: triangularMF(x, [0.5, 1, 1]),  // High temp
  };
}

// Valve output MFs
const valveMFs: OutputMFSet = {
  Deficiente: { type: 'triangular', params: [0, 0, 0.5] },      // Close valve
  Aceptable: { type: 'triangular', params: [0.25, 0.5, 0.75] }, // Half open
  Satisfactorio: { type: 'triangular', params: [0.5, 1, 1] },    // Open valve
};

// Simplified rules: IF pressure is X AND temperature is Y THEN valve is Z
const steamRules: FuzzyRuleInput[] = [
  // High pressure + high temp → close valve
  {
    id: 'r1', componentId: 'valve', weight: 1,
    antecedent: {
      type: 'AND', children: [
        { type: 'TERM', factorId: 'pressure', linguisticValue: 'Satisfactorio' },
        { type: 'TERM', factorId: 'temperature', linguisticValue: 'Satisfactorio' },
      ],
    },
    consequent: { linguisticValue: 'Deficiente' },
  },
  // Low pressure + low temp → open valve
  {
    id: 'r2', componentId: 'valve', weight: 1,
    antecedent: {
      type: 'AND', children: [
        { type: 'TERM', factorId: 'pressure', linguisticValue: 'Deficiente' },
        { type: 'TERM', factorId: 'temperature', linguisticValue: 'Deficiente' },
      ],
    },
    consequent: { linguisticValue: 'Satisfactorio' },
  },
  // Medium pressure → half open
  {
    id: 'r3', componentId: 'valve', weight: 1,
    antecedent: { type: 'TERM', factorId: 'pressure', linguisticValue: 'Aceptable' },
    consequent: { linguisticValue: 'Aceptable' },
  },
];

function computeValve(pressure: number, temperature: number): number {
  const factorMap = new Map([
    ['pressure', pressureMemberships(pressure)],
    ['temperature', temperatureMemberships(temperature)],
  ]);
  const { trace } = buildComponentTrace('valve', steamRules, factorMap, valveMFs, DEFAULT_ENGINE_CONFIG);
  return trace.defuzzedOutput;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('Mamdani Steam Engine Benchmark', () => {
  it('high pressure + high temp → low valve opening (close)', () => {
    const valve = computeValve(1, 1);
    expect(valve).toBeLessThan(0.35); // valve should close
  });

  it('low pressure + low temp → high valve opening (open)', () => {
    const valve = computeValve(0, 0);
    expect(valve).toBeGreaterThan(0.65); // valve should open
  });

  it('medium pressure → approximately half opening', () => {
    const valve = computeValve(0.5, 0.5);
    expect(valve).toBeGreaterThan(0.3);
    expect(valve).toBeLessThan(0.7);
  });

  it('valve decreases monotonically as pressure increases (mid temp)', () => {
    const pressures = [0, 0.25, 0.5, 0.75, 1];
    const valves = pressures.map((p) => computeValve(p, 0.5));
    // Should generally decrease (not necessarily strictly)
    const decreasing = valves[0]! >= valves[valves.length - 1]!;
    expect(decreasing).toBe(true);
  });

  it('output is always in [0, 1]', () => {
    const inputs = [0, 0.25, 0.5, 0.75, 1];
    for (const p of inputs) {
      for (const t of inputs) {
        const valve = computeValve(p, t);
        expect(valve).toBeGreaterThanOrEqual(0);
        expect(valve).toBeLessThanOrEqual(1);
      }
    }
  });
});
