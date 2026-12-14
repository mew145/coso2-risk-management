/**
 * Acceso a datos para el cálculo CGR a nivel proyecto (informes oficiales + dashboard).
 * Usa SOLO diagnósticos vigentes (supersededAt = null) de instancias no eliminadas.
 */
import { prisma } from '../../config/prisma.js';
import { computeProjectCPO, type ProjectCpoInstanceInput, type ProjectCpoResult } from './cgr-project-cpo.js';

/** Select reutilizable: instancia + plantilla + diagnóstico vigente más reciente. */
export const currentDiagnosisInstanceSelect = {
  id: true,
  template: { select: { formCode: true, name: true, escala: true } },
  diagnoses: {
    where: { supersededAt: null },
    orderBy: { createdAt: 'desc' as const },
    take: 1,
    select: { cgrEvaluation: true, createdAt: true },
  },
} as const;

export function toCpoInputs(
  instances: Array<{
    id: string;
    template: { formCode: string; name: string };
    diagnoses: Array<{ cgrEvaluation: unknown }>;
  }>,
): ProjectCpoInstanceInput[] {
  return instances.map((i) => ({
    instanceId: i.id,
    formCode: i.template.formCode,
    templateName: i.template.name,
    cgrEvaluation: i.diagnoses[0]?.cgrEvaluation ?? null,
  }));
}

export async function loadProjectCPO(projectId: string): Promise<ProjectCpoResult> {
  const instances = await prisma.questionnaireInstance.findMany({
    where: { projectId, deletedAt: null },
    select: currentDiagnosisInstanceSelect,
  });
  return computeProjectCPO(toCpoInputs(instances));
}

export interface FechaEmision {
  fecha: Date;
  /** true si proviene de la aprobación del Informe Final (fecha definitiva del ciclo) */
  definitiva: boolean;
  nota: string;
}

/**
 * Fecha de emisión ÚNICA por ciclo de informe del proyecto (§7.2.1 c y §7.2.2 c:
 * la fecha del Informe Analítico debe coincidir con la del Informe Ejecutivo).
 *
 * Fuente primaria: columna `AuditProject.fechaEmisionInforme`, que fija
 * `changeReportStage` (INFORME_BORRADOR → provisional si no existía; INFORME_FINAL →
 * fecha definitiva). Es definitiva si el proyecto ya está en INFORME_FINAL o ENTREGADO.
 *
 * Fallback para proyectos anteriores a la columna: se deriva de la trazabilidad del
 * ciclo de informe (AuditLog de AuditProject.reportStage):
 *   1. Fecha en que el proyecto pasó a INFORME_FINAL (definitiva).
 *   2. Si aún no hay informe final: fecha en que pasó a INFORME_BORRADOR (borrador).
 *   3. Si no hay ninguna: fecha actual (borrador).
 * Ambos informes usan esta misma función, por lo que siempre coinciden.
 */
export async function resolveFechaEmision(projectId: string): Promise<FechaEmision> {
  const project = await prisma.auditProject.findUnique({
    where: { id: projectId },
    select: { fechaEmisionInforme: true, reportStage: true },
  });
  if (project?.fechaEmisionInforme) {
    const definitiva = project.reportStage === 'INFORME_FINAL' || project.reportStage === 'ENTREGADO';
    return {
      fecha: project.fechaEmisionInforme,
      definitiva,
      nota: definitiva
        ? 'Fecha de aprobación del Informe Final en el ciclo de informe del proyecto.'
        : 'BORRADOR: fecha de inicio de la redacción del informe; la fecha definitiva será la de aprobación del Informe Final.',
    };
  }

  const findStage = (stage: string) =>
    prisma.auditLog.findFirst({
      where: {
        entityType: 'AuditProject',
        entityId: projectId,
        newValues: { path: ['reportStage'], equals: stage },
      },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });

  const final = await findStage('INFORME_FINAL');
  if (final) {
    return {
      fecha: final.createdAt,
      definitiva: true,
      nota: 'Fecha de aprobación del Informe Final en el ciclo de informe del proyecto.',
    };
  }
  const borrador = await findStage('INFORME_BORRADOR');
  if (borrador) {
    return {
      fecha: borrador.createdAt,
      definitiva: false,
      nota: 'BORRADOR: fecha de inicio de la redacción del informe; la fecha definitiva será la de aprobación del Informe Final.',
    };
  }
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  return {
    fecha: hoy,
    definitiva: false,
    nota: 'BORRADOR: el ciclo de informe no registra fecha de emisión; la fecha definitiva será la de aprobación del Informe Final.',
  };
}
