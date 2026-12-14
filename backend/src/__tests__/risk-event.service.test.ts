import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../config/prisma.js', () => {
  const prisma: Record<string, unknown> = {
    auditProject: { findFirst: vi.fn() },
    objective: { findFirst: vi.fn() },
    riskEvent: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    risk: { updateMany: vi.fn() },
  };
  prisma.$transaction = vi.fn((arg: unknown) =>
    typeof arg === 'function' ? (arg as (tx: unknown) => unknown)(prisma) : Promise.all(arg as Promise<unknown>[]),
  );
  return { prisma };
});

vi.mock('../shared/utils/audit.js', () => ({ writeAuditLog: vi.fn() }));

import { RiskEventService } from '../modules/risk-events/risk-event.service.js';
import { prisma } from '../config/prisma.js';
import { writeAuditLog } from '../shared/utils/audit.js';
import { EventType } from '../generated/prisma/client.js';

const USER = 'user-1';
const PROJECT = 'proj-1';

describe('RiskEventService', () => {
  let service: RiskEventService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new RiskEventService();
  });

  describe('createRiskEvent', () => {
    it('crea evento con AuditLog cuando el proyecto existe (sin objetivo)', async () => {
      vi.mocked(prisma.auditProject.findFirst).mockResolvedValue({ id: PROJECT } as never);
      vi.mocked(prisma.riskEvent.create).mockResolvedValue({ id: 'ev-1' } as never);

      await service.createRiskEvent(
        { projectId: PROJECT, title: 'Fuga de información', type: EventType.AMENAZA },
        USER,
        '1.2.3.4',
      );

      expect(prisma.riskEvent.create).toHaveBeenCalledTimes(1);
      expect(writeAuditLog).toHaveBeenCalledTimes(1);
      const log = vi.mocked(writeAuditLog).mock.calls[0]![0] as { entityType: string; action: string };
      expect(log.entityType).toBe('RiskEvent');
      expect(log.action).toBe('CREATE');
    });

    it('acepta un objetivo del mismo proyecto', async () => {
      vi.mocked(prisma.auditProject.findFirst).mockResolvedValue({ id: PROJECT } as never);
      vi.mocked(prisma.objective.findFirst).mockResolvedValue({ id: 'obj-1', projectId: PROJECT } as never);
      vi.mocked(prisma.riskEvent.create).mockResolvedValue({ id: 'ev-2' } as never);

      await service.createRiskEvent(
        { projectId: PROJECT, title: 'Oportunidad de mercado', type: EventType.OPORTUNIDAD, objectiveId: 'obj-1' },
        USER,
      );
      expect(prisma.riskEvent.create).toHaveBeenCalledTimes(1);
    });

    it('rechaza objetivo que pertenece a otro proyecto', async () => {
      vi.mocked(prisma.auditProject.findFirst).mockResolvedValue({ id: PROJECT } as never);
      vi.mocked(prisma.objective.findFirst).mockResolvedValue({ id: 'obj-x', projectId: 'otro-proyecto' } as never);

      await expect(
        service.createRiskEvent(
          { projectId: PROJECT, title: 'X', type: EventType.AMENAZA, objectiveId: 'obj-x' },
          USER,
        ),
      ).rejects.toThrow(/no pertenece al proyecto/);
      expect(prisma.riskEvent.create).not.toHaveBeenCalled();
    });

    it('rechaza con notFound cuando el proyecto no existe', async () => {
      vi.mocked(prisma.auditProject.findFirst).mockResolvedValue(null);
      await expect(
        service.createRiskEvent({ projectId: 'missing', title: 'X', type: EventType.AMENAZA }, USER),
      ).rejects.toThrow(/Proyecto no encontrado/);
    });
  });

  describe('updateRiskEvent — optimistic locking', () => {
    const baseEvent = {
      id: 'ev-1', projectId: PROJECT, objectiveId: null, componentId: null,
      title: 'T', description: null, type: EventType.AMENAZA, source: null,
      status: 'ABIERTO', version: 2, createdAt: new Date(), updatedAt: new Date(),
    };

    it('lanza 409 STALE_VERSION cuando expectedVersion no coincide', async () => {
      vi.mocked(prisma.riskEvent.findFirst).mockResolvedValue(baseEvent as never);
      await expect(
        service.updateRiskEvent('ev-1', { title: 'Nuevo', expectedVersion: 0 }, USER),
      ).rejects.toMatchObject({ statusCode: 409, code: 'STALE_VERSION' });
      expect(prisma.riskEvent.updateMany).not.toHaveBeenCalled();
    });

    it('UPDATE condicional por versión + AuditLog cuando expectedVersion coincide', async () => {
      vi.mocked(prisma.riskEvent.findFirst).mockResolvedValue(baseEvent as never);
      vi.mocked(prisma.riskEvent.updateMany).mockResolvedValue({ count: 1 } as never);

      await service.updateRiskEvent('ev-1', { title: 'Título nuevo', expectedVersion: 2 }, USER);

      expect(prisma.riskEvent.updateMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 'ev-1', version: 2, deletedAt: null },
      }));
      expect(writeAuditLog).toHaveBeenCalledTimes(1);
    });

    it('carrera concurrente: updateMany count 0 → 409 STALE_VERSION', async () => {
      vi.mocked(prisma.riskEvent.findFirst).mockResolvedValue(baseEvent as never);
      vi.mocked(prisma.riskEvent.updateMany).mockResolvedValue({ count: 0 } as never);
      await expect(
        service.updateRiskEvent('ev-1', { title: 'Perdedor', expectedVersion: 2 }, USER),
      ).rejects.toMatchObject({ statusCode: 409, code: 'STALE_VERSION' });
      expect(writeAuditLog).not.toHaveBeenCalled();
    });

    it('valida objetivo↔proyecto al reasignar', async () => {
      vi.mocked(prisma.riskEvent.findFirst).mockResolvedValue(baseEvent as never);
      vi.mocked(prisma.objective.findFirst).mockResolvedValue({ id: 'obj-y', projectId: 'otro' } as never);
      await expect(
        service.updateRiskEvent('ev-1', { objectiveId: 'obj-y', expectedVersion: 2 }, USER),
      ).rejects.toThrow(/no pertenece al proyecto/);
    });

    it('rechaza con notFound cuando el evento no existe', async () => {
      vi.mocked(prisma.riskEvent.findFirst).mockResolvedValue(null);
      await expect(service.updateRiskEvent('missing', { title: 'X', expectedVersion: 0 }, USER)).rejects.toThrow(/no encontrado/);
    });
  });

  describe('deleteRiskEvent', () => {
    it('soft delete + limpia FK riskEventId en risks + AuditLog', async () => {
      vi.mocked(prisma.riskEvent.findFirst).mockResolvedValue({
        id: 'ev-1', title: 'T', type: EventType.AMENAZA,
      } as never);
      vi.mocked(prisma.riskEvent.update).mockResolvedValue({ id: 'ev-1' } as never);
      vi.mocked(prisma.risk.updateMany).mockResolvedValue({ count: 3 } as never);

      await service.deleteRiskEvent('ev-1', USER);

      expect(prisma.riskEvent.update).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 'ev-1' },
        data: expect.objectContaining({ deletedAt: expect.any(Date) }),
      }));
      expect(prisma.risk.updateMany).toHaveBeenCalledWith({ where: { riskEventId: 'ev-1' }, data: { riskEventId: null } });
      const log = vi.mocked(writeAuditLog).mock.calls[0]![0] as { newValues: { clearedRiskEventIdFromRisks: number } };
      expect(log.newValues.clearedRiskEventIdFromRisks).toBe(3);
    });
  });
});
