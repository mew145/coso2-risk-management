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
