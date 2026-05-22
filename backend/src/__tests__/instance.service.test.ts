import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../config/prisma.js', () => ({
  prisma: {
    questionnaireInstance: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
    questionResponse: { groupBy: vi.fn(), upsert: vi.fn(), findMany: vi.fn() },
    mainQuestion: { count: vi.fn(), findUnique: vi.fn(), findMany: vi.fn() },
    workflowTransition: { create: vi.fn(), findMany: vi.fn() },
    auditProject: { findUnique: vi.fn() },
    questionnaireTemplate: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
    auditLog: { create: vi.fn() },
    subQuestionCheck: { upsert: vi.fn(), findMany: vi.fn() },
    cosoComponent: { findMany: vi.fn() },
    factor: { findMany: vi.fn() },
  },
}));

vi.mock('../websocket/socket.js', () => ({
  getIO: vi.fn().mockReturnValue({ to: () => ({ emit: vi.fn() }) }),
}));

vi.mock('../modules/notifications/notification.service.js', () => ({
  notificationService: {
    createForUser: vi.fn().mockResolvedValue({ id: 'n-1' }),
  },
}));

vi.mock('../modules/expert/expert.service.js', () => ({
  expertService: {
    computeDiagnosis: vi.fn().mockResolvedValue({}),
  },
}));

// Mock BullMQ queue para evitar conexión Redis en tests + forzar fallback a inline
vi.mock('../jobs/queue.js', () => ({
  getDiagnoseQueue: vi.fn(() => ({
    add: vi.fn().mockRejectedValue(new Error('no redis in tests')),
  })),
}));

import { InstanceService } from '../modules/questionnaires/instance.service.js';
import { ApprovalStatus } from '../generated/prisma/client.js';
import { prisma } from '../config/prisma.js';
import { expertService } from '../modules/expert/expert.service.js';

