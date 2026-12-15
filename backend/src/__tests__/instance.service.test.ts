import { describe, it, expect, beforeEach, vi } from 'vitest';
import { writeAuditLog } from '../shared/utils/audit.js';

vi.mock('../config/prisma.js', () => ({
  prisma: {
    // $transaction(fn) ejecuta el callback con el mismo cliente mockeado
    $transaction: vi.fn(),
    questionnaireInstance: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
    questionResponse: { groupBy: vi.fn(), upsert: vi.fn(), findMany: vi.fn(), findUnique: vi.fn() },
    mainQuestion: { count: vi.fn(), findUnique: vi.fn(), findMany: vi.fn() },
    workflowTransition: { create: vi.fn(), findMany: vi.fn() },
    auditProject: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn() },
    subQuestion: { count: vi.fn() },
    questionnaireTemplate: { findUnique: vi.fn() },
    user: { findUnique: vi.fn(), findMany: vi.fn() },
    fuzzyEngineConfig: { findFirst: vi.fn(), findMany: vi.fn() },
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

vi.mock('../shared/utils/audit.js', () => ({ writeAuditLog: vi.fn() }));
vi.mock('../modules/dashboard/dashboard.service.js', () => ({ invalidateDashboardCache: vi.fn().mockResolvedValue(undefined) }));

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
    vi.mocked(prisma.$transaction).mockImplementation(((fn: (tx: unknown) => unknown) => fn(prisma)) as never);
    vi.mocked(prisma.questionnaireInstance.updateMany).mockResolvedValue({ count: 1 } as never);
    vi.mocked(prisma.workflowTransition.create).mockResolvedValue({ id: 'wt-1' } as never);
    // Plantilla vacía por defecto → completitud trivialmente OK
    vi.mocked(prisma.mainQuestion.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.questionResponse.findMany).mockResolvedValue([] as never);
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
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValueOnce({
        ...baseInstance, status: ApprovalStatus.EN_PROGRESO,
      } as never);

      await service.changeInstanceStatus('inst-1', ApprovalStatus.PENDIENTE_REVISION, 'user-1', 'ADMIN');

      // Update condicionado al estado previo, dentro de la transacción
      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.questionnaireInstance.updateMany).toHaveBeenCalledWith({
        where: { id: 'inst-1', status: ApprovalStatus.EN_PROGRESO, deletedAt: null },
        data: { status: ApprovalStatus.PENDIENTE_REVISION },
      });
      expect(prisma.workflowTransition.create).toHaveBeenCalled();
    });

    it('carrera: updateMany count 0 → 409 y sin WorkflowTransition', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
        ...baseInstance, status: ApprovalStatus.EN_PROGRESO,
      } as never);
      vi.mocked(prisma.questionnaireInstance.updateMany).mockResolvedValue({ count: 0 } as never);

      await expect(
        service.changeInstanceStatus('inst-1', ApprovalStatus.PENDIENTE_REVISION, 'user-1', 'ADMIN'),
      ).rejects.toMatchObject({ statusCode: 409 });
      expect(prisma.workflowTransition.create).not.toHaveBeenCalled();
    });

    it('rechaza EN_PROGRESO → APROBADO (transición inválida)', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
        ...baseInstance, status: ApprovalStatus.EN_PROGRESO,
      } as never);

      await expect(
        service.changeInstanceStatus('inst-1', ApprovalStatus.APROBADO, 'user-1', 'ADMIN'),
      ).rejects.toThrow('Transición de estado inválida');
    });

    it('rechaza APROBADO → cualquier estado (estado final)', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
        ...baseInstance, status: ApprovalStatus.APROBADO,
      } as never);

      await expect(
        service.changeInstanceStatus('inst-1', ApprovalStatus.EN_PROGRESO, 'user-1', 'ADMIN'),
      ).rejects.toThrow('Transición de estado inválida');
    });

    it('rechaza instancia eliminada (deletedAt no-null)', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
        ...baseInstance, status: ApprovalStatus.EN_PROGRESO, deletedAt: new Date(),
      } as never);

      await expect(
        service.changeInstanceStatus('inst-1', ApprovalStatus.PENDIENTE_REVISION, 'user-1', 'ADMIN'),
      ).rejects.toThrow('Instancia no encontrada');
    });

    it('dispara auto-diagnose al transitar a APROBADO', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique)
        // primer call: changeInstanceStatus busca la instance
        .mockResolvedValueOnce({ ...baseInstance, status: ApprovalStatus.PENDIENTE_APROBACION } as never)
        // segundo call: _autoDiagnose error handler busca proyecto (si falla)
        .mockResolvedValue({ projectId: 'proj-1', project: { managerId: 'mgr-1', name: 'P1' } } as never);
      await service.changeInstanceStatus('inst-1', ApprovalStatus.APROBADO, 'user-1', 'ADMIN');

      // _enqueueDiagnose intenta BullMQ (falla en tests sin Redis) → fallback a _autoDiagnose.
      // Esperar varios ticks para que: dynamic import + enqueue fail + fallback ejecute.
      for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));

      expect(expertService.computeDiagnosis).toHaveBeenCalledWith('inst-1', 'user-1', { cierreAprobacion: true });
    });
  });

  describe('softDeleteInstance', () => {
    it('elimina instancia no aprobada con AuditLog', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
        id: 'inst-1', projectId: 'p', templateId: 't', auditorId: 'a',
        status: ApprovalStatus.EN_PROGRESO, deletedAt: null,
      } as never);
      vi.mocked(prisma.questionnaireInstance.update).mockResolvedValue({} as never);

      await service.softDeleteInstance('inst-1', 'user-1', 'ADMIN');

      expect(prisma.questionnaireInstance.update).toHaveBeenCalledWith({
        where: { id: 'inst-1' },
        data: { deletedAt: expect.any(Date) },
      });
      expect(writeAuditLog).toHaveBeenCalled();
    });

    it('rechaza eliminar instancia APROBADA', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
        id: 'inst-1', status: ApprovalStatus.APROBADO, deletedAt: null,
      } as never);

      await expect(service.softDeleteInstance('inst-1', 'user-1', 'ADMIN'))
        .rejects.toThrow('No se puede eliminar una instancia aprobada');
    });

    it('rechaza eliminar instancia ya eliminada', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
        id: 'inst-1', status: ApprovalStatus.EN_PROGRESO, deletedAt: new Date(),
      } as never);

      await expect(service.softDeleteInstance('inst-1', 'user-1', 'ADMIN'))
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
      await service.updateDueDate('inst-1', newDate, 'user-1', 'ADMIN');

      expect(prisma.questionnaireInstance.update).toHaveBeenCalledWith({
        where: { id: 'inst-1' },
        data: { dueDate: newDate },
      });
      expect(writeAuditLog).toHaveBeenCalled();
    });

    it('permite limpiar dueDate con null', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
        id: 'inst-1', dueDate: new Date(), deletedAt: null,
      } as never);
      vi.mocked(prisma.questionnaireInstance.update).mockResolvedValue({} as never);

      await service.updateDueDate('inst-1', null, 'user-1', 'ADMIN');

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
        service.upsertResponse('inst-1', 'q-1', { designAnswer: 'SI', complianceScore: 5 } as never, 'user-1', 'ADMIN'),
      ).rejects.toThrow('aprobada y no puede modificarse');
    });
  });
  describe('tenancy (IDOR)', () => {
    const inst = {
      id: 'inst-1', projectId: 'proj-1', templateId: 'tpl-1', auditorId: 'aud-1',
      status: ApprovalStatus.EN_PROGRESO, deletedAt: null,
    };
    const assignedTo = (ids: string[]) => ({
      managerId: 'mgr-1', supervisorId: 'sup-1', auditors: ids.map((auditorId) => ({ auditorId })),
    });

    it('upsertResponse: AUDITOR no asignado al proyecto → 403', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue(inst as never);
      vi.mocked(prisma.auditProject.findFirst).mockResolvedValue(assignedTo(['aud-1']) as never);

      await expect(
        service.upsertResponse('inst-1', 'q-1', { designAnswer: 'SI', complianceScore: 5 } as never, 'intruso', 'AUDITOR'),
      ).rejects.toMatchObject({ statusCode: 403 });
      expect(prisma.questionResponse.upsert).not.toHaveBeenCalled();
    });

    it('upsertResponse: AUDITOR del proyecto pero no dueño de la instancia → 403', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue(inst as never);
      vi.mocked(prisma.auditProject.findFirst).mockResolvedValue(assignedTo(['aud-1', 'aud-2']) as never);

      await expect(
        service.upsertResponse('inst-1', 'q-1', { designAnswer: 'SI', complianceScore: 5 } as never, 'aud-2', 'AUDITOR'),
      ).rejects.toThrow('Solo el auditor asignado');
    });

    it('upsertResponse: pregunta de otro cuestionario → 400', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue(inst as never);
      vi.mocked(prisma.mainQuestion.findUnique).mockResolvedValue({
        id: 'q-x', factor: { component: { templateId: 'tpl-OTRO' } },
      } as never);

      await expect(
        service.upsertResponse('inst-1', 'q-x', { designAnswer: 'SI', complianceScore: 5 } as never, 'admin', 'ADMIN'),
      ).rejects.toThrow('La pregunta no pertenece al cuestionario');
      expect(prisma.questionResponse.upsert).not.toHaveBeenCalled();
    });

    it('getTransitions: SUPERVISOR no asignado → 403', async () => {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue(inst as never);
      vi.mocked(prisma.auditProject.findFirst).mockResolvedValue(assignedTo([]) as never);

      await expect(service.getTransitions('inst-1', 'otro-sup', 'SUPERVISOR'))
        .rejects.toMatchObject({ statusCode: 403 });
    });

    it('listInstances: AUDITOR solo ve proyectos asignados; projectId ajeno → vacío', async () => {
      vi.mocked(prisma.auditProject.findMany).mockResolvedValue([{ id: 'proj-1' }] as never);

      const r = await service.listInstances({ projectId: 'proj-AJENO', limit: 25 } as never, 'aud-1', 'AUDITOR');
      expect(r.items).toEqual([]);
      expect(prisma.questionnaireInstance.findMany).not.toHaveBeenCalled();

      vi.mocked(prisma.questionnaireInstance.findMany).mockResolvedValue([] as never);
      vi.mocked(prisma.questionnaireInstance.count).mockResolvedValue(0 as never);
      vi.mocked(prisma.questionResponse.groupBy).mockResolvedValue([] as never);
      await service.listInstances({ limit: 25 } as never, 'aud-1', 'AUDITOR');
      expect(prisma.questionnaireInstance.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ projectId: { in: ['proj-1'] } }) }),
      );
    });
  });
  // ── Flujo de aprobación G/CE-018 v2 (N/A, bloqueo, completitud, envío, reapertura) ──
  describe('workflow G/CE-018 v2', () => {
    const inst = {
      id: 'inst-1', projectId: 'proj-1', templateId: 'tpl-1', auditorId: 'aud-1',
      supervisorId: 'sup-1', status: ApprovalStatus.EN_PROGRESO, deletedAt: null,
      reopenedAt: null, reopenedById: null, reopenReason: null,
    };
    const assigned = { managerId: 'mgr-1', supervisorId: 'sup-1', auditors: [{ auditorId: 'aud-1' }, { auditorId: 'aud-2' }] };

    function mockWritableUpsert(status: ApprovalStatus = ApprovalStatus.EN_PROGRESO) {
      vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({ ...inst, status } as never);
      vi.mocked(prisma.auditProject.findUnique).mockResolvedValue({ status: 'EN_PROGRESO', reportStage: 'PENDIENTE' } as never);
      vi.mocked(prisma.mainQuestion.findUnique).mockResolvedValue({
        id: 'q-1', factor: { component: { templateId: 'tpl-1' } },
      } as never);
      vi.mocked(prisma.questionnaireTemplate.findUnique).mockResolvedValue({ escala: 'BINARIA' } as never);
      vi.mocked(prisma.questionResponse.findUnique).mockResolvedValue(null as never);
      vi.mocked(prisma.questionResponse.upsert).mockImplementation((async (args: { create: Record<string, unknown> }) => ({
        id: 'r-1', complianceTests: null, ...args.create,
      })) as never);
      vi.mocked(prisma.subQuestionCheck.findMany).mockResolvedValue([] as never);
    }

    it('N/A sin justificación → 400 y no persiste', async () => {
      mockWritableUpsert();
      await expect(
        service.upsertResponse('inst-1', 'q-1', { designAnswer: 'NA' } as never, 'admin', 'ADMIN'),
      ).rejects.toThrow('justificación');
      await expect(
        service.upsertResponse('inst-1', 'q-1', { designAnswer: 'NA', naJustification: '   ' } as never, 'admin', 'ADMIN'),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(prisma.questionResponse.upsert).not.toHaveBeenCalled();
    });

    it('N/A con justificación + Ref PT diseño/eficacia → persiste ambos campos', async () => {
      mockWritableUpsert();
      const r = await service.upsertResponse(
        'inst-1', 'q-1',
        { designAnswer: 'NA', naJustification: 'No existen operaciones de este tipo', workPaperRefDesign: 'PT-D-1', workPaperRef: 'PT-E-1' } as never,
        'admin', 'ADMIN',
      );
      const args = vi.mocked(prisma.questionResponse.upsert).mock.calls[0]![0] as { create: Record<string, unknown> };
      expect(args.create).toMatchObject({
        naJustification: 'No existen operaciones de este tipo',
        workPaperRefDesign: 'PT-D-1',
        workPaperRef: 'PT-E-1',
      });
      expect(r.naJustification).toBe('No existen operaciones de este tipo');
      expect(r.workPaperRefDesign).toBe('PT-D-1');
    });

    it('justificación N/A se descarta si el control no es N/A', async () => {
      mockWritableUpsert();
      await service.upsertResponse(
        'inst-1', 'q-1', { designAnswer: 'SI', complianceScore: 1, naJustification: 'sobrante' } as never, 'admin', 'ADMIN',
      );
      const args = vi.mocked(prisma.questionResponse.upsert).mock.calls[0]![0] as { create: Record<string, unknown> };
      expect(args.create.naJustification).toBeNull();
    });

    it.each([ApprovalStatus.PENDIENTE_REVISION, ApprovalStatus.PENDIENTE_APROBACION])(
      'escritura bloqueada en %s',
      async (status) => {
        mockWritableUpsert(status);
        await expect(
          service.upsertResponse('inst-1', 'q-1', { designAnswer: 'SI', complianceScore: 1 } as never, 'admin', 'ADMIN'),
        ).rejects.toThrow('solo se puede responder');
        expect(prisma.questionResponse.upsert).not.toHaveBeenCalled();
      },
    );

    it('escritura permitida en OBSERVADO', async () => {
      mockWritableUpsert(ApprovalStatus.OBSERVADO);
      await expect(
        service.upsertResponse('inst-1', 'q-1', { designAnswer: 'SI', complianceScore: 1 } as never, 'admin', 'ADMIN'),
      ).resolves.toBeDefined();
    });

    it('escritura bloqueada si el proyecto está CERRADO o el informe en INFORME_FINAL/ENTREGADO', async () => {
      mockWritableUpsert();
      vi.mocked(prisma.auditProject.findUnique).mockResolvedValueOnce({ status: 'CERRADO', reportStage: 'ENTREGADO' } as never);
      await expect(
        service.upsertResponse('inst-1', 'q-1', { designAnswer: 'SI', complianceScore: 1 } as never, 'admin', 'ADMIN'),
      ).rejects.toThrow('proyecto está cerrado');

      vi.mocked(prisma.auditProject.findUnique).mockResolvedValueOnce({ status: 'EN_REVISION', reportStage: 'INFORME_FINAL' } as never);
      await expect(
        service.upsertResponse('inst-1', 'q-1', { designAnswer: 'SI', complianceScore: 1 } as never, 'admin', 'ADMIN'),
      ).rejects.toThrow('etapa final o entregado');
      expect(prisma.questionResponse.upsert).not.toHaveBeenCalled();
    });

    describe('completitud al enviar a revisión', () => {
      beforeEach(() => {
        vi.mocked(prisma.questionnaireTemplate.findUnique).mockResolvedValue({ escala: 'BINARIA' } as never);
        vi.mocked(prisma.mainQuestion.findMany).mockResolvedValue([
          { id: 'q-1', numero: '1.1' },
          { id: 'q-2', numero: '1.2' },
          { id: 'q-3', numero: '1.3' },
          { id: 'q-4', numero: '2.1' },
        ] as never);
      });

      it('rechaza con conteo y números de controles incompletos', async () => {
        vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue(inst as never);
        vi.mocked(prisma.questionResponse.findMany).mockResolvedValue([
          { mainQuestionId: 'q-1', designAnswer: 'SI', complianceScore: 1, naJustification: null },
          { mainQuestionId: 'q-2', designAnswer: 'NA', complianceScore: null, naJustification: null }, // NA sin justificar
          { mainQuestionId: 'q-3', designAnswer: 'SI', complianceScore: null, naJustification: null }, // sin eficacia
          // q-4 sin respuesta
        ] as never);

        await expect(
          service.changeInstanceStatus('inst-1', ApprovalStatus.PENDIENTE_REVISION, 'admin', 'ADMIN', undefined, 'envío'),
        ).rejects.toThrow(/3 control\(es\).*1\.2, 1\.3, 2\.1/);
        expect(prisma.questionnaireInstance.updateMany).not.toHaveBeenCalled();
      });

      it('BINARIA: eficacia distinta de 0/1 cuenta como incompleta', async () => {
        vi.mocked(prisma.questionResponse.findMany).mockResolvedValue([
          { mainQuestionId: 'q-1', designAnswer: 'SI', complianceScore: 1, naJustification: null },
          { mainQuestionId: 'q-2', designAnswer: 'NA', complianceScore: null, naJustification: 'No aplica: sin cartera' },
          { mainQuestionId: 'q-3', designAnswer: 'NO', complianceScore: 0, naJustification: null },
          { mainQuestionId: 'q-4', designAnswer: 'SI', complianceScore: 4, naJustification: null },
        ] as never);
        const r = await service.findIncompleteControls('inst-1', 'tpl-1');
        expect(r).toEqual([{ mainQuestionId: 'q-4', numero: '2.1', motivo: 'EFICACIA_INVALIDA' }]);
      });

      it('permite enviar cuando todos los controles están calificados o N/A justificados', async () => {
        vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue(inst as never);
        vi.mocked(prisma.questionResponse.findMany).mockResolvedValue([
          { mainQuestionId: 'q-1', designAnswer: 'SI', complianceScore: 1, naJustification: null },
          { mainQuestionId: 'q-2', designAnswer: 'NA', complianceScore: null, naJustification: 'No aplica: sin cartera' },
          { mainQuestionId: 'q-3', designAnswer: 'NO', complianceScore: 0, naJustification: null },
          { mainQuestionId: 'q-4', designAnswer: 'SI', complianceScore: 0, naJustification: null },
        ] as never);
        await service.changeInstanceStatus('inst-1', ApprovalStatus.PENDIENTE_REVISION, 'admin', 'ADMIN', undefined, 'envío');
        expect(prisma.questionnaireInstance.updateMany).toHaveBeenCalled();
      });
    });

    describe('AUDITOR envía a revisión', () => {
      beforeEach(() => {
        vi.mocked(prisma.auditProject.findFirst).mockResolvedValue(assigned as never);
      });

      it('auditor dueño: EN_PROGRESO → PENDIENTE_REVISION permitido', async () => {
        vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue(inst as never);
        await service.changeInstanceStatus('inst-1', ApprovalStatus.PENDIENTE_REVISION, 'aud-1', 'AUDITOR', undefined, 'listo');
        expect(prisma.questionnaireInstance.updateMany).toHaveBeenCalled();
      });

      it('auditor dueño: OBSERVADO → PENDIENTE_REVISION permitido', async () => {
        vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({ ...inst, status: ApprovalStatus.OBSERVADO } as never);
        await service.changeInstanceStatus('inst-1', ApprovalStatus.PENDIENTE_REVISION, 'aud-1', 'AUDITOR', undefined, 'subsanado');
        expect(prisma.questionnaireInstance.updateMany).toHaveBeenCalledWith(
          expect.objectContaining({ where: expect.objectContaining({ status: ApprovalStatus.OBSERVADO }) }),
        );
      });

      it('auditor del proyecto pero no dueño de la instancia → 403', async () => {
        vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue(inst as never);
        await expect(
          service.changeInstanceStatus('inst-1', ApprovalStatus.PENDIENTE_REVISION, 'aud-2', 'AUDITOR', undefined, 'listo'),
        ).rejects.toMatchObject({ statusCode: 403 });
        expect(prisma.questionnaireInstance.updateMany).not.toHaveBeenCalled();
      });

      it('auditor no puede aprobar/observar (PENDIENTE_REVISION → OBSERVADO) → 403', async () => {
        vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({ ...inst, status: ApprovalStatus.PENDIENTE_REVISION } as never);
        await expect(
          service.changeInstanceStatus('inst-1', ApprovalStatus.OBSERVADO, 'aud-1', 'AUDITOR', undefined, 'obs'),
        ).rejects.toMatchObject({ statusCode: 403 });
      });
    });

    describe('reapertura (ISA 230 ¶16)', () => {
      const REASON = 'Se detectó error en la evidencia del control 2.1 tras la aprobación';

      it('solo ADMIN', async () => {
        await expect(service.reopenInstance('inst-1', REASON, 'mgr-1', 'GERENTE')).rejects.toMatchObject({ statusCode: 403 });
      });

      it('motivo < 20 caracteres → 400', async () => {
        await expect(service.reopenInstance('inst-1', 'muy corto', 'admin', 'ADMIN')).rejects.toThrow('20 caracteres');
      });

      it('solo desde APROBADO', async () => {
        vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({ ...inst, status: ApprovalStatus.PENDIENTE_APROBACION } as never);
        await expect(service.reopenInstance('inst-1', REASON, 'admin', 'ADMIN')).rejects.toThrow('estado Aprobado');
      });

      it('bloqueada si el informe está en INFORME_FINAL o ENTREGADO', async () => {
        vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({ ...inst, status: ApprovalStatus.APROBADO } as never);
        for (const reportStage of ['INFORME_FINAL', 'ENTREGADO']) {
          vi.mocked(prisma.auditProject.findUnique).mockResolvedValueOnce({ status: 'EN_REVISION', reportStage, supervisorId: 'sup-1', name: 'P' } as never);
          await expect(service.reopenInstance('inst-1', REASON, 'admin', 'ADMIN')).rejects.toThrow('No se puede reabrir');
        }
        expect(prisma.questionnaireInstance.updateMany).not.toHaveBeenCalled();
      });

      it('APROBADO → OBSERVADO con quién/cuándo/motivo, transición y AuditLog', async () => {
        vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({ ...inst, status: ApprovalStatus.APROBADO } as never);
        vi.mocked(prisma.auditProject.findUnique).mockResolvedValue({ status: 'EN_REVISION', reportStage: 'INFORME_BORRADOR', supervisorId: 'sup-1', name: 'P' } as never);

        await service.reopenInstance('inst-1', REASON, 'admin', 'ADMIN');

        expect(prisma.questionnaireInstance.updateMany).toHaveBeenCalledWith({
          where: { id: 'inst-1', status: ApprovalStatus.APROBADO, deletedAt: null },
          data: expect.objectContaining({
            status: ApprovalStatus.OBSERVADO,
            reopenedAt: expect.any(Date),
            reopenedById: 'admin',
            reopenReason: REASON,
          }),
        });
        expect(prisma.workflowTransition.create).toHaveBeenCalledWith({
          data: expect.objectContaining({ fromStatus: 'APROBADO', toStatus: 'OBSERVADO', comment: REASON }),
        });
        const log = vi.mocked(writeAuditLog).mock.calls.at(-1)![0];
        expect(log.previousValues).toMatchObject({ status: ApprovalStatus.APROBADO });
        expect(log.newValues).toMatchObject({ status: ApprovalStatus.OBSERVADO, reopenReason: REASON });
        expect(log.reason).toBe(REASON);
      });
    });
  });
});

