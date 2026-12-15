import { describe, it, expect, beforeEach, vi } from 'vitest';
import { computeAppetiteComparison, residualScoreOf } from '../modules/appetite/appetite.comparison.js';
import { ObjectiveCategory } from '../generated/prisma/client.js';

describe('computeAppetiteComparison (función pura)', () => {
  it('compara por MÁXIMO 1-25, no por suma cruda', () => {
    // 3 riesgos OPERATIVO: residuales 6, 12, 9 → máx 12 (no 27)
    const rows = [
      { category: ObjectiveCategory.OPERATIVO, residualScore: 6, toleranceThreshold: 8 },
      { category: ObjectiveCategory.OPERATIVO, residualScore: 12, toleranceThreshold: 8 },
      { category: ObjectiveCategory.OPERATIVO, residualScore: 9, toleranceThreshold: 8 },
    ];
    const appetite = new Map([[ObjectiveCategory.OPERATIVO, 15]]);
    const [op] = computeAppetiteComparison(rows, appetite);
    expect(op!.maxResidualScore).toBe(12);          // máximo, no 27
    expect(op!.appetiteMaxExposureScore).toBe(15);
    expect(op!.withinAppetite).toBe(true);          // 12 <= 15
    expect(op!.totalRisks).toBe(3);
    expect(op!.countOverTolerance).toBe(2);          // 12 y 9 > 8
    expect(op!.pctOverTolerance).toBe(67);
  });

  it('withinAppetite = false cuando el máximo supera el apetito', () => {
    const rows = [{ category: ObjectiveCategory.ESTRATEGICO, residualScore: 20, toleranceThreshold: null }];
    const appetite = new Map([[ObjectiveCategory.ESTRATEGICO, 12]]);
    const [es] = computeAppetiteComparison(rows, appetite);
    expect(es!.withinAppetite).toBe(false);          // 20 > 12
    expect(es!.countOverTolerance).toBe(0);          // sin tolerancia → no cuenta
  });

  it('withinAppetite = null cuando no hay apetito para la categoría', () => {
    const rows = [{ category: ObjectiveCategory.REPORTE, residualScore: 10, toleranceThreshold: 9 }];
    const [rp] = computeAppetiteComparison(rows, new Map());
    expect(rp!.appetiteMaxExposureScore).toBeNull();
    expect(rp!.withinAppetite).toBeNull();
  });

  it('descarta filas sin categoría (riesgo sin objetivo)', () => {
    const rows = [
      { category: null, residualScore: 25, toleranceThreshold: null },
      { category: ObjectiveCategory.OPERATIVO, residualScore: 4, toleranceThreshold: 9 },
    ];
    const result = computeAppetiteComparison(rows, new Map([[ObjectiveCategory.OPERATIVO, 9]]));
    expect(result).toHaveLength(1);
    expect(result[0]!.category).toBe(ObjectiveCategory.OPERATIVO);
  });

  it('residualScoreOf usa inherente si no hay residual', () => {
    expect(residualScoreOf({ probability: 5, impact: 5, residualProbability: null, residualImpact: null })).toBe(25);
    expect(residualScoreOf({ probability: 5, impact: 5, residualProbability: 2, residualImpact: 3 })).toBe(6);
  });
});

vi.mock('../config/prisma.js', () => ({
  prisma: {
    auditProject: { findFirst: vi.fn(), findMany: vi.fn() },
    client: { findFirst: vi.fn() },
    risk: { findMany: vi.fn() },
    riskAppetite: { findMany: vi.fn() },
  },
}));

import { AppetiteService } from '../modules/appetite/appetite.service.js';
import { prisma } from '../config/prisma.js';