describe('InstanceService', () => {
  let service: InstanceService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new InstanceService();
  });

  describe('changeInstanceStatus — máquina de estados', () => {
    const baseInstance = {
      id: 'inst-1',
      projectId: 'proj-1',
      templateId: 'tpl-1',
      auditorId: 'aud-1',
      deletedAt: null,
    };

    it('permite EN_PROGRESO → PENDIENTE_REVISION', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
        ...baseInstance, status: ApprovalStatus.EN_PROGRESO,
      } as never);
      vi.mocked(prisma.questionnaireInstance.update).mockResolvedValue({} as never);
      vi.mocked(prisma.workflowTransition.create).mockResolvedValue({} as never);

      await expect(
        service.changeInstanceStatus('inst-1', ApprovalStatus.PENDIENTE_REVISION, 'user-1'),
      ).resolves.toBeDefined();

      expect(prisma.questionnaireInstance.update).toHaveBeenCalled();
    });

    it('rechaza EN_PROGRESO → APROBADO (transición inválida)', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
        ...baseInstance, status: ApprovalStatus.EN_PROGRESO,
      } as never);

      await expect(
        service.changeInstanceStatus('inst-1', ApprovalStatus.APROBADO, 'user-1'),
      ).rejects.toThrow('Transición de estado inválida');
    });

    it('rechaza APROBADO → cualquier estado (estado final)', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
        ...baseInstance, status: ApprovalStatus.APROBADO,
      } as never);

      await expect(
        service.changeInstanceStatus('inst-1', ApprovalStatus.EN_PROGRESO, 'user-1'),
      ).rejects.toThrow('Transición de estado inválida');
    });

    it('rechaza instancia eliminada (deletedAt no-null)', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
        ...baseInstance, status: ApprovalStatus.EN_PROGRESO, deletedAt: new Date(),
      } as never);

      await expect(
        service.changeInstanceStatus('inst-1', ApprovalStatus.PENDIENTE_REVISION, 'user-1'),
      ).rejects.toThrow('Instancia no encontrada');
    });

    it('dispara auto-diagnose al transitar a APROBADO', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique)
        // primer call: changeInstanceStatus busca la instance
        .mockResolvedValueOnce({ ...baseInstance, status: ApprovalStatus.PENDIENTE_APROBACION } as never)
        // segundo call: _autoDiagnose error handler busca proyecto (si falla)
        .mockResolvedValue({ projectId: 'proj-1', project: { managerId: 'mgr-1', name: 'P1' } } as never);
      vi.mocked(prisma.questionnaireInstance.update).mockResolvedValue({} as never);
      vi.mocked(prisma.workflowTransition.create).mockResolvedValue({} as never);

      await service.changeInstanceStatus('inst-1', ApprovalStatus.APROBADO, 'user-1');

      // _enqueueDiagnose intenta BullMQ (falla en tests sin Redis) → fallback a _autoDiagnose.
      // Esperar varios ticks para que: dynamic import + enqueue fail + fallback ejecute.
      for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));

      expect(expertService.computeDiagnosis).toHaveBeenCalledWith('inst-1', 'user-1');
    });
  });

  describe('softDeleteInstance', () => {
    it('elimina instancia no aprobada con AuditLog', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
        id: 'inst-1', projectId: 'p', templateId: 't', auditorId: 'a',
        status: ApprovalStatus.EN_PROGRESO, deletedAt: null,
      } as never);
      vi.mocked(prisma.questionnaireInstance.update).mockResolvedValue({} as never);

      await service.softDeleteInstance('inst-1', 'user-1');

      expect(prisma.questionnaireInstance.update).toHaveBeenCalledWith({
        where: { id: 'inst-1' },
        data: { deletedAt: expect.any(Date) },
      });
      expect(prisma.auditLog.create).toHaveBeenCalled();
    });

    it('rechaza eliminar instancia APROBADA', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
        id: 'inst-1', status: ApprovalStatus.APROBADO, deletedAt: null,
      } as never);

      await expect(service.softDeleteInstance('inst-1', 'user-1'))
        .rejects.toThrow('No se puede eliminar una instancia aprobada');
    });

    it('rechaza eliminar instancia ya eliminada', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
        id: 'inst-1', status: ApprovalStatus.EN_PROGRESO, deletedAt: new Date(),
      } as never);

      await expect(service.softDeleteInstance('inst-1', 'user-1'))
        .rejects.toThrow('Instancia no encontrada');
    });
  });

  describe('updateDueDate', () => {
    it('actualiza dueDate con AuditLog', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
        id: 'inst-1', dueDate: null, deletedAt: null,
      } as never);
      vi.mocked(prisma.questionnaireInstance.update).mockResolvedValue({} as never);

      const newDate = new Date('2026-06-15');
      await service.updateDueDate('inst-1', newDate, 'user-1');

      expect(prisma.questionnaireInstance.update).toHaveBeenCalledWith({
        where: { id: 'inst-1' },
        data: { dueDate: newDate },
      });
      expect(prisma.auditLog.create).toHaveBeenCalled();
    });

    it('permite limpiar dueDate con null', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
        id: 'inst-1', dueDate: new Date(), deletedAt: null,
      } as never);
      vi.mocked(prisma.questionnaireInstance.update).mockResolvedValue({} as never);

      await service.updateDueDate('inst-1', null, 'user-1');

      expect(prisma.questionnaireInstance.update).toHaveBeenCalledWith({
        where: { id: 'inst-1' },
        data: { dueDate: null },
      });
    });
  });

  describe('upsertResponse', () => {
    it('rechaza modificar instancia APROBADA', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
        id: 'inst-1', status: ApprovalStatus.APROBADO, deletedAt: null,
      } as never);

      await expect(
        service.upsertResponse('inst-1', 'q-1', { designAnswer: 'SI', complianceScore: 5 } as never, 'user-1'),
      ).rejects.toThrow('aprobada y no puede modificarse');
    });
  });
});
