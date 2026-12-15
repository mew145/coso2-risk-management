import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../config/prisma.js', () => {
  const prisma: Record<string, unknown> = {
    questionnaireInstance: { findFirst: vi.fn() },
    mainQuestion: { findFirst: vi.fn(), findMany: vi.fn() },
    samplingProcedure: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    auditLog: { create: vi.fn() },
  };
  // $transaction: callback interactivo → recibe el mismo cliente como tx; array → Promise.all
  prisma.$transaction = vi.fn(async (arg: unknown) =>
    typeof arg === 'function' ? (arg as (tx: unknown) => unknown)(prisma) : Promise.all(arg as Promise<unknown>[]));
  return { prisma };
});

vi.mock('../shared/utils/access.js', () => ({
  assertProjectAccess: vi.fn().mockResolvedValue(undefined),
  accessibleProjectIds: vi.fn().mockResolvedValue(null),
}));

vi.mock('../shared/utils/audit.js', () => ({ writeAuditLog: vi.fn() }));

import { SamplingService, normalizeSamplingValues } from '../modules/sampling/sampling.service.js';
import type { SamplingWriteData } from '../modules/sampling/sampling.repository.js';
import { prisma } from '../config/prisma.js';
import { writeAuditLog } from '../shared/utils/audit.js';
import { SamplingType } from '../generated/prisma/client.js';

const INST = 'inst-1';
const USER = 'user-1';
const QID = '11111111-1111-1111-1111-111111111111';

const baseInstance = { id: INST, projectId: 'proj-1', templateId: 'tpl-1' };

const existing = (over: Record<string, unknown> = {}) => ({
  id: 's1', instanceId: INST, type: SamplingType.CRITERIO,
  universo: 100, muestra: 10, metodologia: 'X',
  criterio: null, confianza: null, errorTolerable: null, hallazgos: null,
  riesgoAceptacion: null, desvioEsperado: null, numeroDesvios: null, desvioMuestra: null,
  limiteSuperior: null, conclusion: null, mainQuestionId: null,
  version: 5, createdAt: new Date(), updatedAt: new Date(),
  ...over,
});

const vals = (over: Partial<SamplingWriteData> = {}): SamplingWriteData => ({
  type: SamplingType.ESTADISTICO, universo: 2000, muestra: 100, criterio: null,
  confianza: null, errorTolerable: 5, riesgoAceptacion: 5, desvioEsperado: 1,
  numeroDesvios: null, desvioMuestra: null, limiteSuperior: null, conclusion: null,
  mainQuestionId: null, metodologia: 'Selección aleatoria', hallazgos: null,
  ...over,
});

describe('normalizeSamplingValues (§6.4.2)', () => {
  it('ejemplo de la guía: 2 desvíos de 100, riesgo 5%, límite 5.5% → % muestra 2 y confianza 95', () => {
    const r = normalizeSamplingValues(vals({ numeroDesvios: 2, limiteSuperior: 5.5, errorTolerable: 6 }));
    expect(r.desvioMuestra).toBe(2);
    expect(r.confianza).toBe(95);
    expect(r.conclusion).toBe('ACEPTABLE');
  });

  it('INACEPTABLE cuando el límite superior supera el desvío máximo aceptable', () => {
    expect(normalizeSamplingValues(vals({ numeroDesvios: 2, limiteSuperior: 5.5 })).conclusion).toBe('INACEPTABLE');
  });

  it('rechaza conclusión inconsistente', () => {
    expect(() => normalizeSamplingValues(vals({ limiteSuperior: 7, conclusion: 'ACEPTABLE' }))).toThrow(/debe ser INACEPTABLE/);
  });

  it('rechaza desvíos > muestra, desvío esperado > tolerable y límite < desvío muestra', () => {
    expect(() => normalizeSamplingValues(vals({ numeroDesvios: 101 }))).toThrow(/desvíos no puede ser mayor/);
    expect(() => normalizeSamplingValues(vals({ desvioEsperado: 6 }))).toThrow(/desvío esperado no puede exceder/);
    expect(() => normalizeSamplingValues(vals({ numeroDesvios: 10, limiteSuperior: 5 }))).toThrow(/límite superior/);
  });

  it('confianza + riesgo deben sumar 100', () => {
    expect(() => normalizeSamplingValues(vals({ confianza: 90, riesgoAceptacion: 5 }))).toThrow(/sumar 100/);
  });

  it('estadístico exige tasa tolerable y riesgo/confianza', () => {
    expect(() => normalizeSamplingValues(vals({ errorTolerable: null, desvioEsperado: null }))).toThrow(/porcentaje máximo aceptable/);
    expect(() => normalizeSamplingValues(vals({ riesgoAceptacion: null }))).toThrow(/riesgo de aceptación/);
  });

  it('muestreo a criterio no exige parámetros estadísticos', () => {
    expect(() => normalizeSamplingValues(vals({ type: SamplingType.CRITERIO, errorTolerable: null, riesgoAceptacion: null, desvioEsperado: null }))).not.toThrow();
  });
});