describe('AppetiteService — portfolio y comparison', () => {
  let service: AppetiteService;
  beforeEach(() => {
    vi.clearAllMocks();
    service = new AppetiteService();
  });

  describe('computeProjectPortfolio (operativo, nivel proyecto)', () => {
    it('agrupa por categoría y compara máx residual vs apetito del cliente', async () => {
      vi.mocked(prisma.auditProject.findFirst).mockResolvedValue({ id: 'p1', clientId: 'c1' } as never);
      vi.mocked(prisma.risk.findMany).mockResolvedValue([
        { probability: 4, impact: 4, residualProbability: 3, residualImpact: 4, objective: { category: 'OPERATIVO', toleranceThreshold: 9 } },   // 12
        { probability: 5, impact: 5, residualProbability: null, residualImpact: null, objective: { category: 'OPERATIVO', toleranceThreshold: 9 } }, // 25 (inherente)
        { probability: 2, impact: 2, residualProbability: 1, residualImpact: 2, objective: { category: 'CUMPLIMIENTO', toleranceThreshold: 6 } },  // 2
      ] as never);
      vi.mocked(prisma.riskAppetite.findMany).mockResolvedValue([
        { category: 'OPERATIVO', maxExposureScore: 16 },
      ] as never);

      const byCat = await service.computeProjectPortfolio('p1');
      const op = byCat.find((c) => c.category === 'OPERATIVO')!;
      expect(op.maxResidualScore).toBe(25);      // máx(12,25)
      expect(op.withinAppetite).toBe(false);     // 25 > 16
      const cu = byCat.find((c) => c.category === 'CUMPLIMIENTO')!;
      expect(cu.appetiteMaxExposureScore).toBeNull(); // sin apetito definido
      expect(cu.withinAppetite).toBeNull();
    });

    it('un riesgo cuyo objetivo está soft-deleted NO contribuye su categoría', async () => {
      vi.mocked(prisma.auditProject.findFirst).mockResolvedValue({ id: 'p1', clientId: 'c1' } as never);
      vi.mocked(prisma.risk.findMany).mockResolvedValue([
        // objetivo OPERATIVO soft-deleted → se trata como sin objetivo
        { probability: 5, impact: 5, residualProbability: 4, residualImpact: 4, objective: { category: 'OPERATIVO', toleranceThreshold: 9, deletedAt: new Date() } },
        // objetivo REPORTE activo → sí contribuye
        { probability: 3, impact: 3, residualProbability: 2, residualImpact: 2, objective: { category: 'REPORTE', toleranceThreshold: 9, deletedAt: null } },
      ] as never);
      vi.mocked(prisma.riskAppetite.findMany).mockResolvedValue([
        { category: 'OPERATIVO', maxExposureScore: 10 },
        { category: 'REPORTE', maxExposureScore: 10 },
      ] as never);

      const byCat = await service.computeProjectPortfolio('p1');
      expect(byCat.find((c) => c.category === 'OPERATIVO')).toBeUndefined(); // excluido (objetivo borrado)
      const rp = byCat.find((c) => c.category === 'REPORTE')!;
      expect(rp.maxResidualScore).toBe(4); // solo el riesgo con objetivo activo
    });
  });

  describe('computeClientComparison (informativo, anti-doble-conteo)', () => {
    it('excluye proyectos CERRADO y marca solapamiento de periodos', async () => {
      vi.mocked(prisma.client.findFirst).mockResolvedValue({ id: 'c1' } as never);
      // Solo proyectos activos llegan (el where filtra status != CERRADO); simulamos dos que solapan
      vi.mocked(prisma.auditProject.findMany).mockResolvedValue([
        { id: 'pa', name: 'A', evaluationPeriodStart: new Date('2025-01-01'), evaluationPeriodEnd: new Date('2025-12-31') },
        { id: 'pb', name: 'B', evaluationPeriodStart: new Date('2025-06-01'), evaluationPeriodEnd: new Date('2026-05-31') },
      ] as never);
      vi.mocked(prisma.riskAppetite.findMany).mockResolvedValue([{ category: 'OPERATIVO', maxExposureScore: 20 }] as never);
      // ambos proyectos con un riesgo OPERATIVO
      vi.mocked(prisma.risk.findMany)
        .mockResolvedValueOnce([{ probability: 3, impact: 3, residualProbability: 3, residualImpact: 3, objective: { category: 'OPERATIVO', toleranceThreshold: 9 } }] as never) // pa: 9
        .mockResolvedValueOnce([{ probability: 4, impact: 4, residualProbability: 4, residualImpact: 3, objective: { category: 'OPERATIVO', toleranceThreshold: 9 } }] as never); // pb: 12

      const res = await service.computeClientComparison('c1');
      const op = res.byCategory.find((c) => c.category === 'OPERATIVO')!;
      expect(op.maxResidualScore).toBe(12);      // máx(9,12) — NO suma (21)
      expect(op.withinAppetite).toBe(true);      // 12 <= 20
      expect(op.solapamiento).toBe(true);        // periodos 2025 y 2025-06→2026-05 se cruzan
      expect(op.projects).toBe(2);
      expect(res.breakdown).toHaveLength(2);     // cada Risk/proyecto una vez
    });

    it('sin solapamiento cuando los periodos no se cruzan', async () => {
      vi.mocked(prisma.client.findFirst).mockResolvedValue({ id: 'c1' } as never);
      vi.mocked(prisma.auditProject.findMany).mockResolvedValue([
        { id: 'pa', name: 'A', evaluationPeriodStart: new Date('2024-01-01'), evaluationPeriodEnd: new Date('2024-12-31') },
        { id: 'pb', name: 'B', evaluationPeriodStart: new Date('2025-01-01'), evaluationPeriodEnd: new Date('2025-12-31') },
      ] as never);
      vi.mocked(prisma.riskAppetite.findMany).mockResolvedValue([] as never);
      vi.mocked(prisma.risk.findMany)
        .mockResolvedValueOnce([{ probability: 3, impact: 3, residualProbability: null, residualImpact: null, objective: { category: 'REPORTE', toleranceThreshold: null } }] as never)
        .mockResolvedValueOnce([{ probability: 2, impact: 2, residualProbability: null, residualImpact: null, objective: { category: 'REPORTE', toleranceThreshold: null } }] as never);

      const res = await service.computeClientComparison('c1');
      const rp = res.byCategory.find((c) => c.category === 'REPORTE')!;
      expect(rp.solapamiento).toBe(false);
    });
  });
});
