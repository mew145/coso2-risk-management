import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import { invalidateDashboardCache } from '../dashboard/dashboard.service.js';
import { assertProjectAccess, accessibleProjectIds } from '../../shared/utils/access.js';
import { deficiencyRepository, type DeficiencyCreateData, type DeficiencyMutableData } from './deficiency.repository.js';
import {
  DeficiencyType,
  SignificatividadDeficiencia,
  AuditAction,
} from '../../generated/prisma/client.js';
import {
  TIPO_DEFICIENCIA_LABEL,
  SIGNIFICATIVIDAD_LABEL,
  type CreateDeficiencyInput,
  type UpdateDeficiencyInput,
  type DeficiencyQueryInput,
} from './deficiency.dto.js';
import {
  deriveDeficiencyType as deriveDeficiencyTypeStr,
  classifyDeficiency,
  type DeficiencyType as DeficiencyTypeStr,
} from '../expert/engine/cgr-engine.js';
import { normalizeFormCode, thresholdForEscala } from '../reports/cgr-project-cpo.js';

const STALE_MSG =
  'La deficiencia fue modificada por otro usuario. Recarga la deficiencia y vuelve a intentar.';

async function loadInstanceForAccess(instanceId: string) {
  const inst = await prisma.questionnaireInstance.findFirst({
    where: { id: instanceId, deletedAt: null },
    select: { id: true, projectId: true },
  });
  if (!inst) throw AppError.notFound('Instancia no encontrada');
  return inst;
}

interface StoredCgrEval {
  components?: Array<{ componentId: string; componentName?: string; cpo: number; sinDatos?: boolean; vo?: number }>;
}

/** CPO por componente del diagnóstico VIGENTE (supersededAt null) de la instancia. null si no hay diagnóstico. */
async function loadCurrentCpoByComponent(instanceId: string): Promise<Map<string, number | null> | null> {
  const diagnosis = await prisma.expertDiagnosis.findFirst({
    where: { instanceId, supersededAt: null },
    orderBy: { createdAt: 'desc' },
    select: { cgrEvaluation: true },
  });
  const cgr = diagnosis?.cgrEvaluation as unknown as StoredCgrEval | null | undefined;
  if (!cgr?.components) return null;
  const map = new Map<string, number | null>();
  for (const c of cgr.components) {
    const sinDatos = c.sinDatos === true || c.vo === 0;
    map.set(c.componentId, sinDatos ? null : c.cpo);
  }
  return map;
}

/**
 * Significatividad (Tabla Nº 6) derivada del CPO del componente en el diagnóstico
 * vigente. Lanza error si no hay diagnóstico: nunca se asume un CPO por defecto.
 */
async function deriveSignificatividad(
  instanceId: string,
  componentId: string,
  cache?: Map<string, number | null> | null,
): Promise<SignificatividadDeficiencia> {
  const cpoMap = cache ?? (await loadCurrentCpoByComponent(instanceId));
  if (!cpoMap) {
    throw AppError.badRequest(
      'La instancia no tiene un diagnóstico vigente. Ejecute el diagnóstico primero: la significatividad de la deficiencia se deriva del CPO del componente (G/CE-018 v2, Tabla Nº 6).',
    );
  }
  const cpo = cpoMap.get(componentId);
  if (cpo === undefined || cpo === null) {
    throw AppError.badRequest(
      'El componente no tiene CPO en el diagnóstico vigente (sin controles calificables). Vuelva a ejecutar el diagnóstico.',
    );
  }
  return SignificatividadDeficiencia[classifyDeficiency(cpo)];
}

function fmtNumeroControl(formCode: string | null | undefined, numero: string | null | undefined): string {
  const code = normalizeFormCode(formCode);
  return [code, numero ? `control ${numero}` : null].filter(Boolean).join(', ');
}

/**
 * Redacción inicial de los atributos según G/CE-018 v2 §7.2.1 e) y §7.2.2 d):
 *  - Condición: lo detectado (control no aplicado / mal aplicado / no diseñado).
 *  - Criterio: el control necesario y la norma de referencia (cuestionario + numeración).
 *  - Causa de un control inexistente: "Falta de diseño del control" (p. 84).
 *  - Causa/efecto restantes: los infiere y valida el auditor (p. 85) → vacíos.
 */
