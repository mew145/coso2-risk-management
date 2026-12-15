import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../config/prisma.js', () => {
  const prisma: Record<string, unknown> = {
    questionnaireInstance: { findFirst: vi.fn() },
    questionResponse: { findMany: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    controlDeficiency: {
      findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), create: vi.fn(), createMany: vi.fn(),
      update: vi.fn(), updateMany: vi.fn(), aggregate: vi.fn(),
    },
    cosoComponent: { findUnique: vi.fn() },
    expertDiagnosis: { findFirst: vi.fn() },
    fuzzyEngineConfig: { findFirst: vi.fn() },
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
vi.mock('../modules/dashboard/dashboard.service.js', () => ({ invalidateDashboardCache: vi.fn().mockResolvedValue(undefined) }));

import {
  DeficiencyService,
  assertDeficienciasCompletas,
  buildDeficiencyDraft,
  renumerarDeficiencias,
} from '../modules/deficiencies/deficiency.service.js';
import { prisma } from '../config/prisma.js';
import { writeAuditLog } from '../shared/utils/audit.js';
import { DeficiencyType, SignificatividadDeficiencia } from '../generated/prisma/client.js';

const INST = 'inst-1';
const USER = 'user-1';
const PROJECT = 'proj-1';

/** findFirst de instancia: 1ª llamada = acceso; siguientes = plantilla (auto-populate). */
function mockInstance(escala = 'BINARIA') {
  vi.mocked(prisma.questionnaireInstance.findFirst).mockImplementation((async (args: { select?: Record<string, unknown> }) => {
    if (args?.select && 'template' in args.select) return { template: { formCode: 'F-6209', escala } };
    return { id: INST, projectId: PROJECT };
  }) as never);
}

function mockDiagnosis(cpo: number | null, componentId = 'c1') {
  vi.mocked(prisma.expertDiagnosis.findFirst).mockResolvedValue(
    cpo === null ? null : ({ cgrEvaluation: { components: [{ componentId, componentName: 'C1', cpo, vo: 10, sinDatos: false }] } } as never),
  );
}

const resp = (over: Record<string, unknown> = {}) => ({
  id: 'r1',
  deficiencyType: DeficiencyType.CONTROL_MAL_APLICADO,
  designAnswer: 'SI',
  complianceScore: 0,
  workPaperRef: 'PT-E-1',
  workPaperRefDesign: 'PT-D-1',
  mainQuestion: {
    id: 'q1', text: 'Existe un código de ética aprobado', numero: '1.1', orderIndex: 0,
    factor: { id: 'f1', name: 'F1', orderIndex: 0, component: { id: 'c1', name: 'Ambiente de Control', orderIndex: 0 } },
  },
  ...over,
});

describe('DeficiencyService', () => {
  let service: DeficiencyService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new DeficiencyService();
    vi.mocked(prisma.controlDeficiency.createMany).mockResolvedValue({ count: 0 } as never);
    vi.mocked(prisma.controlDeficiency.aggregate).mockResolvedValue({ _max: { numero: 4 } } as never);
    vi.mocked(prisma.controlDeficiency.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.questionResponse.update).mockResolvedValue({} as never);
    vi.mocked(prisma.fuzzyEngineConfig.findFirst).mockResolvedValue(null);
  });

  describe('autoPopulateFromResponses', () => {
    it('exige diagnóstico vigente (nunca asume CPO por defecto)', async () => {
      mockInstance();
      mockDiagnosis(null);
      await expect(service.autoPopulateFromResponses(INST, USER, 'ADMIN')).rejects.toThrow(/diagnóstico/);
      expect(prisma.controlDeficiency.createMany).not.toHaveBeenCalled();
    });

    it('lee solo el diagnóstico vigente (supersededAt null)', async () => {
      mockInstance();
      mockDiagnosis(0.5);
      vi.mocked(prisma.questionResponse.findMany).mockResolvedValue([] as never);
      await service.autoPopulateFromResponses(INST, USER, 'ADMIN');
      const arg = vi.mocked(prisma.expertDiagnosis.findFirst).mock.calls[0]![0] as { where: Record<string, unknown> };
      expect(arg.where).toMatchObject({ instanceId: INST, supersededAt: null });
    });

    it('returns 0/0/0 when no responses match', async () => {
      mockInstance();
      mockDiagnosis(0.5);
      vi.mocked(prisma.questionResponse.findMany).mockResolvedValue([] as never);
      const r = await service.autoPopulateFromResponses(INST, USER, 'ADMIN');
      expect(r).toEqual({ created: 0, skipped: 0, total: 0 });
      expect(writeAuditLog).not.toHaveBeenCalled();
    });

    it('es idempotente: omite respuestas con deficiencia activa', async () => {
      mockInstance();
      mockDiagnosis(0.5);
      vi.mocked(prisma.questionResponse.findMany).mockResolvedValue([resp()] as never);
      vi.mocked(prisma.controlDeficiency.findMany).mockResolvedValue([{ responseId: 'r1' }] as never);
      const r = await service.autoPopulateFromResponses(INST, USER, 'ADMIN');
      expect(r).toEqual({ created: 0, skipped: 1, total: 1 });
    });

    it('deriva significatividad (Tabla Nº 6), numeración H# y redacción según la guía', async () => {
      mockInstance();
      mockDiagnosis(0.2);
      vi.mocked(prisma.questionResponse.findMany).mockResolvedValue([
        resp({ id: 'r2', deficiencyType: DeficiencyType.CONTROL_INEXISTENTE, designAnswer: 'NO' }),
        resp(),
      ] as never);
      vi.mocked(prisma.controlDeficiency.createMany).mockResolvedValue({ count: 2 } as never);

      const r = await service.autoPopulateFromResponses(INST, USER, 'ADMIN');
      expect(r.created).toBe(2);
      const call = vi.mocked(prisma.controlDeficiency.createMany).mock.calls[0]![0] as {
        data: Array<{ significatividad: string; numero: number; causa: string; condicion: string; criterio: string; deficiencyType: string }>;
      };
      expect(call.data.map((d) => d.numero)).toEqual([5, 6]);
      expect(call.data.every((d) => d.significatividad === SignificatividadDeficiencia.MUY_SIGNIFICATIVAS)).toBe(true);
      const inexistente = call.data.find((d) => d.deficiencyType === DeficiencyType.CONTROL_INEXISTENTE)!;
      expect(inexistente.causa).toBe('Falta de diseño del control.');
      expect(inexistente.condicion).toMatch(/^No se aplica el control/);
      expect(inexistente.criterio).toContain('G/CE-018 v2 para la Evaluación del Proceso de Control Interno, F-6209, control 1.1');
      expect(writeAuditLog).toHaveBeenCalledTimes(1);
    });

    it('backfill de deficiencyType legacy con umbral BINARIA = 1', async () => {
      mockInstance('BINARIA');
      mockDiagnosis(0.8);
      vi.mocked(prisma.questionResponse.findMany).mockResolvedValue([
        resp({ id: 'rL', deficiencyType: null, designAnswer: 'SI', complianceScore: 1 }), // eficacia 1 → NINGUNA
        resp({ id: 'rM', deficiencyType: null, designAnswer: 'SI', complianceScore: 0 }), // → mal aplicado
      ] as never);
      vi.mocked(prisma.controlDeficiency.createMany).mockResolvedValue({ count: 1 } as never);
      await service.autoPopulateFromResponses(INST, USER, 'ADMIN');
      const call = vi.mocked(prisma.controlDeficiency.createMany).mock.calls[0]![0] as { data: Array<{ responseId: string; significatividad: string }> };
      expect(call.data).toHaveLength(1);
      expect(call.data[0]!.responseId).toBe('rM');
      expect(call.data[0]!.significatividad).toBe(SignificatividadDeficiencia.NO_SIGNIFICATIVAS);
      expect(prisma.$transaction).toHaveBeenCalled();
    });

    it('throws notFound when instance missing', async () => {
      vi.mocked(prisma.questionnaireInstance.findFirst).mockResolvedValue(null);
      await expect(service.autoPopulateFromResponses(INST, USER, 'ADMIN')).rejects.toThrow(/no encontrada/);
    });
  });

  describe('update — optimistic locking + significatividad derivada', () => {
    const existingDef = {
      id: 'd1', instanceId: INST, componentId: 'c1', factorId: 'f1', numero: 3,
      deficiencyType: DeficiencyType.CONTROL_INEXISTENTE,
      significatividad: SignificatividadDeficiencia.SIGNIFICATIVAS,
      titulo: 'T', condicion: '', criterio: '', causa: '', efecto: '', recomendacion: null,
      version: 3, auditorId: USER,
    };

    it('409 STALE_VERSION cuando expectedVersion no coincide', async () => {
      mockInstance();
      vi.mocked(prisma.controlDeficiency.findFirst).mockResolvedValue(existingDef as never);
      await expect(service.update('d1', { causa: 'X', expectedVersion: 2 }, USER, 'ADMIN'))
        .rejects.toMatchObject({ statusCode: 409, code: 'STALE_VERSION' });
      expect(prisma.controlDeficiency.updateMany).not.toHaveBeenCalled();
    });

    it('409 cuando el updateMany condicional no afecta filas (carrera)', async () => {
      mockInstance();
      mockDiagnosis(0.5);
      vi.mocked(prisma.controlDeficiency.findFirst).mockResolvedValue(existingDef as never);
      vi.mocked(prisma.controlDeficiency.updateMany).mockResolvedValue({ count: 0 } as never);
      await expect(service.update('d1', { causa: 'X', expectedVersion: 3 }, USER, 'ADMIN'))
        .rejects.toMatchObject({ statusCode: 409, code: 'STALE_VERSION' });
    });

    it('updateMany condicional por version + increment atómico', async () => {
      mockInstance();
      mockDiagnosis(0.5);
      vi.mocked(prisma.controlDeficiency.findFirst).mockResolvedValue(existingDef as never);
      vi.mocked(prisma.controlDeficiency.updateMany).mockResolvedValue({ count: 1 } as never);
      await service.update('d1', { causa: 'X', recomendacionAceptada: true, expectedVersion: 3 }, USER, 'ADMIN');
      const arg = vi.mocked(prisma.controlDeficiency.updateMany).mock.calls[0]![0] as { where: Record<string, unknown>; data: Record<string, unknown> };
      expect(arg.where).toMatchObject({ id: 'd1', version: 3 });
      expect(arg.data.version).toEqual({ increment: 1 });
      expect(arg.data.recomendacionAceptada).toBe(true);
    });

    it('rechaza significatividad manual inconsistente con el CPO', async () => {
      mockInstance();
      mockDiagnosis(0.5); // → SIGNIFICATIVAS
      vi.mocked(prisma.controlDeficiency.findFirst).mockResolvedValue(existingDef as never);
      await expect(
        service.update('d1', { significatividad: 'NO_SIGNIFICATIVAS', expectedVersion: 3 }, USER, 'ADMIN'),
      ).rejects.toThrow(/no es editable/);
    });

    it('re-sincroniza la significatividad con el diagnóstico vigente', async () => {
      mockInstance();
      mockDiagnosis(0.1); // → MUY_SIGNIFICATIVAS
      vi.mocked(prisma.controlDeficiency.findFirst).mockResolvedValue(existingDef as never);
      vi.mocked(prisma.controlDeficiency.updateMany).mockResolvedValue({ count: 1 } as never);
      await service.update('d1', { efecto: 'E', expectedVersion: 3 }, USER, 'ADMIN');
      const arg = vi.mocked(prisma.controlDeficiency.updateMany).mock.calls[0]![0] as { data: Record<string, unknown> };
      expect(arg.data.significatividad).toBe(SignificatividadDeficiencia.MUY_SIGNIFICATIVAS);
    });
  });

  describe('create', () => {
    const base = { instanceId: INST, componentId: 'c1', deficiencyType: 'CONTROL_MAL_APLICADO' as const, titulo: 'Título', condicion: '', criterio: '', causa: '', efecto: '' };

    it('rejects when component not found', async () => {
      mockInstance();
      vi.mocked(prisma.cosoComponent.findUnique).mockResolvedValue(null);
      await expect(service.create({ ...base, componentId: 'c-missing' }, USER, 'ADMIN')).rejects.toThrow(/Componente no encontrado/);
    });

    it('rejects when responseId does not belong to instance', async () => {
      mockInstance();
      vi.mocked(prisma.cosoComponent.findUnique).mockResolvedValue({ id: 'c1' } as never);
      vi.mocked(prisma.questionResponse.findFirst).mockResolvedValue(null);
      await expect(service.create({ ...base, responseId: '00000000-0000-0000-0000-000000000000' }, USER, 'ADMIN'))
        .rejects.toThrow(/no pertenece a esta instancia/);
    });

    it('asigna numero = max+1 y significatividad derivada', async () => {
      mockInstance();
      mockDiagnosis(0.9);
      vi.mocked(prisma.cosoComponent.findUnique).mockResolvedValue({ id: 'c1' } as never);
      vi.mocked(prisma.controlDeficiency.create).mockResolvedValue({ id: 'new' } as never);
      await service.create(base, USER, 'ADMIN');
      const arg = vi.mocked(prisma.controlDeficiency.create).mock.calls[0]![0] as { data: { numero: number; significatividad: string } };
      expect(arg.data.numero).toBe(5);
      expect(arg.data.significatividad).toBe(SignificatividadDeficiencia.NO_SIGNIFICATIVAS);
    });

    it('rechaza crear sin diagnóstico vigente', async () => {
      mockInstance();
      mockDiagnosis(null);
      vi.mocked(prisma.cosoComponent.findUnique).mockResolvedValue({ id: 'c1' } as never);
      await expect(service.create(base, USER, 'ADMIN')).rejects.toThrow(/diagnóstico/);
    });
  });
});

