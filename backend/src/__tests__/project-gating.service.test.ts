import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../config/prisma.js', () => {
  const prisma: Record<string, unknown> = {
    auditProject: { findUnique: vi.fn() },
    auditLog: { create: vi.fn() },
  };
  // $transaction: callback interactivo → recibe el mismo cliente como tx; array → Promise.all
  prisma.$transaction = vi.fn(async (arg: unknown) =>
    typeof arg === 'function' ? (arg as (tx: unknown) => unknown)(prisma) : Promise.all(arg as Promise<unknown>[]));
  return { prisma };
});

vi.mock('../modules/projects/project.repository.js', () => ({
  projectRepository: {
    findById: vi.fn(),
    findAll: vi.fn(),
    updateReportStage: vi.fn(),
    updateStatus: vi.fn(),
    findInstancesForGating: vi.fn(),
  },
}));

vi.mock('../modules/notifications/notification.service.js', () => ({
  notificationService: { createForUser: vi.fn().mockResolvedValue({ id: 'n-1' }) },
}));
vi.mock('../websocket/socket.js', () => ({
  getIO: vi.fn(() => ({ to: () => ({ emit: vi.fn() }) })),
}));
vi.mock('../shared/utils/access.js', () => ({
  assertProjectAccess: vi.fn().mockResolvedValue(undefined),
  accessibleProjectIds: vi.fn(),
}));
vi.mock('../shared/utils/audit.js', () => ({ writeAuditLog: vi.fn() }));
vi.mock('../modules/dashboard/dashboard.service.js', () => ({
  dashboardService: { getCosoCycle: vi.fn().mockResolvedValue({ resumen: { aRevisar: 0 } }) },
  invalidateDashboardCache: vi.fn().mockResolvedValue(undefined),
}));

import { ProjectService } from '../modules/projects/project.service.js';
import { projectRepository } from '../modules/projects/project.repository.js';
import { accessibleProjectIds, assertProjectAccess } from '../shared/utils/access.js';
import { writeAuditLog } from '../shared/utils/audit.js';
import { ProjectStatus, ReportStage } from '../generated/prisma/client.js';

const PID = 'proj-1';

