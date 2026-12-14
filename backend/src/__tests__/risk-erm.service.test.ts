import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../config/prisma.js', () => {
  const prisma: Record<string, unknown> = {
    auditProject: { findFirst: vi.fn() },
    cosoComponent: { findUnique: vi.fn() },
    controlDeficiency: { findFirst: vi.fn() },
    objective: { findFirst: vi.fn() },
    riskEvent: { findFirst: vi.fn() },
    riskAppetite: { findMany: vi.fn() },
    user: { findUnique: vi.fn() },
    risk: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    $executeRaw: vi.fn(),
  };
  prisma.$transaction = vi.fn((fn: (tx: unknown) => unknown) => fn(prisma));
  return { prisma };
});

vi.mock('../shared/utils/audit.js', () => ({ writeAuditLog: vi.fn() }));
vi.mock('../shared/utils/access.js', () => ({ assertProjectAccess: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../websocket/socket.js', () => ({ getIO: vi.fn(() => ({ to: () => ({ emit: vi.fn() }) })) }));
vi.mock('../modules/notifications/notification.service.js', () => ({
  notificationService: { createForUser: vi.fn().mockResolvedValue({ id: 'n-1' }) },
}));

import { RiskService } from '../modules/risks/risk.service.js';
import { UpdateRiskDto } from '../modules/risks/risk.dto.js';
import { prisma } from '../config/prisma.js';
import { writeAuditLog } from '../shared/utils/audit.js';

const USER = 'user-1';
const PROJECT = 'proj-1';

describe('RiskService — capa COSO ERM (Sprint 3)', () => {
  let service: RiskService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new RiskService();
  });

  describe('createRisk — línea base inherente', () => {
    it('setea inherentProbability/inherentImpact = P×I al crear', async () => {
      vi.mocked(prisma.auditProject.findFirst).mockResolvedValue({ id: PROJECT } as never);
      vi.mocked(prisma.cosoComponent.findUnique).mockResolvedValue({ id: 'comp-1' } as never);
      vi.mocked(prisma.risk.create).mockResolvedValue({ id: 'risk-1' } as never);

      await service.createRisk(
        { projectId: PROJECT, componentId: 'comp-1', description: 'Riesgo de prueba', probability: 2, impact: 3 },
        USER,
      );

      const arg = vi.mocked(prisma.risk.create).mock.calls[0]![0] as { data: { inherentProbability: number; inherentImpact: number } };
      expect(arg.data.inherentProbability).toBe(2);
      expect(arg.data.inherentImpact).toBe(3);
    });
  });

  describe('updateRisk — residual + inmutabilidad de inherente', () => {
    const baseRisk = {
      id: 'risk-1', projectId: PROJECT, componentId: 'comp-1', description: 'D',
      probability: 4, impact: 4, riskLevel: 'ALTO', nature: 'INHERENTE', category: null,
      responsibleUserId: null, status: 'ABIERTO', origin: 'MANUAL', sourceDeficiencyId: null,
      inherentProbability: 4, inherentImpact: 4, residualProbability: null, residualImpact: null,
      residualLevel: null, responseStrategy: null, objectiveId: null, riskEventId: null, version: 1,
    };

    it('recomputa residualLevel con computeRiskLevel cuando llegan ambos residuales', async () => {
      vi.mocked(prisma.risk.findFirst).mockResolvedValue(baseRisk as never);
      vi.mocked(prisma.risk.updateMany).mockResolvedValue({ count: 1 } as never);
      vi.mocked(prisma.risk.findUnique).mockResolvedValue({ id: 'risk-1' } as never);

      // residual 2×3 = 6 → MEDIO
      await service.updateRisk('risk-1', { residualProbability: 2, residualImpact: 3, expectedVersion: 1 }, USER);

      const arg = (vi.mocked(prisma.risk.updateMany).mock.calls[0]![0] as { data: { residualLevel?: string; residualProbability?: number } }).data;
      expect(arg.residualProbability).toBe(2);
      expect(arg.residualLevel).toBe('MEDIO');
    });

    it('NO re-sincroniza inherent* al editar probability/impact (inmutable)', async () => {
      vi.mocked(prisma.risk.findFirst).mockResolvedValue(baseRisk as never);
      vi.mocked(prisma.risk.updateMany).mockResolvedValue({ count: 1 } as never);
      vi.mocked(prisma.risk.findUnique).mockResolvedValue({ id: 'risk-1' } as never);

      await service.updateRisk('risk-1', { probability: 1, impact: 1, expectedVersion: 1 }, USER);

      const arg = (vi.mocked(prisma.risk.updateMany).mock.calls[0]![0] as { data: Record<string, unknown> }).data;
      expect(arg).not.toHaveProperty('inherentProbability');
      expect(arg).not.toHaveProperty('inherentImpact');
      // probability/impact sí cambian (inherente vigente), riskLevel recomputado
      expect(arg.probability).toBe(1);
      expect(arg.riskLevel).toBe('BAJO');
    });

    it('lanza 409 STALE_VERSION cuando expectedVersion no coincide', async () => {
      vi.mocked(prisma.risk.findFirst).mockResolvedValue(baseRisk as never);
      await expect(
        service.updateRisk('risk-1', { responseStrategy: 'REDUCIR', expectedVersion: 99 }, USER),
      ).rejects.toMatchObject({ statusCode: 409, code: 'STALE_VERSION' });
      expect(prisma.risk.updateMany).not.toHaveBeenCalled();
    });

    it('rechaza objetivo de otro proyecto', async () => {
      vi.mocked(prisma.risk.findFirst).mockResolvedValue(baseRisk as never);
      vi.mocked(prisma.objective.findFirst).mockResolvedValue({ id: 'obj-x', projectId: 'otro' } as never);
      await expect(
        service.updateRisk('risk-1', { objectiveId: 'obj-x', expectedVersion: 1 }, USER),
      ).rejects.toThrow(/no pertenece al proyecto/);
    });

    it('rechaza evento de otro proyecto', async () => {
      vi.mocked(prisma.risk.findFirst).mockResolvedValue(baseRisk as never);
      vi.mocked(prisma.riskEvent.findFirst).mockResolvedValue({ id: 'ev-x', projectId: 'otro' } as never);
      await expect(
        service.updateRisk('risk-1', { riskEventId: 'ev-x', expectedVersion: 1 }, USER),
      ).rejects.toThrow(/no pertenece al proyecto/);
    });
  });

  describe('rebaselineInherent', () => {
    const baseRisk = {
      id: 'risk-1', projectId: PROJECT, probability: 3, impact: 5,
      inherentProbability: 1, inherentImpact: 1, version: 2,
    };

    it('setea inherent* = P×I actual + AuditLog', async () => {
      vi.mocked(prisma.risk.findFirst).mockResolvedValue(baseRisk as never);
      vi.mocked(prisma.risk.updateMany).mockResolvedValue({ count: 1 } as never);
      vi.mocked(prisma.risk.findUnique).mockResolvedValue({ id: 'risk-1' } as never);

      await service.rebaselineInherent('risk-1', { expectedVersion: 2 }, USER);

      const arg = (vi.mocked(prisma.risk.updateMany).mock.calls[0]![0] as { data: { inherentProbability: number; inherentImpact: number } }).data;
      expect(arg.inherentProbability).toBe(3);
      expect(arg.inherentImpact).toBe(5);
      expect(writeAuditLog).toHaveBeenCalledTimes(1);
      const log = vi.mocked(writeAuditLog).mock.calls[0]![0] as { entityType: string; action: string };
      expect(log.entityType).toBe('Risk');
    });

    it('lanza 409 cuando expectedVersion no coincide', async () => {
      vi.mocked(prisma.risk.findFirst).mockResolvedValue(baseRisk as never);
      await expect(
        service.rebaselineInherent('risk-1', { expectedVersion: 0 }, USER),
      ).rejects.toMatchObject({ statusCode: 409, code: 'STALE_VERSION' });
      expect(prisma.risk.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('getExposure — por riesgo', () => {
    it('withinTolerance = residualScore <= toleranceThreshold del objetivo', async () => {
      vi.mocked(prisma.risk.findFirst).mockResolvedValue({
        id: 'risk-1', projectId: PROJECT, probability: 4, impact: 4,
        residualProbability: 2, residualImpact: 3, objectiveId: 'obj-1',
      } as never);
      vi.mocked(prisma.objective.findFirst).mockResolvedValue({ toleranceThreshold: 9 } as never);

      const exp = await service.getExposure('risk-1', USER, 'ADMIN');
      expect(exp.inherentScore).toBe(16);
      expect(exp.residualScore).toBe(6); // 2×3
      expect(exp.toleranceThreshold).toBe(9);
      expect(exp.withinTolerance).toBe(true);
    });

    it('withinTolerance = null cuando no hay objetivo/tolerancia; residual usa inherente si no hay residual', async () => {
      vi.mocked(prisma.risk.findFirst).mockResolvedValue({
        id: 'risk-2', projectId: PROJECT, probability: 5, impact: 5,
        residualProbability: null, residualImpact: null, objectiveId: null,
      } as never);

      const exp = await service.getExposure('risk-2', USER, 'ADMIN');
      expect(exp.residualScore).toBe(25); // sin residual → usa inherente 5×5
      expect(exp.toleranceThreshold).toBeNull();
      expect(exp.withinTolerance).toBeNull();
    });

    it('withinTolerance = false cuando residual supera la tolerancia', async () => {
      vi.mocked(prisma.risk.findFirst).mockResolvedValue({
        id: 'risk-3', projectId: PROJECT, probability: 5, impact: 5,
        residualProbability: 4, residualImpact: 4, objectiveId: 'obj-2',
      } as never);
      vi.mocked(prisma.objective.findFirst).mockResolvedValue({ toleranceThreshold: 9 } as never);

      const exp = await service.getExposure('risk-3', USER, 'ADMIN');
      expect(exp.residualScore).toBe(16);
      expect(exp.withinTolerance).toBe(false);
    });

    it('incluye campos de apetito por categoría (reusa appetite.service)', async () => {
      // Riesgo con objetivo categoría OPERATIVO, residual 2×3=6
      vi.mocked(prisma.risk.findFirst).mockResolvedValue({
        id: 'risk-4', projectId: PROJECT, probability: 4, impact: 4,
        residualProbability: 2, residualImpact: 3, objectiveId: 'obj-op',
      } as never);
      vi.mocked(prisma.objective.findFirst).mockResolvedValue({ toleranceThreshold: 9, category: 'OPERATIVO' } as never);
      // computeProjectPortfolio: proyecto → cliente, riesgos del proyecto, apetito
      vi.mocked(prisma.auditProject.findFirst).mockResolvedValue({ id: PROJECT, clientId: 'client-1' } as never);
      vi.mocked(prisma.risk.findMany).mockResolvedValue([
        { probability: 4, impact: 4, residualProbability: 2, residualImpact: 3, objective: { category: 'OPERATIVO', toleranceThreshold: 9 } },
      ] as never);
      vi.mocked(prisma.riskAppetite.findMany).mockResolvedValue([
        { category: 'OPERATIVO', maxExposureScore: 12 },
      ] as never);

      const exp = await service.getExposure('risk-4', USER, 'ADMIN');
      expect(exp.categoryMaxResidualScore).toBe(6);     // máx residual de la categoría
      expect(exp.appetiteMaxExposureScore).toBe(12);
      expect(exp.withinAppetite).toBe(true);            // 6 <= 12
    });
  });

  describe('optimistic locking atómico (TOCTOU)', () => {
    const baseRisk = {
      id: 'risk-1', projectId: PROJECT, componentId: 'comp-1', description: 'D',
      probability: 2, impact: 2, riskLevel: 'BAJO', status: 'ABIERTO', version: 5,
      residualProbability: null, residualImpact: null,
    };

    it('el UPDATE lleva la versión esperada en el WHERE e incrementa version', async () => {
      vi.mocked(prisma.risk.findFirst).mockResolvedValue(baseRisk as never);
      vi.mocked(prisma.risk.updateMany).mockResolvedValue({ count: 1 } as never);
      vi.mocked(prisma.risk.findUnique).mockResolvedValue({ id: 'risk-1', version: 6 } as never);

      const out = await service.updateRisk('risk-1', { status: 'CERRADO', expectedVersion: 5 }, USER);

      expect(prisma.risk.updateMany).toHaveBeenCalledWith({
        where: { id: 'risk-1', version: 5, deletedAt: null },
        data: { status: 'CERRADO', version: { increment: 1 } },
      });
      expect(out).toEqual({ id: 'risk-1', version: 6 });
      const log = vi.mocked(writeAuditLog).mock.calls[0]![0] as { previousValues: { status: string } };
      expect(log.previousValues.status).toBe('ABIERTO');
    });

    it('dos PUT concurrentes con la misma versión: el segundo (count 0) → 409 STALE_VERSION', async () => {
      vi.mocked(prisma.risk.findFirst).mockResolvedValue(baseRisk as never);
      vi.mocked(prisma.risk.updateMany)
        .mockResolvedValueOnce({ count: 1 } as never)
        .mockResolvedValueOnce({ count: 0 } as never);
      vi.mocked(prisma.risk.findUnique).mockResolvedValue({ id: 'risk-1', version: 6 } as never);

      const results = await Promise.allSettled([
        service.updateRisk('risk-1', { status: 'CERRADO', expectedVersion: 5 }, USER),
        service.updateRisk('risk-1', { status: 'EN_MITIGACION', expectedVersion: 5 }, USER),
      ]);

      expect(results[0]!.status).toBe('fulfilled');
      expect(results[1]!.status).toBe('rejected');
      expect((results[1] as PromiseRejectedResult).reason).toMatchObject({ statusCode: 409, code: 'STALE_VERSION' });
      expect(writeAuditLog).toHaveBeenCalledTimes(1);
    });
  });

  describe('createRisk derivado de deficiencia', () => {
    beforeEach(() => {
      vi.mocked(prisma.auditProject.findFirst).mockResolvedValue({ id: PROJECT } as never);
      vi.mocked(prisma.cosoComponent.findUnique).mockResolvedValue({ id: 'comp-1' } as never);
    });
    const dto = {
      projectId: PROJECT, componentId: 'comp-1', description: 'Riesgo derivado',
      probability: 3, impact: 4, sourceDeficiencyId: 'def-1',
    };

    it('rechaza deficiencia de OTRO proyecto', async () => {
      vi.mocked(prisma.controlDeficiency.findFirst).mockResolvedValue({
        id: 'def-1', componentId: 'comp-1', instance: { projectId: 'otro-proyecto' },
      } as never);
      await expect(service.createRisk(dto, USER)).rejects.toMatchObject({ statusCode: 400 });
      expect(prisma.risk.create).not.toHaveBeenCalled();
    });

    it('serializa con advisory lock y devuelve 409 si ya existe un derivado', async () => {
      vi.mocked(prisma.controlDeficiency.findFirst).mockResolvedValue({
        id: 'def-1', componentId: 'comp-1', instance: { projectId: PROJECT },
      } as never);
      vi.mocked(prisma.risk.findFirst).mockResolvedValue({ id: 'ya-existe' } as never);
      await expect(service.createRisk(dto, USER)).rejects.toMatchObject({ statusCode: 409 });
      expect(prisma.$executeRaw).toHaveBeenCalled();
      expect(prisma.risk.create).not.toHaveBeenCalled();
    });

    it('P2002 (índice único) se traduce a 409, no 500', async () => {
      vi.mocked(prisma.controlDeficiency.findFirst).mockResolvedValue({
        id: 'def-1', componentId: 'comp-1', instance: { projectId: PROJECT },
      } as never);
      vi.mocked(prisma.risk.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.risk.create).mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' }));
      await expect(service.createRisk(dto, USER)).rejects.toMatchObject({ statusCode: 409 });
    });

    it('crea con origin DERIVADO_DEFICIENCIA y audita dentro de la transacción', async () => {
      vi.mocked(prisma.controlDeficiency.findFirst).mockResolvedValue({
        id: 'def-1', componentId: 'comp-1', instance: { projectId: PROJECT },
      } as never);
      vi.mocked(prisma.risk.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.risk.create).mockResolvedValue({ id: 'risk-9' } as never);
      await service.createRisk(dto, USER);
      const arg = vi.mocked(prisma.risk.create).mock.calls[0]![0] as { data: { origin: string; sourceDeficiencyId: string } };
      expect(arg.data.origin).toBe('DERIVADO_DEFICIENCIA');
      expect(arg.data.sourceDeficiencyId).toBe('def-1');
      expect(vi.mocked(writeAuditLog).mock.calls[0]![1]).toEqual(expect.objectContaining({ tx: expect.anything() }));
    });
  });

  describe('UpdateRiskDto', () => {
    it('expectedVersion es obligatorio', () => {
      const r = UpdateRiskDto.safeParse({ description: 'Descripción nueva' });
      expect(r.success).toBe(false);
      expect(r.error?.issues.some((i) => i.path[0] === 'expectedVersion')).toBe(true);
    });
  });
});