describe('SamplingService', () => {
  let service: SamplingService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new SamplingService();
    vi.mocked(prisma.questionnaireInstance.findFirst).mockResolvedValue(baseInstance as never);
    vi.mocked(prisma.mainQuestion.findMany).mockResolvedValue([] as never);
  });

  describe('create', () => {
    it('creates ESTADISTICO with derived values', async () => {
      vi.mocked(prisma.samplingProcedure.create).mockResolvedValue({ id: 's1', mainQuestionId: null } as never);
      await service.create(
        { instanceId: INST, type: 'ESTADISTICO', universo: 1000, muestra: 50, confianza: 95, errorTolerable: 5, numeroDesvios: 1, metodologia: 'Aleatorio simple' },
        USER, 'ADMIN',
      );
      const arg = vi.mocked(prisma.samplingProcedure.create).mock.calls[0]![0] as { data: SamplingWriteData };
      expect(arg.data.type).toBe(SamplingType.ESTADISTICO);
      expect(arg.data.riesgoAceptacion).toBe(5);
      expect(arg.data.desvioMuestra).toBe(2);
    });

    it('rejects when muestra > universo', async () => {
      await expect(
        service.create({ instanceId: INST, type: 'CRITERIO', universo: 10, muestra: 100, metodologia: 'X' }, USER, 'ADMIN'),
      ).rejects.toThrow(/muestra no puede ser mayor al universo/);
      expect(prisma.samplingProcedure.create).not.toHaveBeenCalled();
    });

    it('rechaza control que no pertenece a la plantilla de la instancia', async () => {
      vi.mocked(prisma.mainQuestion.findFirst).mockResolvedValue(null);
      await expect(
        service.create({ instanceId: INST, type: 'CRITERIO', universo: 10, muestra: 5, metodologia: 'X', mainQuestionId: QID }, USER, 'ADMIN'),
      ).rejects.toThrow(/no pertenece al cuestionario/);
      const arg = vi.mocked(prisma.mainQuestion.findFirst).mock.calls[0]![0] as { where: Record<string, unknown> };
      expect(arg.where).toMatchObject({ id: QID, factor: { component: { templateId: 'tpl-1' } } });
    });

    it('writes AuditLog after create', async () => {
      vi.mocked(prisma.samplingProcedure.create).mockResolvedValue({ id: 's3', mainQuestionId: null } as never);
      await service.create({ instanceId: INST, type: 'CRITERIO', universo: 20, muestra: 5, metodologia: 'X' }, USER, 'ADMIN', '1.2.3.4');
      expect(writeAuditLog).toHaveBeenCalledTimes(1);
      const log = vi.mocked(writeAuditLog).mock.calls[0]![0] as { entityType: string; action: string; ipAddress: string | null };
      expect(log.entityType).toBe('SamplingProcedure');
      expect(log.action).toBe('CREATE');
      expect(log.ipAddress).toBe('1.2.3.4');
    });

    it('throws notFound when instance missing', async () => {
      vi.mocked(prisma.questionnaireInstance.findFirst).mockResolvedValue(null);
      await expect(
        service.create({ instanceId: 'missing', type: 'CRITERIO', universo: 10, muestra: 1, metodologia: 'X' }, USER, 'ADMIN'),
      ).rejects.toThrow(/Instancia no encontrada/);
    });
  });

  describe('update', () => {
    it('rejects when updated muestra > existing universo', async () => {
      vi.mocked(prisma.samplingProcedure.findFirst).mockResolvedValue(existing() as never);
      await expect(service.update('s1', { muestra: 200, expectedVersion: 5 }, USER, 'ADMIN')).rejects.toThrow(/muestra no puede ser mayor al universo/);
    });

    it('throws notFound when sampling missing', async () => {
      vi.mocked(prisma.samplingProcedure.findFirst).mockResolvedValue(null);
      await expect(service.update('missing', { muestra: 5, expectedVersion: 0 }, USER, 'ADMIN')).rejects.toThrow(/no encontrado/);
    });

    it('throws 409 STALE_VERSION when expectedVersion mismatches', async () => {
      vi.mocked(prisma.samplingProcedure.findFirst).mockResolvedValue(existing() as never);
      await expect(service.update('s1', { hallazgos: 'Y', expectedVersion: 2 }, USER, 'ADMIN'))
        .rejects.toMatchObject({ statusCode: 409, code: 'STALE_VERSION' });
      expect(prisma.samplingProcedure.updateMany).not.toHaveBeenCalled();
    });

    it('updateMany condicional por version + increment atómico; 409 si 0 filas', async () => {
      vi.mocked(prisma.samplingProcedure.findFirst).mockResolvedValue(existing() as never);
      vi.mocked(prisma.samplingProcedure.updateMany).mockResolvedValue({ count: 1 } as never);
      await service.update('s1', { hallazgos: 'Y', expectedVersion: 5 }, USER, 'ADMIN');
      const arg = vi.mocked(prisma.samplingProcedure.updateMany).mock.calls[0]![0] as { where: Record<string, unknown>; data: Record<string, unknown> };
      expect(arg.where).toMatchObject({ id: 's1', version: 5 });
      expect(arg.data.version).toEqual({ increment: 1 });
      expect(arg.data.hallazgos).toBe('Y');
      expect(writeAuditLog).toHaveBeenCalled();

      vi.mocked(prisma.samplingProcedure.updateMany).mockResolvedValue({ count: 0 } as never);
      await expect(service.update('s1', { hallazgos: 'Z', expectedVersion: 5 }, USER, 'ADMIN'))
        .rejects.toMatchObject({ statusCode: 409 });
    });

    it('recalcula % de desvío al cambiar el número de desvíos', async () => {
      vi.mocked(prisma.samplingProcedure.findFirst).mockResolvedValue(existing({ numeroDesvios: 1, desvioMuestra: 10 }) as never);
      vi.mocked(prisma.samplingProcedure.updateMany).mockResolvedValue({ count: 1 } as never);
      await service.update('s1', { numeroDesvios: 2, expectedVersion: 5 }, USER, 'ADMIN');
      const arg = vi.mocked(prisma.samplingProcedure.updateMany).mock.calls[0]![0] as { data: Record<string, unknown> };
      expect(arg.data.desvioMuestra).toBe(20);
    });
  });

  describe('softDelete', () => {
    it('marks sampling as deleted and writes AuditLog', async () => {
      vi.mocked(prisma.samplingProcedure.findFirst).mockResolvedValue(existing() as never);
      vi.mocked(prisma.samplingProcedure.update).mockResolvedValue({ id: 's1' } as never);
      await service.softDelete('s1', USER, 'ADMIN');
      expect(prisma.samplingProcedure.update).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 's1' },
        data: expect.objectContaining({ deletedAt: expect.any(Date) }),
      }));
      expect(writeAuditLog).toHaveBeenCalled();
    });
  });
});