describe('renumerarDeficiencias', () => {
  beforeEach(() => vi.clearAllMocks());

  it('numera las filas sin número desde max+1 en orden de creación', async () => {
    vi.mocked(prisma.controlDeficiency.findMany).mockResolvedValue([{ id: 'a' }, { id: 'b' }] as never);
    vi.mocked(prisma.controlDeficiency.aggregate).mockResolvedValue({ _max: { numero: 2 } } as never);
    vi.mocked(prisma.controlDeficiency.update).mockResolvedValue({} as never);
    const n = await renumerarDeficiencias(PROJECT);
    expect(n).toBe(2);
    const calls = vi.mocked(prisma.controlDeficiency.update).mock.calls.map((c) => c[0] as { where: { id: string }; data: { numero: number } });
    expect(calls.map((c) => [c.where.id, c.data.numero])).toEqual([['a', 3], ['b', 4]]);
  });

  it('no hace nada si no hay pendientes', async () => {
    vi.mocked(prisma.controlDeficiency.findMany).mockResolvedValue([] as never);
    expect(await renumerarDeficiencias(PROJECT)).toBe(0);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('assertDeficienciasCompletas', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lista las deficiencias sin atributos o recomendación', async () => {
    vi.mocked(prisma.controlDeficiency.findMany).mockResolvedValue([
      { id: '1', numero: 1, titulo: 'A', condicion: 'c', criterio: 'k', causa: 'x', efecto: 'e', recomendacion: 'r' },
      { id: '2', numero: 2, titulo: 'B', condicion: 'c', criterio: '', causa: 'x', efecto: ' ', recomendacion: null },
    ] as never);
    await expect(assertDeficienciasCompletas(PROJECT)).rejects.toThrow(/H2 \(falta criterio, efecto, recomendación\)/);
  });

  it('pasa cuando todas están completas', async () => {
    vi.mocked(prisma.controlDeficiency.findMany).mockResolvedValue([
      { id: '1', numero: 1, titulo: 'A', condicion: 'c', criterio: 'k', causa: 'x', efecto: 'e', recomendacion: 'r' },
    ] as never);
    await expect(assertDeficienciasCompletas(PROJECT)).resolves.toBeUndefined();
  });
});

describe('buildDeficiencyDraft', () => {
  it('control no diseñado: condición de diseño, causa vacía (la infiere el auditor)', () => {
    const d = buildDeficiencyDraft({ deficiencyType: DeficiencyType.CONTROL_NO_DISENADO, questionText: 'Control X', formCode: 'F-6211-CE18', questionNumero: '3.2' });
    expect(d.condicion).toMatch(/no se encuentra diseñado formalmente/);
    expect(d.causa).toBe('');
    expect(d.criterio).toContain('F-6211, control 3.2');
    expect(d.titulo.startsWith('Control no diseñado:')).toBe(true);
  });

  it('título acotado a 300 caracteres', () => {
    const d = buildDeficiencyDraft({ deficiencyType: DeficiencyType.CONTROL_MAL_APLICADO, questionText: 'x '.repeat(400), formCode: 'F-6209', questionNumero: null });
    expect(d.titulo.length).toBeLessThanOrEqual(300);
    expect(d.titulo.startsWith('Control no aplicado o mal aplicado:')).toBe(true);
  });
});
