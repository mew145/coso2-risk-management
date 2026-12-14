import { prisma } from '../../config/prisma.js';
import { AppError } from '../errors/appError.js';

/**
 * Verifica si un usuario tiene acceso a un proyecto.
 *
 * Reglas:
 * - ADMIN, GERENTE → acceso total a cualquier proyecto
 * - SUPERVISOR, AUDITOR, CONSULTOR → solo si están asignados como
 *   manager, supervisor o auditor del proyecto
 *
 * Lanza AppError.forbidden si no tiene acceso.
 */
export async function assertProjectAccess(
  projectId: string,
  userId: string,
  role: string,
): Promise<void> {
  // ADMIN y GERENTE tienen acceso global
  if (role === 'ADMIN' || role === 'GERENTE') return;

  const project = await prisma.auditProject.findFirst({
    where: { id: projectId, deletedAt: null },
    select: {
      managerId: true,
      supervisorId: true,
      auditors: { select: { auditorId: true } },
    },
  });

  if (!project) {
    throw AppError.notFound('Proyecto no encontrado');
  }

  const assignedIds = new Set([
    project.managerId,
    project.supervisorId,
    ...project.auditors.map((a) => a.auditorId),
  ]);

  if (!assignedIds.has(userId)) {
    throw AppError.forbidden('No tiene acceso a este proyecto');
  }
}

/**
 * Versión que retorna boolean en lugar de throw. Útil para filtrar listas.
 */
export async function hasProjectAccess(
  projectId: string,
  userId: string,
  role: string,
): Promise<boolean> {
  try {
    await assertProjectAccess(projectId, userId, role);
    return true;
  } catch {
    return false;
  }
}

/** Roles con acceso global a todos los proyectos. */
export function isGlobalRole(role: string | undefined | null): boolean {
  return role === 'ADMIN' || role === 'GERENTE';
}

/**
 * IDs de proyectos (no eliminados) a los que el usuario tiene acceso.
 * Retorna `null` para roles globales (ADMIN/GERENTE) → sin filtro.
 * Para el resto: proyectos donde es manager, supervisor o auditor asignado.
 */
export async function accessibleProjectIds(
  userId: string,
  role: string,
): Promise<string[] | null> {
  if (isGlobalRole(role)) return null;
  const projects = await prisma.auditProject.findMany({
    where: {
      deletedAt: null,
      OR: [
        { managerId: userId },
        { supervisorId: userId },
        { auditors: { some: { auditorId: userId } } },
      ],
    },
    select: { id: true },
  });
  return projects.map((p) => p.id);
}

/**
 * Fragmento `where` para filtrar por projectId accesible. `{}` para roles globales.
 * Uso: `where: { ...(await projectScopeWhere(userId, role)), deletedAt: null }`.
 */
export async function projectScopeWhere(
  userId: string,
  role: string,
  field = 'projectId',
): Promise<Record<string, unknown>> {
  const ids = await accessibleProjectIds(userId, role);
  if (ids === null) return {};
  return { [field]: { in: ids } };
}

/**
 * Verifica acceso a una instancia de cuestionario (vía su proyecto).
 * Retorna la instancia mínima (id, projectId, auditorId, templateId, status).
 */
export async function assertInstanceAccess(
  instanceId: string,
  userId: string,
  role: string,
) {
  const instance = await prisma.questionnaireInstance.findFirst({
    where: { id: instanceId, deletedAt: null },
    select: { id: true, projectId: true, auditorId: true, templateId: true, status: true },
  });
  if (!instance) throw AppError.notFound('Instancia no encontrada');
  await assertProjectAccess(instance.projectId, userId, role);
  return instance;
}

/**
 * Verifica acceso a un cliente: roles globales siempre; el resto solo si
 * tiene al menos un proyecto accesible de ese cliente.
 */
export async function assertClientAccess(
  clientId: string,
  userId: string,
  role: string,
): Promise<void> {
  if (isGlobalRole(role)) return;
  const ids = await accessibleProjectIds(userId, role);
  const count = await prisma.auditProject.count({
    where: { clientId, deletedAt: null, id: { in: ids ?? [] } },
  });
  if (count === 0) throw AppError.forbidden('No tiene acceso a este cliente');
}

/** Verifica acceso a cada uno de los proyectos indicados. */
export async function assertProjectsAccess(
  projectIds: string[],
  userId: string,
  role: string,
): Promise<void> {
  if (isGlobalRole(role)) return;
  for (const pid of new Set(projectIds)) {
    await assertProjectAccess(pid, userId, role);
  }
}

/**
 * IDs de clientes con al menos un proyecto accesible para el usuario.
 * Retorna `null` para roles globales (ADMIN/GERENTE) → sin filtro.
 */
export async function accessibleClientIds(
  userId: string,
  role: string,
): Promise<string[] | null> {
  const ids = await accessibleProjectIds(userId, role);
  if (ids === null) return null;
  if (ids.length === 0) return [];
  const rows = await prisma.auditProject.findMany({
    where: { id: { in: ids }, deletedAt: null },
    select: { clientId: true },
    distinct: ['clientId'],
  });
  return rows.map((r) => r.clientId);
}

/**
 * Orden del ciclo de informe (AuditProject.reportStage). Usado para gating por etapa
 * (ej. CONSULTOR solo accede a informes CGR desde INFORME_REVISADO).
 */
export const REPORT_STAGE_ORDER = [
  'PENDIENTE',
  'EVALUACION_COMPLETA',
  'INFORME_BORRADOR',
  'INFORME_REVISADO',
  'INFORME_FINAL',
  'ENTREGADO',
] as const;

/** true si `stage` es igual o posterior a `min` en el ciclo de informe. */
export function isReportStageAtLeast(stage: string | null | undefined, min: (typeof REPORT_STAGE_ORDER)[number]): boolean {
  if (!stage) return false;
  const i = REPORT_STAGE_ORDER.indexOf(stage as (typeof REPORT_STAGE_ORDER)[number]);
  return i >= 0 && i >= REPORT_STAGE_ORDER.indexOf(min);
}