describe('InstanceService — importación de planilla Excel', () => {
  const ID1 = '11111111-1111-4111-8111-111111111111';
  const ID2 = '22222222-2222-4222-8222-222222222222';
  let service: InstanceService;

  const question = (id: string, prev?: object) => ({
    id,
    text: 'Control',
    numero: '1.1',
    seccion: null,
    factor: { name: 'Factor', code: '1', componentId: 'comp-1', component: { name: 'Ambiente de Control' } },
    responses: prev ? [prev] : [],
  });

  async function planilla(celdas: Record<string, string | number>) {
    const { construirPlanilla, HOJA_CONTROLES } = await import('../modules/questionnaires/instance-excel.js');
    const ExcelJS = (await import('exceljs')).default;
    const base = await construirPlanilla({ formulario: 'F-6209', proyecto: 'P', escala: 'BINARIA' }, [
      { id: ID1, componente: 'AC', factor: 'F', numero: null, seccion: null, control: 'c1', designAnswer: null, complianceScore: null, workPaperRefDesign: null, workPaperRef: null, naJustification: null },
      { id: ID2, componente: 'AC', factor: 'F', numero: null, seccion: null, control: 'c2', designAnswer: null, complianceScore: null, workPaperRefDesign: null, workPaperRef: null, naJustification: null },
    ]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(base as unknown as ArrayBuffer);
    const ws = wb.getWorksheet(HOJA_CONTROLES)!;
    for (const [ref, v] of Object.entries(celdas)) ws.getCell(ref).value = v;
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  beforeEach(() => {
    vi.clearAllMocks();
    service = new InstanceService();
    vi.mocked(prisma.$transaction).mockImplementation(((fn: (tx: unknown) => unknown) => fn(prisma)) as never);
    vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
      id: 'inst-1', projectId: 'proj-1', templateId: 'tpl-1', auditorId: 'aud-1', status: ApprovalStatus.EN_PROGRESO, deletedAt: null,
    } as never);
    vi.mocked(prisma.auditProject.findUnique).mockResolvedValue({ status: 'EN_PROGRESO', reportStage: 'PENDIENTE' } as never);
    vi.mocked(prisma.questionnaireTemplate.findUnique).mockResolvedValue({ escala: 'BINARIA' } as never);
    vi.mocked(prisma.fuzzyEngineConfig.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.questionResponse.upsert).mockImplementation((async (args: { where: { instanceId_mainQuestionId: { mainQuestionId: string } } }) => ({
      id: `resp-${args.where.instanceId_mainQuestionId.mainQuestionId.slice(0, 2)}`,
    })) as never);
  });

  it('todo o nada: una fila inválida impide escribir cualquier respuesta', async () => {
    vi.mocked(prisma.mainQuestion.findMany).mockResolvedValue([question(ID1), question(ID2)] as never);
    const buf = await planilla({ G2: 'SI', H2: 1, G3: 'SI', H3: 4 });
    await expect(service.importResponsesFromExcel('inst-1', buf, 'u1', 'ADMIN')).rejects.toMatchObject({
      statusCode: 400,
      code: 'PLANILLA_CON_ERRORES',
      errors: [expect.objectContaining({ field: 'Fila 3' })],
    });
    expect(prisma.questionResponse.upsert).not.toHaveBeenCalled();
    expect(writeAuditLog).not.toHaveBeenCalled();
  });

  it('escribe solo las filas que cambian, con Tabla Nº 5 derivada y AuditLog en la transacción', async () => {
    vi.mocked(prisma.mainQuestion.findMany).mockResolvedValue([
      question(ID1, { designAnswer: 'SI', complianceScore: 1, workPaperRefDesign: null, workPaperRef: null, naJustification: null }),
      question(ID2),
    ] as never);
    const buf = await planilla({ G2: 'SI', H2: 1, G3: 'NO', H3: 0 });
    const res = await service.importResponsesFromExcel('inst-1', buf, 'u1', 'ADMIN', '1.1.1.1');
    expect(res).toEqual({ filasLeidas: 2, actualizadas: 1, sinCambios: 1, omitidas: 0 });
    expect(prisma.questionResponse.upsert).toHaveBeenCalledTimes(1);
    const args = vi.mocked(prisma.questionResponse.upsert).mock.calls[0]![0] as { update: { deficiencyType: string } };
    expect(args.update.deficiencyType).toBe('CONTROL_INEXISTENTE');
    expect(writeAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: 'QuestionResponse', reason: 'Importación desde planilla Excel', ipAddress: '1.1.1.1' }),
      { tx: prisma },
    );
  });

  it('un AUDITOR no importa sobre la instancia de otro auditor', async () => {
    // 'otro' está asignado al proyecto, pero la instancia es de aud-1
    vi.mocked(prisma.auditProject.findFirst).mockResolvedValue({ managerId: 'm', supervisorId: 's', auditors: [{ auditorId: 'otro' }] } as never);
    const buf = await planilla({});
    await expect(service.importResponsesFromExcel('inst-1', buf, 'otro', 'AUDITOR')).rejects.toMatchObject({
      statusCode: 403,
      message: expect.stringContaining('Solo el auditor asignado'),
    });
  });

  it('instancia aprobada: bloqueada', async () => {
    vi.mocked(prisma.questionnaireInstance.findUnique).mockResolvedValue({
      id: 'inst-1', projectId: 'proj-1', templateId: 'tpl-1', auditorId: 'aud-1', status: ApprovalStatus.APROBADO, deletedAt: null,
    } as never);
    await expect(service.importResponsesFromExcel('inst-1', await planilla({}), 'u1', 'ADMIN')).rejects.toThrow(/aprobada/);
  });
});
