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
    updateReportStage: vi.fn(),
  },
}));

const { createForUser, emit } = vi.hoisted(() => ({
  createForUser: vi.fn().mockResolvedValue({ id: 'n-1' }),
  emit: vi.fn(),
}));
vi.mock('../modules/notifications/notification.service.js', () => ({
  notificationService: { createForUser },
}));

vi.mock('../websocket/socket.js', () => ({
  getIO: vi.fn(() => ({ to: () => ({ emit }) })),
}));

vi.mock('../shared/utils/access.js', () => ({
  assertProjectAccess: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../shared/utils/audit.js', () => ({ writeAuditLog: vi.fn() }));
// Gating de deficiencias completas (G/CE-018 p. 83/87): se prueba en deficiency.service.test
vi.mock('../modules/deficiencies/deficiency.service.js', () => ({ assertDeficienciasCompletas: vi.fn().mockResolvedValue(undefined) }));

// Ciclo COSO — gating de coherencia al pasar a INFORME_FINAL
const { getCosoCycle } = vi.hoisted(() => ({
  getCosoCycle: vi.fn().mockResolvedValue({ resumen: { aRevisar: 0 } }),
}));
vi.mock('../modules/dashboard/dashboard.service.js', () => ({
  dashboardService: { getCosoCycle },
  invalidateDashboardCache: vi.fn().mockResolvedValue(undefined),
}));

import { ProjectService } from '../modules/projects/project.service.js';
import { projectRepository } from '../modules/projects/project.repository.js';
import { prisma } from '../config/prisma.js';
import { writeAuditLog } from '../shared/utils/audit.js';
import { ReportStage } from '../generated/prisma/client.js';

const PID = 'proj-1';

describe('ProjectService.changeReportStage', () => {
  let service: ProjectService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ProjectService();
    vi.mocked(prisma.auditLog.create).mockResolvedValue({} as never);
    vi.mocked(projectRepository.updateReportStage).mockResolvedValue({ id: PID, name: 'Proyecto X', reportStage: ReportStage.INFORME_FINAL } as never);
    vi.mocked(prisma.auditProject.findUnique).mockResolvedValue({ managerId: 'mgr-1', supervisorId: 'sup-1' } as never);
  });

  it('rejects invalid transition (PENDIENTE → ENTREGADO)', async () => {
    vi.mocked(projectRepository.findById).mockResolvedValue({ id: PID, name: 'X', reportStage: ReportStage.PENDIENTE } as never);
    await expect(
      service.changeReportStage(PID, ReportStage.ENTREGADO, 'u1'),
    ).rejects.toThrow(/Transición inválida/);
  });

  it('allows valid transition + writes AuditLog', async () => {
    vi.mocked(projectRepository.findById).mockResolvedValue({ id: PID, name: 'X', reportStage: ReportStage.INFORME_REVISADO } as never);
    await service.changeReportStage(PID, ReportStage.INFORME_FINAL, 'u1', '1.1.1.1', 'listo');
    expect(writeAuditLog).toHaveBeenCalledTimes(1);
    const log = vi.mocked(writeAuditLog).mock.calls[0]![0] as { previousValues: unknown; newValues: unknown; reason?: string; action: string };
    expect(log.action).toBe('APPROVE');
    // INFORME_FINAL fija la fecha oficial de emisión (§7.2.1 c) y la audita
    expect(log.previousValues).toEqual({ reportStage: ReportStage.INFORME_REVISADO, fechaEmisionInforme: null });
    expect(log.newValues).toMatchObject({ reportStage: ReportStage.INFORME_FINAL, fechaEmisionInforme: expect.any(Date) });
    expect(log.reason).toBe('listo');
  });

  it('notifies manager + supervisor on INFORME_FINAL milestone', async () => {
    vi.mocked(projectRepository.findById).mockResolvedValue({ id: PID, name: 'X', reportStage: ReportStage.INFORME_REVISADO } as never);
    await service.changeReportStage(PID, ReportStage.INFORME_FINAL, 'auditor-x');
    // microtask flush for the fire-and-forget _notifyReportStage
    await new Promise((r) => setTimeout(r, 0));
    expect(createForUser).toHaveBeenCalledTimes(2);
    const recipients = createForUser.mock.calls.map((c) => c[0]);
    expect(recipients).toEqual(expect.arrayContaining(['mgr-1', 'sup-1']));
  });

  it('does NOT notify on intermediate transition (EVALUACION_COMPLETA → INFORME_BORRADOR)', async () => {
    vi.mocked(projectRepository.findById).mockResolvedValue({ id: PID, name: 'X', reportStage: ReportStage.EVALUACION_COMPLETA } as never);
    vi.mocked(projectRepository.updateReportStage).mockResolvedValue({ id: PID, name: 'X', reportStage: ReportStage.INFORME_BORRADOR } as never);
    await service.changeReportStage(PID, ReportStage.INFORME_BORRADOR, 'u1');
    await new Promise((r) => setTimeout(r, 0));
    expect(createForUser).not.toHaveBeenCalled();
  });

  it('bloquea INFORME_FINAL si el ciclo COSO tiene incoherencias', async () => {
    vi.mocked(projectRepository.findById).mockResolvedValue({ id: PID, name: 'X', reportStage: ReportStage.INFORME_REVISADO } as never);
    getCosoCycle.mockResolvedValueOnce({ resumen: { aRevisar: 2 } });
    await expect(
      service.changeReportStage(PID, ReportStage.INFORME_FINAL, 'u1'),
    ).rejects.toThrow(/incoherencias del ciclo COSO/);
    expect(projectRepository.updateReportStage).not.toHaveBeenCalled();
  });

  it('excludes the actor from notification recipients', async () => {
    vi.mocked(projectRepository.findById).mockResolvedValue({ id: PID, name: 'X', reportStage: ReportStage.INFORME_REVISADO } as never);
    // actor IS the manager → only supervisor notified
    await service.changeReportStage(PID, ReportStage.INFORME_FINAL, 'mgr-1');
    await new Promise((r) => setTimeout(r, 0));
    expect(createForUser).toHaveBeenCalledTimes(1);
    expect(createForUser.mock.calls[0]![0]).toBe('sup-1');
  });
});
