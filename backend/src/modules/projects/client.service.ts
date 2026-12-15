import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import { accessibleProjectIds, assertClientAccess } from '../../shared/utils/access.js';
import { clientRepository } from './client.repository.js';
import { computeProjectCPO } from '../reports/cgr-project-cpo.js';
import { currentDiagnosisInstanceSelect, toCpoInputs } from '../reports/cgr-project-data.js';
import type { CreateClientInput, UpdateClientInput } from './client.dto.js';

export class ClientService {
  async createClient(dto: CreateClientInput, userId: string, ipAddress?: string) {
    const existing = await clientRepository.findByNit(dto.nit);
    if (existing) {
      throw AppError.conflict('Ya existe una empresa con este NIT');
    }

    return prisma.$transaction(async (tx) => {
      const client = await clientRepository.create(dto, tx);

      await writeAuditLog({
          userId,
          action: 'CREATE',
          entityType: 'Client',
          entityId: client.id,
          newValues: { businessName: dto.businessName, nit: dto.nit },
          ipAddress: ipAddress ?? null,
        }, { tx });

      return client;
    });
  }

  async updateClient(id: string, dto: UpdateClientInput, userId: string, ipAddress?: string) {
    const existing = await clientRepository.findById(id);
    if (!existing) {
      throw AppError.notFound('Empresa no encontrada');
    }

    if (dto.nit && dto.nit !== existing.nit) {
      const nitTaken = await clientRepository.findByNit(dto.nit);
      if (nitTaken) {
        throw AppError.conflict('Ya existe una empresa con este NIT');
      }
    }

    const previousValues: Record<string, string | null> = {};
    const newValues: Record<string, string | null> = {};

    for (const key of ['businessName', 'nit', 'address', 'sector', 'contactPerson', 'phone', 'email'] as const) {
      if (dto[key] !== undefined && dto[key] !== existing[key]) {
        previousValues[key] = (existing[key] as string | null) ?? null;
        newValues[key] = (dto[key] as string | null) ?? null;
      }
    }

    return prisma.$transaction(async (tx) => {
      const client = await clientRepository.update(id, dto, tx);

      if (Object.keys(newValues).length > 0) {
        await writeAuditLog({
            userId,
            action: 'UPDATE',
            entityType: 'Client',
            entityId: id,
            previousValues,
            newValues,
            ipAddress: ipAddress ?? null,
          }, { tx });
      }

      return client;
    });
  }

  async deleteClient(id: string, userId: string, ipAddress?: string) {
    const existing = await clientRepository.findById(id);
    if (!existing) {
      throw AppError.notFound('Empresa no encontrada');
    }

    const hasProjects = await clientRepository.hasProjects(id);
    if (hasProjects) {
      throw AppError.badRequest('No se puede eliminar una empresa con proyectos asociados');
    }

    await prisma.$transaction(async (tx) => {
      await clientRepository.softDelete(id, tx);

      await writeAuditLog({
          userId,
          action: 'DELETE',
          entityType: 'Client',
          entityId: id,
          previousValues: { businessName: existing.businessName, nit: existing.nit },
          newValues: { deletedAt: new Date().toISOString() },
          ipAddress: ipAddress ?? null,
        }, { tx });
    });
  }

  async findClients(search?: string, cursor?: string, limit = 25, userId?: string, role?: string) {
    // Tenancy: roles no globales solo ven empresas con al menos un proyecto accesible
    const allowedProjectIds = userId && role ? await accessibleProjectIds(userId, role) : null;
    return clientRepository.findAll(search, cursor, limit, allowedProjectIds);
  }

  async findById(id: string, userId?: string, role?: string) {
    const client = await clientRepository.findByIdWithProjects(id);
    if (!client) {
      throw AppError.notFound('Empresa no encontrada');
    }
    if (userId && role) {
      await assertClientAccess(id, userId, role);
      // Solo los proyectos visibles para el usuario
      const allowed = await accessibleProjectIds(userId, role);
      if (allowed !== null) {
        const set = new Set(allowed);
        return { ...client, projects: client.projects.filter((p) => set.has(p.id)) };
      }
    }
    return client;
  }

  /**
   * Métricas de madurez histórica del cliente: CPO por proyecto (último diagnóstico
   * de cada instancia, promediado), tendencia, distribución por estado y total de auditorías.
   */
  async getMetrics(id: string, userId?: string, role?: string) {
    const client = await clientRepository.findById(id);
    if (!client) throw AppError.notFound('Empresa no encontrada');
    if (userId && role) await assertClientAccess(id, userId, role);

    const projects = await prisma.auditProject.findMany({
      where: { clientId: id, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        name: true,
        status: true,
        reportStage: true,
        createdAt: true,
        evaluationPeriodEnd: true,
        // Solo instancias vigentes con su diagnóstico vigente (supersededAt null)
        questionnaires: {
          where: { deletedAt: null },
          select: currentDiagnosisInstanceSelect,
        },
      },
    });

    const nivelOf = (cpo: number) =>
      cpo >= 0.67 ? 'EFICAZ' : cpo >= 0.34 ? 'EFICAZ_CON_SALVEDADES' : 'INEFICAZ';

    const byStatus: Record<string, number> = {};
    const perProject: Array<{
      projectId: string; name: string; status: string; reportStage: string;
      date: Date; cpo: number | null; nivel: string | null;
    }> = [];

    let cpoSum = 0;
    let evaluatedProjects = 0;
    let lastEvaluation: Date | null = null;

    for (const p of projects) {
      byStatus[p.status] = (byStatus[p.status] ?? 0) + 1;

      // Mismo cálculo PCI que el Informe Ejecutivo CGR / dashboard (FC + F-6209..F-6213)
      const pci = computeProjectCPO(toCpoInputs(p.questionnaires));
      const cpo = pci.cpo;
      let pLast: Date | null = null;
      for (const inst of p.questionnaires) {
        const d = inst.diagnoses[0];
        if (d && (!pLast || d.createdAt > pLast)) pLast = d.createdAt;
      }
      if (cpo !== null) {
        cpoSum += cpo;
        evaluatedProjects += 1;
        if (pLast && (!lastEvaluation || pLast > lastEvaluation)) lastEvaluation = pLast;
      }
      perProject.push({
        projectId: p.id,
        name: p.name,
        status: p.status,
        reportStage: p.reportStage,
        date: pLast ?? p.evaluationPeriodEnd ?? p.createdAt,
        cpo,
        nivel: cpo !== null ? (pci.nivel ?? nivelOf(cpo)) : null,
      });
    }

    const avgCpo = evaluatedProjects > 0 ? Math.round((cpoSum / evaluatedProjects) * 10000) / 10000 : null;

    return {
      clientId: id,
      totalProjects: projects.length,
      evaluatedProjects,
      avgCpo,
      avgNivel: avgCpo !== null ? nivelOf(avgCpo) : null,
      lastEvaluation,
      byStatus,
      // serie cronológica de CPO (solo proyectos evaluados) para tendencia
      trend: perProject.filter((p) => p.cpo !== null).map((p) => ({ name: p.name, date: p.date, cpo: p.cpo })),
      perProject,
    };
  }
}

export const clientService = new ClientService();