export function buildDeficiencyDraft(params: {
  deficiencyType: DeficiencyType;
  questionText: string;
  formCode: string | null;
  questionNumero: string | null;
  workPaperRef?: string | null;
  workPaperRefDesign?: string | null;
}) {
  const { deficiencyType, questionText, formCode, questionNumero } = params;
  const control = questionText.trim().replace(/\s+/g, ' ');
  const ref = fmtNumeroControl(formCode, questionNumero);
  const refPt = (r?: string | null) => (r && r.trim() ? ` (Ref. P/T ${r.trim()})` : '');

  let condicion: string;
  let causa = '';
  switch (deficiencyType) {
    case DeficiencyType.CONTROL_INEXISTENTE:
      condicion =
        `No se aplica el control necesario "${control}". La entidad no cuenta con el diseño formal del control ` +
        `en sus instrumentos organizacionales aprobados y las pruebas de cumplimiento no evidenciaron su funcionamiento` +
        `${refPt(params.workPaperRef ?? params.workPaperRefDesign)}.`;
      causa = 'Falta de diseño del control.';
      break;
    case DeficiencyType.CONTROL_NO_DISENADO:
      condicion =
        `El control "${control}" se aplica adecuadamente, pero no se encuentra diseñado formalmente en los ` +
        `instrumentos organizacionales aprobados de la entidad${refPt(params.workPaperRefDesign)}.`;
      break;
    case DeficiencyType.CONTROL_MAL_APLICADO:
    default:
      condicion =
        `El control diseñado "${control}" no se aplica o se aplica en forma inadecuada, según las pruebas de ` +
        `cumplimiento realizadas${refPt(params.workPaperRef)}.`;
      break;
  }

  const criterio =
    `Control necesario: "${control}" — Guía G/CE-018 v2 para la Evaluación del Proceso de Control Interno` +
    `${ref ? `, ${ref}` : ''}. Principios, Normas Generales y Básicas de Control Interno Gubernamental.`;

  const label = TIPO_DEFICIENCIA_LABEL[deficiencyType] ?? 'Deficiencia';
  const maxTxt = 300 - label.length - 3;
  const tituloTxt = control.length > maxTxt ? `${control.slice(0, maxTxt - 1).trimEnd()}…` : control;
  const titulo = `${label}: ${tituloTxt}`;

  return { titulo, condicion: condicion.slice(0, 4000), criterio: criterio.slice(0, 4000), causa, efecto: '' };
}

/**
 * Asigna el número correlativo H#/R# (Tabla Nº 7) a las deficiencias del proyecto
 * que aún no lo tienen, en orden de creación, continuando desde el máximo usado.
 * Idempotente. Devuelve cuántas filas numeró.
 */
export async function renumerarDeficiencias(projectId: string, userId?: string): Promise<number> {
  const pending = await prisma.controlDeficiency.findMany({
    where: { numero: null, instance: { projectId } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true },
  });
  if (pending.length === 0) return 0;
  // Numeración + AuditLog atómicos (la asignación de H#/R# es una mutación trazable)
  await prisma.$transaction(async (tx) => {
    const first = (await deficiencyRepository.maxNumeroInProject(projectId, tx)) + 1;
    let next = first;
    for (const p of pending) {
      await tx.controlDeficiency.update({
        where: { id: p.id },
        data: { numero: next++ },
        select: { id: true },
      });
    }
    // Sin actor explícito, writeAuditLog lo toma del contexto de la petición
    await writeAuditLog({
      ...(userId ? { userId } : {}),
      action: AuditAction.UPDATE,
      entityType: 'ControlDeficiency',
      entityId: projectId,
      newValues: {
        renumeradas: pending.length,
        deficiencyIds: pending.map((p) => p.id),
        numeros: `H${first}–H${next - 1}`,
      },
      reason: 'Asignación de número correlativo H#/R# (Tabla Nº 7)',
    }, { tx });
  }, { timeout: 30000 });
  return pending.length;
}

/**
 * Precondición para aprobar el Informe Final: toda deficiencia activa del proyecto
 * debe tener los 4 atributos (§7.2.2 d) y la recomendación (§7.2.2 e).
 * Lanza AppError.badRequest listando las incompletas.
 */