describe('ProjectService — gating de estados', () => {
  let service: ProjectService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ProjectService();
  });

  describe('PENDIENTE → EVALUACION_COMPLETA', () => {
    beforeEach(() => {
      vi.mocked(projectRepository.findById).mockResolvedValue({ id: PID, name: 'X', reportStage: ReportStage.PENDIENTE } as never);
      vi.mocked(projectRepository.updateReportStage).mockResolvedValue({ id: PID, name: 'X', reportStage: ReportStage.EVALUACION_COMPLETA } as never);
    });

    it('rechaza si no hay instancias', async () => {
      vi.mocked(projectRepository.findInstancesForGating).mockResolvedValue([] as never);
      await expect(service.changeReportStage(PID, ReportStage.EVALUACION_COMPLETA, 'u1', undefined, 'ok'))
        .rejects.toThrow('no tiene cuestionarios');
    });

    it('rechaza si alguna instancia no está APROBADO', async () => {
      vi.mocked(projectRepository.findInstancesForGating).mockResolvedValue([
        { id: 'i1', status: 'APROBADO', template: { formCode: 'F-6209' }, diagnoses: [{ id: 'd1' }] },
        { id: 'i2', status: 'PENDIENTE_APROBACION', template: { formCode: 'F-6210' }, diagnoses: [] },
      ] as never);
      await expect(service.changeReportStage(PID, ReportStage.EVALUACION_COMPLETA, 'u1', undefined, 'ok'))
        .rejects.toThrow(/1 cuestionario\(s\) aún no aprobado\(s\) \(F-6210\)/);
      expect(projectRepository.updateReportStage).not.toHaveBeenCalled();
    });

    it('rechaza si alguna instancia aprobada no tiene diagnóstico vigente', async () => {
      vi.mocked(projectRepository.findInstancesForGating).mockResolvedValue([
        { id: 'i1', status: 'APROBADO', template: { formCode: 'F-6209' }, diagnoses: [] },
      ] as never);
      await expect(service.changeReportStage(PID, ReportStage.EVALUACION_COMPLETA, 'u1', undefined, 'ok'))
        .rejects.toThrow('sin diagnóstico vigente');
    });

    it('permite cuando todas están APROBADO con diagnóstico; update condicionado', async () => {
      vi.mocked(projectRepository.findInstancesForGating).mockResolvedValue([
        { id: 'i1', status: 'APROBADO', template: { formCode: 'F-6209' }, diagnoses: [{ id: 'd1' }] },
      ] as never);
      await service.changeReportStage(PID, ReportStage.EVALUACION_COMPLETA, 'u1', undefined, 'ok', 'SUPERVISOR');
      expect(assertProjectAccess).toHaveBeenCalledWith(PID, 'u1', 'SUPERVISOR');
      expect(projectRepository.updateReportStage).toHaveBeenCalledWith(PID, ReportStage.EVALUACION_COMPLETA, ReportStage.PENDIENTE, expect.anything(), {});
      expect(writeAuditLog).toHaveBeenCalled();
    });

    it('carrera: update condicionado sin filas → 409', async () => {
      vi.mocked(projectRepository.findInstancesForGating).mockResolvedValue([
        { id: 'i1', status: 'APROBADO', template: { formCode: 'F-6209' }, diagnoses: [{ id: 'd1' }] },
      ] as never);
      vi.mocked(projectRepository.updateReportStage).mockResolvedValue(null as never);
      await expect(service.changeReportStage(PID, ReportStage.EVALUACION_COMPLETA, 'u1', undefined, 'ok'))
        .rejects.toMatchObject({ statusCode: 409 });
      expect(writeAuditLog).not.toHaveBeenCalled();
    });
  });

  describe('changeProjectStatus', () => {
    it('APROBADO/CERRADO exigen informe ENTREGADO', async () => {
      vi.mocked(projectRepository.findById).mockResolvedValue({
        id: PID, status: ProjectStatus.EN_REVISION, reportStage: ReportStage.INFORME_FINAL,
      } as never);
      await expect(service.changeProjectStatus(PID, ProjectStatus.APROBADO, 'u1'))
        .rejects.toThrow('Entregado');

      vi.mocked(projectRepository.findById).mockResolvedValue({
        id: PID, status: ProjectStatus.APROBADO, reportStage: ReportStage.INFORME_FINAL,
      } as never);
      await expect(service.changeProjectStatus(PID, ProjectStatus.CERRADO, 'u1'))
        .rejects.toThrow('Entregado');
      expect(projectRepository.updateStatus).not.toHaveBeenCalled();
    });

    it('cierra con informe ENTREGADO (update condicionado)', async () => {
      vi.mocked(projectRepository.findById).mockResolvedValue({
        id: PID, status: ProjectStatus.APROBADO, reportStage: ReportStage.ENTREGADO,
      } as never);
      vi.mocked(projectRepository.updateStatus).mockResolvedValue({ id: PID, status: ProjectStatus.CERRADO } as never);
      await service.changeProjectStatus(PID, ProjectStatus.CERRADO, 'u1');
      expect(projectRepository.updateStatus).toHaveBeenCalledWith(PID, ProjectStatus.CERRADO, ProjectStatus.APROBADO, expect.anything());
    });

    it('carrera → 409', async () => {
      vi.mocked(projectRepository.findById).mockResolvedValue({
        id: PID, status: ProjectStatus.PLANIFICACION, reportStage: ReportStage.PENDIENTE,
      } as never);
      vi.mocked(projectRepository.updateStatus).mockResolvedValue(null as never);
      await expect(service.changeProjectStatus(PID, ProjectStatus.EN_PROGRESO, 'u1'))
        .rejects.toMatchObject({ statusCode: 409 });
    });
  });

  describe('findProjects — tenancy', () => {
    it('roles no globales filtran por proyectos asignados', async () => {
      vi.mocked(accessibleProjectIds).mockResolvedValue(['p1', 'p2']);
      vi.mocked(projectRepository.findAll).mockResolvedValue({ items: [] } as never);
      await service.findProjects({}, undefined, 25, 'aud-1', 'AUDITOR');
      expect(projectRepository.findAll).toHaveBeenCalledWith({ allowedProjectIds: ['p1', 'p2'] }, undefined, 25);
    });

    it('roles globales sin filtro', async () => {
      vi.mocked(accessibleProjectIds).mockResolvedValue(null);
      vi.mocked(projectRepository.findAll).mockResolvedValue({ items: [] } as never);
      await service.findProjects({}, undefined, 25, 'admin', 'ADMIN');
      expect(projectRepository.findAll).toHaveBeenCalledWith({ allowedProjectIds: null }, undefined, 25);
    });
  });
});
