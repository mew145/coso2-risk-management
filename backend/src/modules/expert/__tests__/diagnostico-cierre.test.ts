import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../config/prisma.js', () => ({
  prisma: {
    questionnaireInstance: { findFirst: vi.fn() },
    workflowTransition: { findFirst: vi.fn() },
    expertDiagnosis: { findFirst: vi.fn() },
  },
}));

import { prisma } from '../../../config/prisma.js';
import { ExpertService } from '../expert.service.js';

const APROBADO_EN = new Date('2026-12-15T10:00:00Z');
const CARGA = new Error('llegó a cargar la instancia');

describe('computeDiagnosis — instancia APROBADO', () => {
  let service: ExpertService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ExpertService();
    // Corta tras el guard: aquí solo interesa si deja pasar o no
    vi.spyOn(service as unknown as { loadInstance: () => Promise<never> }, 'loadInstance').mockRejectedValue(CARGA);
    vi.mocked(prisma.questionnaireInstance.findFirst).mockResolvedValue({ status: 'APROBADO', projectId: 'p' } as never);
    vi.mocked(prisma.workflowTransition.findFirst).mockResolvedValue({ createdAt: APROBADO_EN } as never);
    vi.mocked(prisma.expertDiagnosis.findFirst).mockResolvedValue(null);
  });

  it('a pedido del usuario sigue bloqueado (ISA 230 ¶16)', async () => {
    await expect(service.computeDiagnosis('i', 'u')).rejects.toMatchObject({ statusCode: 400 });
  });

  it('el diagnóstico de cierre que dispara la aprobación sí se ejecuta', async () => {
    await expect(service.computeDiagnosis('i', 'u', { cierreAprobacion: true })).rejects.toBe(CARGA);
  });

  it('solo cuenta un diagnóstico posterior a la aprobación: uno anterior puede estar desactualizado', async () => {
    await service.computeDiagnosis('i', 'u', { cierreAprobacion: true }).catch(() => undefined);
    expect(prisma.expertDiagnosis.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { instanceId: 'i', supersededAt: null, createdAt: { gte: APROBADO_EN } },
      }),
    );
  });

  it('una sola vez por aprobación: con diagnóstico de cierre ya emitido se bloquea', async () => {
    vi.mocked(prisma.expertDiagnosis.findFirst).mockResolvedValue({ id: 'd' } as never);
    await expect(service.computeDiagnosis('i', 'u', { cierreAprobacion: true })).rejects.toMatchObject({ statusCode: 400 });
  });
});