export async function assertDeficienciasCompletas(projectId: string): Promise<void> {
  const defs = await prisma.controlDeficiency.findMany({
    where: { deletedAt: null, instance: { projectId, deletedAt: null } },
    orderBy: [{ numero: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, numero: true, titulo: true, condicion: true, criterio: true, causa: true, efecto: true, recomendacion: true },
  });
  const faltantes: string[] = [];
  for (const d of defs) {
    const missing: string[] = [];
    if (!d.condicion?.trim()) missing.push('condición');
    if (!d.criterio?.trim()) missing.push('criterio');
    if (!d.causa?.trim()) missing.push('causa');
    if (!d.efecto?.trim()) missing.push('efecto');
    if (!d.recomendacion?.trim()) missing.push('recomendación');
    if (missing.length > 0) {
      const id = d.numero != null ? `H${d.numero}` : `"${d.titulo.slice(0, 60)}"`;
      faltantes.push(`${id} (falta ${missing.join(', ')})`);
    }
  }
  if (faltantes.length > 0) {
    const shown = faltantes.slice(0, 15).join('; ');
    const more = faltantes.length > 15 ? `; y ${faltantes.length - 15} más` : '';
    throw AppError.badRequest(
      `Hay ${faltantes.length} deficiencia(s) sin los atributos obligatorios del Informe Analítico ` +
        `(G/CE-018 v2 §7.2.2 d-e: condición, criterio, causa, efecto y recomendación): ${shown}${more}.`,
      'DEFICIENCIAS_INCOMPLETAS',
    );
  }
}

function pickMutable(dto: UpdateDeficiencyInput): DeficiencyMutableData {
  return {
    ...(dto.deficiencyType ? { deficiencyType: dto.deficiencyType as DeficiencyType } : {}),
    ...(dto.titulo !== undefined ? { titulo: dto.titulo } : {}),
    ...(dto.condicion !== undefined ? { condicion: dto.condicion } : {}),
    ...(dto.criterio !== undefined ? { criterio: dto.criterio } : {}),
    ...(dto.causa !== undefined ? { causa: dto.causa } : {}),
    ...(dto.efecto !== undefined ? { efecto: dto.efecto } : {}),
    ...(dto.recomendacion !== undefined ? { recomendacion: dto.recomendacion } : {}),
    ...(dto.comentariosResponsables !== undefined ? { comentariosResponsables: dto.comentariosResponsables } : {}),
    ...(dto.opinionResponsables !== undefined ? { opinionResponsables: dto.opinionResponsables } : {}),
    ...(dto.recomendacionAceptada !== undefined ? { recomendacionAceptada: dto.recomendacionAceptada } : {}),
    ...(dto.fechaImplantacion !== undefined ? { fechaImplantacion: dto.fechaImplantacion } : {}),
  };
}

export class DeficiencyService {
  async list(query: DeficiencyQueryInput, userId: string, role: string) {
    // Si filtra por instancia, verificar acceso
    if (query.instanceId) {
      const inst = await loadInstanceForAccess(query.instanceId);
      await assertProjectAccess(inst.projectId, userId, role);
    }
    if (query.projectId) await assertProjectAccess(query.projectId, userId, role);
    const projectIds = await accessibleProjectIds(userId, role);
    return deficiencyRepository.findAll({ ...query, projectIds });
  }

  async getById(id: string, userId: string, role: string) {
    const def = await deficiencyRepository.findById(id);
    if (!def) throw AppError.notFound('Deficiencia no encontrada');
    const inst = await loadInstanceForAccess(def.instanceId);
    await assertProjectAccess(inst.projectId, userId, role);
    return def;
  }

  async findByInstance(instanceId: string, userId: string, role: string) {
    const inst = await loadInstanceForAccess(instanceId);
    await assertProjectAccess(inst.projectId, userId, role);
    return deficiencyRepository.findByInstance(instanceId);
  }

  async create(dto: CreateDeficiencyInput, userId: string, role: string, ipAddress?: string) {
    const inst = await loadInstanceForAccess(dto.instanceId);
    await assertProjectAccess(inst.projectId, userId, role);

    const component = await prisma.cosoComponent.findUnique({
      where: { id: dto.componentId },
      select: { id: true },
    });
    if (!component) throw AppError.notFound('Componente no encontrado');

    if (dto.responseId) {
      const resp = await prisma.questionResponse.findFirst({
        where: { id: dto.responseId, instanceId: dto.instanceId },
        select: { id: true },
      });
      if (!resp) throw AppError.badRequest('Respuesta no pertenece a esta instancia');
    }

    // Tabla Nº 6: significatividad derivada del CPO del componente (no manual)
    const significatividad = await deriveSignificatividad(dto.instanceId, dto.componentId);
    if (dto.significatividad && dto.significatividad !== significatividad) {
      throw AppError.badRequest(
        `La significatividad no es editable: se deriva del CPO del componente (Tabla Nº 6) y corresponde a "${SIGNIFICATIVIDAD_LABEL[significatividad]}".`,
      );
    }

    // Atomicidad: correlativo + alta + AuditLog en una sola transacción
    const result = await prisma.$transaction(async (tx) => {
      const numero = (await deficiencyRepository.maxNumeroInProject(inst.projectId, tx)) + 1;

      const created = await deficiencyRepository.create({
        instanceId: dto.instanceId,
        responseId: dto.responseId,
        componentId: dto.componentId,
        factorId: dto.factorId,
        deficiencyType: dto.deficiencyType as DeficiencyType,
        significatividad,
        numero,
        titulo: dto.titulo,
        condicion: dto.condicion,
        criterio: dto.criterio,
        causa: dto.causa,
        efecto: dto.efecto,
        recomendacion: dto.recomendacion ?? null,
        comentariosResponsables: dto.comentariosResponsables ?? null,
        opinionResponsables: dto.opinionResponsables ?? null,
        recomendacionAceptada: dto.recomendacionAceptada ?? null,
        fechaImplantacion: dto.fechaImplantacion ?? null,
        auditorId: userId,
      }, tx);

      await writeAuditLog({
        userId,
        action: AuditAction.CREATE,
        entityType: 'ControlDeficiency',
        entityId: created.id,
        newValues: {
          instanceId: dto.instanceId,
          numero,
          deficiencyType: dto.deficiencyType,
          significatividad,
          titulo: dto.titulo,
        },
        ipAddress: ipAddress ?? null,
      }, { tx });

      return created;
    });
    await invalidateDashboardCache(inst.projectId);
    return result;
  }

  async update(id: string, dto: UpdateDeficiencyInput, userId: string, role: string, ipAddress?: string) {
    const existing = await deficiencyRepository.findById(id);
    if (!existing) throw AppError.notFound('Deficiencia no encontrada');
    const inst = await loadInstanceForAccess(existing.instanceId);
    await assertProjectAccess(inst.projectId, userId, role);

    if (existing.version !== dto.expectedVersion) {
      throw new AppError(STALE_MSG, 409, 'STALE_VERSION');
    }

    const data = pickMutable(dto);

    // Significatividad derivada (Tabla Nº 6): se re-sincroniza con el diagnóstico
    // vigente y no se acepta un valor manual inconsistente con el CPO.
    const cpoMap = await loadCurrentCpoByComponent(existing.instanceId);
    const cpo = cpoMap?.get(existing.componentId);
    const derived = cpo === undefined || cpo === null ? null : SignificatividadDeficiencia[classifyDeficiency(cpo)];
    if (dto.significatividad && dto.significatividad !== (derived ?? existing.significatividad)) {
      throw AppError.badRequest(
        'La significatividad no es editable manualmente: se deriva del CPO del componente en el diagnóstico vigente (G/CE-018 v2, Tabla Nº 6).',
      );
    }
    if (derived && derived !== existing.significatividad) data.significatividad = derived;

    const previousValues: Record<string, unknown> = {};
    for (const k of Object.keys(data) as Array<keyof typeof data>) {
      previousValues[k] = (existing as Record<string, unknown>)[k] ?? null;
    }

    // Optimistic locking + AuditLog atómicos: si el AuditLog falla, la versión no avanza.
    const result = await prisma.$transaction(async (tx) => {
      const updated = await deficiencyRepository.updateIfVersion(id, dto.expectedVersion, data, tx);
      if (!updated) throw new AppError(STALE_MSG, 409, 'STALE_VERSION');

      await writeAuditLog({
        userId,
        action: AuditAction.UPDATE,
        entityType: 'ControlDeficiency',
        entityId: id,
        previousValues: { ...previousValues, version: existing.version },
        newValues: { ...data, version: updated.version },
        ipAddress: ipAddress ?? null,
      }, { tx });

      return updated;
    });
    await invalidateDashboardCache(inst.projectId);
    return result;
  }

  async softDelete(id: string, userId: string, role: string, ipAddress?: string) {
    const existing = await deficiencyRepository.findById(id);
    if (!existing) throw AppError.notFound('Deficiencia no encontrada');
    const inst = await loadInstanceForAccess(existing.instanceId);
    await assertProjectAccess(inst.projectId, userId, role);

    const deleted = await prisma.$transaction(async (tx) => {
      const result = await deficiencyRepository.softDelete(id, tx);

      await writeAuditLog({
        userId,
        action: AuditAction.DELETE,
        entityType: 'ControlDeficiency',
        entityId: id,
        // Snapshot completo para trazabilidad COSO (deficiencia es evidencia de auditoría)
        previousValues: {
          numero: existing.numero,
          titulo: existing.titulo,
          deficiencyType: existing.deficiencyType,
          significatividad: existing.significatividad,
          componentId: existing.componentId,
          factorId: existing.factorId,
          condicion: existing.condicion,
          criterio: existing.criterio,
          causa: existing.causa,
          efecto: existing.efecto,
          recomendacion: existing.recomendacion,
          comentariosResponsables: existing.comentariosResponsables,
          opinionResponsables: existing.opinionResponsables,
          recomendacionAceptada: existing.recomendacionAceptada,
          fechaImplantacion: existing.fechaImplantacion,
        },
        ipAddress: ipAddress ?? null,
      }, { tx });

      return result;
    });
    await invalidateDashboardCache(inst.projectId);
    return deleted;
  }

  /**
   * Auto-populate desde respuestas con deficiencia (Tabla Nº 5 ≠ Ninguna).
   * - Idempotente: NO crea duplicados para responseId con deficiencia activa.
   * - Requiere diagnóstico VIGENTE: la significatividad se deriva del CPO del
   *   componente (Tabla Nº 6); sin diagnóstico → error (nunca CPO por defecto).
   * - Redacta condición/criterio (y causa para control inexistente) según §7.2.2 d.
   * - Asigna número correlativo H#/R# por proyecto (Tabla Nº 7).
   */
  async autoPopulateFromResponses(instanceId: string, userId: string, role: string, ipAddress?: string) {
    const inst = await loadInstanceForAccess(instanceId);
    await assertProjectAccess(inst.projectId, userId, role);

    const cpoMap = await loadCurrentCpoByComponent(instanceId);
    if (!cpoMap) {
      throw AppError.badRequest(
        'La instancia no tiene un diagnóstico vigente. Ejecute el diagnóstico antes de auto-poblar deficiencias: la significatividad se deriva del CPO del componente (G/CE-018 v2, Tabla Nº 6).',
      );
    }

    // Umbral de eficacia según la escala del cuestionario (BINARIA → 1)
    const tmpl = await prisma.questionnaireInstance.findFirst({
      where: { id: instanceId },
      select: { template: { select: { formCode: true, escala: true } } },
    });
    const formCode = tmpl?.template.formCode ?? null;
    let configured: number | null = null;
    if (tmpl?.template.escala !== 'BINARIA') {
      const cgrConfig = await prisma.fuzzyEngineConfig.findFirst({
        where: { component: { template: { instances: { some: { id: instanceId } } } } },
        select: { cgrBinaryThreshold: true },
      });
      configured = cgrConfig?.cgrBinaryThreshold ?? null;
    }
    const threshold = thresholdForEscala(tmpl?.template.escala, configured);

    // Respuestas con designAnswer != NA. Incluir las que ya tienen deficiencyType
    // ≠ NINGUNA Y las que tienen null (legacy) — para legacy se calcula on-the-fly.
    const responses = await prisma.questionResponse.findMany({
      where: {
        instanceId,
        designAnswer: { not: 'NA' },
        OR: [
          { deficiencyType: null },
          { deficiencyType: { not: DeficiencyType.NINGUNA } },
        ],
      },
      select: {
        id: true,
        deficiencyType: true,
        designAnswer: true,
        complianceScore: true,
        workPaperRef: true,
        workPaperRefDesign: true,
        mainQuestion: {
          select: {
            id: true,
            text: true,
            numero: true,
            orderIndex: true,
            factor: {
              select: {
                id: true,
                name: true,
                orderIndex: true,
                component: { select: { id: true, name: true, orderIndex: true } },
              },
            },
          },
        },
      },
    });

    if (responses.length === 0) {
      return { created: 0, skipped: 0, total: 0 };
    }

    // Orden del cuestionario: componente → factor → pregunta (numeración estable)
    responses.sort(
      (a, b) =>
        (a.mainQuestion.factor.component.orderIndex ?? 0) - (b.mainQuestion.factor.component.orderIndex ?? 0) ||
        (a.mainQuestion.factor.orderIndex ?? 0) - (b.mainQuestion.factor.orderIndex ?? 0) ||
        (a.mainQuestion.orderIndex ?? 0) - (b.mainQuestion.orderIndex ?? 0),
    );

    // Filtrar las que ya tienen deficiencia activa
    const existing = await prisma.controlDeficiency.findMany({
      where: { instanceId, deletedAt: null, responseId: { in: responses.map((r) => r.id) } },
      select: { responseId: true },
    });
    const existingResponseIds = new Set(existing.map((e) => e.responseId).filter(Boolean) as string[]);

    const toBackfill: Array<{ id: string; dtype: DeficiencyType }> = [];
    const drafts: Array<Omit<DeficiencyCreateData, 'numero'>> = [];
    for (const r of responses) {
      if (existingResponseIds.has(r.id)) continue;
      // Si deficiencyType es null (legacy), derivar on-the-fly
      let dtype = r.deficiencyType as DeficiencyType | null;
      if (dtype === null) {
        const derived = deriveDeficiencyTypeStr(r.designAnswer, r.complianceScore, threshold);
        if (derived && derived !== 'NINGUNA') {
          dtype = DeficiencyType[derived as DeficiencyTypeStr] ?? null;
          if (dtype) toBackfill.push({ id: r.id, dtype });
        }
      }
      if (dtype === null || dtype === DeficiencyType.NINGUNA) continue;

      const componentId = r.mainQuestion.factor.component.id;
      const significatividad = await deriveSignificatividad(instanceId, componentId, cpoMap);
      const draft = buildDeficiencyDraft({
        deficiencyType: dtype,
        questionText: r.mainQuestion.text,
        formCode,
        questionNumero: r.mainQuestion.numero,
        workPaperRef: r.workPaperRef,
        workPaperRefDesign: r.workPaperRefDesign,
      });
      drafts.push({
        instanceId,
        responseId: r.id,
        componentId,
        factorId: r.mainQuestion.factor.id,
        deficiencyType: dtype,
        significatividad,
        ...draft,
        auditorId: userId,
      });
    }

    // Backfill de respuestas legacy + alta masiva + AuditLog en UNA transacción:
    // si el AuditLog falla no queda ninguna deficiencia creada sin trazabilidad.
    const created = await prisma.$transaction(async (tx) => {
      // Backfill deficiencyType en respuestas legacy (one-shot)
      for (const b of toBackfill) {
        await tx.questionResponse.update({
          where: { id: b.id },
          data: { deficiencyType: b.dtype },
        });
      }

      if (drafts.length === 0) return 0;
      const base = await deficiencyRepository.maxNumeroInProject(inst.projectId, tx);
      const count = await deficiencyRepository.createMany(drafts.map((d, i) => ({ ...d, numero: base + i + 1 })), tx);

      await writeAuditLog({
        userId,
        action: AuditAction.CREATE,
        entityType: 'ControlDeficiency',
        entityId: instanceId,
        newValues: {
          autoPopulated: true,
          instanceId,
          created: count,
          skipped: existingResponseIds.size,
          numeros: `H${base + 1}–H${base + drafts.length}`,
          ...(toBackfill.length > 0 ? { backfilledResponses: toBackfill.length } : {}),
        },
        ipAddress: ipAddress ?? null,
      }, { tx });
      return count;
    }, { timeout: 30000 });

    if (created > 0) await invalidateDashboardCache(inst.projectId);
    return { created, skipped: existingResponseIds.size, total: responses.length };
  }
}

export const deficiencyService = new DeficiencyService();
