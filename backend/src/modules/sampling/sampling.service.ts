import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import { assertProjectAccess, accessibleProjectIds } from '../../shared/utils/access.js';
import { samplingRepository, type SamplingWriteData } from './sampling.repository.js';
import { SamplingType, AuditAction } from '../../generated/prisma/client.js';
import type {
  CreateSamplingInput,
  UpdateSamplingInput,
  SamplingQueryInput,
} from './sampling.dto.js';

const STALE_MSG =
  'El procedimiento de muestreo fue modificado por otro usuario. Recarga y vuelve a intentar.';

async function loadInstanceForAccess(instanceId: string) {
  const inst = await prisma.questionnaireInstance.findFirst({
    where: { id: instanceId, deletedAt: null },
    select: { id: true, projectId: true, templateId: true },
  });
  if (!inst) throw AppError.notFound('Instancia no encontrada');
  return inst;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/**
 * Validaciones y derivaciones del muestreo (G/CE-018 v2 §6.4.2). Función PURA.
 *  - muestra ≤ universo; nº de desvíos ≤ muestra.
 *  - confianza + riesgo de aceptación incorrecta = 100 (si se informan ambos).
 *  - desvío esperado ≤ porcentaje máximo aceptable de desvío (§6.4.2 a).
 *  - % de desvío de la muestra = nº desvíos / muestra × 100 (si no se informa).
 *  - límite superior ≥ % de desvío de la muestra (desvío real + margen por riesgo, §6.4.2 d).
 *  - Conclusión: INACEPTABLE si el límite superior supera el desvío máximo aceptable;
 *    ACEPTABLE en caso contrario. Si se informa una conclusión inconsistente → error.
 *  - Muestreo ESTADÍSTICO: exige porcentaje máximo aceptable y riesgo de aceptación
 *    (o confianza), necesarios para usar las tablas de tamaño de muestra (§6.4.2 a).
 */
export function normalizeSamplingValues(v: SamplingWriteData): SamplingWriteData {
  const out = { ...v };
  if (out.muestra > out.universo) throw AppError.badRequest('La muestra no puede ser mayor al universo');
  if (out.numeroDesvios !== null && out.numeroDesvios > out.muestra) {
    throw AppError.badRequest('El número de desvíos no puede ser mayor a la muestra');
  }

  if (out.confianza !== null && out.riesgoAceptacion !== null && Math.abs(out.confianza + out.riesgoAceptacion - 100) > 0.01) {
    throw AppError.badRequest('El nivel de confianza y el riesgo de aceptación incorrecta deben sumar 100%');
  }
  if (out.confianza === null && out.riesgoAceptacion !== null) out.confianza = round2(100 - out.riesgoAceptacion);
  if (out.riesgoAceptacion === null && out.confianza !== null && out.type === SamplingType.ESTADISTICO) {
    out.riesgoAceptacion = round2(100 - out.confianza);
  }

  if (out.type === SamplingType.ESTADISTICO) {
    if (out.errorTolerable === null) {
      throw AppError.badRequest('El muestreo estadístico requiere el porcentaje máximo aceptable de desvío (§6.4.2 a)');
    }
    if (out.riesgoAceptacion === null) {
      throw AppError.badRequest('El muestreo estadístico requiere el riesgo de aceptación incorrecta o el nivel de confianza (§6.4.2 a)');
    }
  }

  if (out.desvioEsperado !== null && out.errorTolerable !== null && out.desvioEsperado > out.errorTolerable) {
    throw AppError.badRequest('El porcentaje de desvío esperado no puede exceder el porcentaje máximo aceptable de desvío (§6.4.2 a)');
  }

  if (out.desvioMuestra === null && out.numeroDesvios !== null) {
    out.desvioMuestra = round2((out.numeroDesvios / out.muestra) * 100);
  }

  if (out.limiteSuperior !== null && out.desvioMuestra !== null && out.limiteSuperior < out.desvioMuestra) {
    throw AppError.badRequest('El límite superior de desvío no puede ser menor al porcentaje de desvío de la muestra (§6.4.2 d)');
  }

  if (out.limiteSuperior !== null && out.errorTolerable !== null) {
    const derived = out.limiteSuperior > out.errorTolerable ? 'INACEPTABLE' : 'ACEPTABLE';
    if (out.conclusion && out.conclusion !== derived) {
      throw AppError.badRequest(
        `La conclusión debe ser ${derived}: el límite superior (${out.limiteSuperior}%) ${derived === 'INACEPTABLE' ? 'supera' : 'no supera'} el porcentaje máximo aceptable de desvío (${out.errorTolerable}%)`,
      );
    }
    out.conclusion = derived;
  }
  return out;
}

/** El control probado debe pertenecer al cuestionario (plantilla) de la instancia. */
async function assertControlInTemplate(mainQuestionId: string | null, templateId: string) {
  if (!mainQuestionId) return;
  const q = await prisma.mainQuestion.findFirst({
    where: { id: mainQuestionId, factor: { component: { templateId } } },
    select: { id: true },
  });
  if (!q) throw AppError.badRequest('El control seleccionado no pertenece al cuestionario de esta instancia');
}

/** Adjunta {numero, text} del control probado (no hay relación Prisma directa). */
async function attachControls<T extends { mainQuestionId: string | null }>(rows: T[]) {
  const ids = [...new Set(rows.map((r) => r.mainQuestionId).filter((x): x is string => !!x))];
  if (ids.length === 0) return rows.map((r) => ({ ...r, control: null }));
  const qs = await prisma.mainQuestion.findMany({
    where: { id: { in: ids } },
    select: { id: true, numero: true, text: true },
  });
  const byId = new Map(qs.map((q) => [q.id, q]));
  return rows.map((r) => ({ ...r, control: r.mainQuestionId ? (byId.get(r.mainQuestionId) ?? null) : null }));
}

type Existing = NonNullable<Awaited<ReturnType<typeof samplingRepository.findById>>>;

function existingToWrite(e: Existing): SamplingWriteData {
  return {
    type: e.type,
    universo: e.universo,
    muestra: e.muestra,
    criterio: e.criterio,
    confianza: num(e.confianza),
    errorTolerable: num(e.errorTolerable),
    riesgoAceptacion: num(e.riesgoAceptacion),
    desvioEsperado: num(e.desvioEsperado),
    numeroDesvios: e.numeroDesvios ?? null,
    desvioMuestra: num(e.desvioMuestra),
    limiteSuperior: num(e.limiteSuperior),
    conclusion: e.conclusion ?? null,
    mainQuestionId: e.mainQuestionId ?? null,
    metodologia: e.metodologia,
    hallazgos: e.hallazgos,
  };
}

export class SamplingService {
  async list(query: SamplingQueryInput, userId: string, role: string) {
    if (query.instanceId) {
      const inst = await loadInstanceForAccess(query.instanceId);
      await assertProjectAccess(inst.projectId, userId, role);
    }
    if (query.projectId) await assertProjectAccess(query.projectId, userId, role);
    const projectIds = await accessibleProjectIds(userId, role);
    const page = await samplingRepository.findAll({ ...query, projectIds });
    return { ...page, items: await attachControls(page.items) };
  }

  async getById(id: string, userId: string, role: string) {
    const sp = await samplingRepository.findById(id);
    if (!sp) throw AppError.notFound('Procedimiento de muestreo no encontrado');
    const inst = await loadInstanceForAccess(sp.instanceId);
    await assertProjectAccess(inst.projectId, userId, role);
    return (await attachControls([sp]))[0]!;
  }

  async findByInstance(instanceId: string, userId: string, role: string) {
    const inst = await loadInstanceForAccess(instanceId);
    await assertProjectAccess(inst.projectId, userId, role);
    return attachControls(await samplingRepository.findByInstance(instanceId));
  }

  async create(dto: CreateSamplingInput, userId: string, role: string, ipAddress?: string) {
    const inst = await loadInstanceForAccess(dto.instanceId);
    await assertProjectAccess(inst.projectId, userId, role);

    const values = normalizeSamplingValues({
      type: dto.type as SamplingType,
      universo: dto.universo,
      muestra: dto.muestra,
      criterio: dto.criterio ?? null,
      confianza: dto.confianza ?? null,
      errorTolerable: dto.errorTolerable ?? null,
      riesgoAceptacion: dto.riesgoAceptacion ?? null,
      desvioEsperado: dto.desvioEsperado ?? null,
      numeroDesvios: dto.numeroDesvios ?? null,
      desvioMuestra: dto.desvioMuestra ?? null,
      limiteSuperior: dto.limiteSuperior ?? null,
      conclusion: dto.conclusion ?? null,
      mainQuestionId: dto.mainQuestionId ?? null,
      metodologia: dto.metodologia,
      hallazgos: dto.hallazgos ?? null,
    });
    await assertControlInTemplate(values.mainQuestionId, inst.templateId);

    const created = await prisma.$transaction(async (tx) => {
      const row = await samplingRepository.create({ instanceId: dto.instanceId, ...values }, tx);

      await writeAuditLog({
        userId,
        action: AuditAction.CREATE,
        entityType: 'SamplingProcedure',
        entityId: row.id,
        newValues: { instanceId: dto.instanceId, ...values },
        ipAddress: ipAddress ?? null,
      }, { tx });
      return row;
    });

    return (await attachControls([created]))[0]!;
  }

  async update(id: string, dto: UpdateSamplingInput, userId: string, role: string, ipAddress?: string) {
    const existing = await samplingRepository.findById(id);
    if (!existing) throw AppError.notFound('Procedimiento de muestreo no encontrado');
    const inst = await loadInstanceForAccess(existing.instanceId);
    await assertProjectAccess(inst.projectId, userId, role);

    if (existing.version !== dto.expectedVersion) {
      throw new AppError(STALE_MSG, 409, 'STALE_VERSION');
    }

    const prev = existingToWrite(existing);
    const { expectedVersion, ...patch } = dto;
    const merged: SamplingWriteData = { ...prev };
    for (const [k, v] of Object.entries(patch)) {
      if (v !== undefined) (merged as unknown as Record<string, unknown>)[k] = v;
    }
    // Si cambian los desvíos o la muestra y no se informa el % de la muestra, se recalcula
    if (
      (patch.numeroDesvios !== undefined || patch.muestra !== undefined) &&
      patch.desvioMuestra === undefined
    ) {
      merged.desvioMuestra = null;
    }
    // La conclusión se re-deriva salvo que se envíe explícitamente
    if (patch.conclusion === undefined && (patch.limiteSuperior !== undefined || patch.errorTolerable !== undefined)) {
      merged.conclusion = null;
    }
    const values = normalizeSamplingValues(merged);
    if (patch.mainQuestionId !== undefined) await assertControlInTemplate(values.mainQuestionId, inst.templateId);

    const changed: Partial<SamplingWriteData> = {};
    const previousValues: Record<string, unknown> = {};
    for (const k of Object.keys(values) as Array<keyof SamplingWriteData>) {
      if (values[k] !== prev[k]) {
        (changed as Record<string, unknown>)[k] = values[k];
        previousValues[k] = prev[k];
      }
    }

    // Optimistic locking + AuditLog atómicos
    const updated = await prisma.$transaction(async (tx) => {
      const row = await samplingRepository.updateIfVersion(id, expectedVersion, changed, tx);
      if (!row) throw new AppError(STALE_MSG, 409, 'STALE_VERSION');

      await writeAuditLog({
        userId,
        action: AuditAction.UPDATE,
        entityType: 'SamplingProcedure',
        entityId: id,
        previousValues: { ...previousValues, version: existing.version },
        newValues: { ...changed, version: row.version },
        ipAddress: ipAddress ?? null,
      }, { tx });
      return row;
    });

    return (await attachControls([updated]))[0]!;
  }

  async softDelete(id: string, userId: string, role: string, ipAddress?: string) {
    const existing = await samplingRepository.findById(id);
    if (!existing) throw AppError.notFound('Procedimiento de muestreo no encontrado');
    const inst = await loadInstanceForAccess(existing.instanceId);
    await assertProjectAccess(inst.projectId, userId, role);

    return prisma.$transaction(async (tx) => {
      const result = await samplingRepository.softDelete(id, tx);

      await writeAuditLog({
        userId,
        action: AuditAction.DELETE,
        entityType: 'SamplingProcedure',
        entityId: id,
        // Snapshot completo para trazabilidad COSO
        previousValues: { ...existingToWrite(existing), version: existing.version },
        ipAddress: ipAddress ?? null,
      }, { tx });

      return result;
    });
  }
}

export const samplingService = new SamplingService();
