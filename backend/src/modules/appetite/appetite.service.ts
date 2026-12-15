import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import { accessibleClientIds, assertClientAccess } from '../../shared/utils/access.js';
import { appetiteRepository, type AppetiteFilters } from './appetite.repository.js';
import { AuditAction, ObjectiveCategory, AppetiteLevel } from '../../generated/prisma/client.js';
import type { CreateAppetiteInput, UpdateAppetiteInput } from './appetite.dto.js';
import {
  computeAppetiteComparison,
  residualScoreOf,
  type RiskExposureRow,
  type CategoryComparison,
  type ClientComparisonBreakdown,
} from './appetite.comparison.js';

/** Mensaje único para el conflicto de apetito duplicado (servicio + índice). */
const APPETITE_CONFLICT = 'Ya existe un apetito definido para esta categoría en la empresa';

/**
 * Traduce la violación del índice único parcial (Prisma P2002) a AppError.conflict
 * con mensaje en español, en vez de un 500 crudo. Defensa en profundidad: el índice
 * parcial de DB cubre la carrera TOCTOU que el findActive del servicio no atrapa.
 */
function asAppetiteConflict(err: unknown): never {
  if (err && typeof err === 'object' && (err as { code?: string }).code === 'P2002') {
    throw AppError.conflict(APPETITE_CONFLICT);
  }
  throw err;
}

/** 409 de optimistic locking (forma/código estables: el frontend depende de STALE_VERSION). */
function staleAppetite(): AppError {
  return new AppError(
    'El apetito fue modificado por otro usuario. Refresca la página y vuelve a intentar.',
    409,
    'STALE_VERSION',
  );
}

export class AppetiteService {
  async createAppetite(dto: CreateAppetiteInput, userId: string, ipAddress?: string) {
    const client = await prisma.client.findFirst({
      where: { id: dto.clientId, deletedAt: null },
      select: { id: true },
    });
    if (!client) throw AppError.notFound('Empresa no encontrada');

    // Unicidad a nivel servicio: un apetito activo por (cliente, categoría)
    const duplicate = await appetiteRepository.findActive(dto.clientId, dto.category as ObjectiveCategory);
    if (duplicate) {
      throw AppError.conflict(APPETITE_CONFLICT);
    }

    // Mutación + AuditLog atómicos. P2002 aborta la tx → se traduce a 409 fuera de ella.
    return prisma
      .$transaction(async (tx) => {
        const created = await appetiteRepository.create(
          {
            clientId: dto.clientId,
            category: dto.category as ObjectiveCategory,
            level: dto.level as AppetiteLevel,
            maxExposureScore: dto.maxExposureScore,
            statement: dto.statement ?? null,
          },
          tx,
        );

        await writeAuditLog(
          {
            userId,
            action: AuditAction.CREATE,
            entityType: 'RiskAppetite',
            entityId: created.id,
            newValues: {
              clientId: dto.clientId,
              category: dto.category,
              level: dto.level,
              maxExposureScore: dto.maxExposureScore,
            },
            ipAddress: ipAddress ?? null,
          },
          { tx },
        );

        return created;
      })
      .catch(asAppetiteConflict);
  }

  async updateAppetite(id: string, dto: UpdateAppetiteInput, userId: string, ipAddress?: string) {
    const existing = await appetiteRepository.findById(id);
    if (!existing) throw AppError.notFound('Apetito no encontrado');

    // Fast-fail (la garantía real es el UPDATE condicional del repositorio)
    if (existing.version !== dto.expectedVersion) throw staleAppetite();

    // Si cambia la categoría, validar que no choque con otro apetito activo
    if (dto.category !== undefined && dto.category !== existing.category) {
      const duplicate = await appetiteRepository.findActive(existing.clientId, dto.category as ObjectiveCategory);
      if (duplicate && duplicate.id !== id) {
        throw AppError.conflict(APPETITE_CONFLICT);
      }
    }

    const data: Parameters<typeof appetiteRepository.update>[1] = {};
    if (dto.category !== undefined) data.category = dto.category as ObjectiveCategory;
    if (dto.level !== undefined) data.level = dto.level as AppetiteLevel;
    if (dto.maxExposureScore !== undefined) data.maxExposureScore = dto.maxExposureScore;
    if (dto.statement !== undefined) data.statement = dto.statement ?? null;

    // Mutación + AuditLog atómicos. P2002 aborta la tx → se traduce a 409 fuera de ella.
    return prisma
      .$transaction(async (tx) => {
        const updated = await appetiteRepository.update(id, data, dto.expectedVersion, tx);
        if (!updated) throw staleAppetite();

        if (Object.keys(data).length > 0) {
          await writeAuditLog(
            {
              userId,
              action: AuditAction.UPDATE,
              entityType: 'RiskAppetite',
              entityId: id,
              previousValues: {
                category: existing.category,
                level: existing.level,
                maxExposureScore: existing.maxExposureScore,
              },
              newValues: JSON.parse(JSON.stringify(data)),
              ipAddress: ipAddress ?? null,
            },
            { tx },
          );
        }

        return updated;
      })
      .catch(asAppetiteConflict);
  }

  /**
   * Lista apetitos. Tenancy: roles no globales solo ven apetitos de clientes con
   * al menos un proyecto accesible (asignado). Sin userId/role → sin filtro (uso interno).
   */
  async findAppetites(filters: AppetiteFilters, cursor?: string, limit = 25, userId?: string, role?: string) {
    const clientIds = userId && role ? await accessibleClientIds(userId, role) : null;
    return appetiteRepository.findAll({ ...filters, clientIds }, cursor, limit);
  }

  async findById(id: string, userId?: string, role?: string) {
    const result = await appetiteRepository.findById(id);
    if (!result) throw AppError.notFound('Apetito no encontrado');
    if (userId && role) await assertClientAccess(result.clientId, userId, role);
    return result;
  }

  async deleteAppetite(id: string, userId: string, ipAddress?: string) {
    const existing = await appetiteRepository.findById(id);
    if (!existing) throw AppError.notFound('Apetito no encontrado');

    await prisma.$transaction(async (tx) => {
      await appetiteRepository.softDelete(id, tx);
      await writeAuditLog(
        {
          userId,
          action: AuditAction.DELETE,
          entityType: 'RiskAppetite',
          entityId: id,
          previousValues: { category: existing.category, level: existing.level, maxExposureScore: existing.maxExposureScore },
          newValues: { deletedAt: new Date().toISOString() },
          ipAddress: ipAddress ?? null,
        },
        { tx },
      );
    });
  }

  // ── COSO ERM comp 8 — exposición vs apetito (lógica centralizada) ──

  /** Apetito activo del cliente → Map<categoría, maxExposureScore>. */
  private async _appetiteMap(clientId: string): Promise<Map<ObjectiveCategory, number>> {
    const rows = await prisma.riskAppetite.findMany({
      where: { clientId, deletedAt: null },
      select: { category: true, maxExposureScore: true },
    });
    return new Map(rows.map((r) => [r.category, r.maxExposureScore]));
  }

  /** Riesgos del proyecto aplanados a filas de exposición (categoría + residual + tolerancia). */
  private async _projectExposureRows(projectId: string): Promise<RiskExposureRow[]> {
    const risks = await prisma.risk.findMany({
      where: { projectId, deletedAt: null },
      select: {
        probability: true, impact: true, residualProbability: true, residualImpact: true,
        objective: { select: { category: true, toleranceThreshold: true, deletedAt: true } },
      },
    });
    return risks.map((r) => {
      // Objetivo soft-deleted → tratar el riesgo como SIN objetivo (no contamina la categoría).
      const obj = r.objective && r.objective.deletedAt == null ? r.objective : null;
      return {
        category: obj?.category ?? null,
        residualScore: residualScoreOf(r),
        toleranceThreshold: obj?.toleranceThreshold ?? null,
      };
    });
  }

  /**
   * Comparación OPERATIVA a nivel de proyecto (fuente de verdad). Un proyecto →
   * sin doble conteo. Reusa computeAppetiteComparison.
   */
  async computeProjectPortfolio(projectId: string): Promise<CategoryComparison[]> {
    const project = await prisma.auditProject.findFirst({
      where: { id: projectId, deletedAt: null },
      select: { id: true, clientId: true },
    });
    if (!project) throw AppError.notFound('Proyecto no encontrado');

    const [rows, appetiteMap] = await Promise.all([
      this._projectExposureRows(projectId),
      this._appetiteMap(project.clientId),
    ]);
    return computeAppetiteComparison(rows, appetiteMap);
  }

  /**
   * Para /risks/:id/exposure: campos de apetito de la categoría de UN riesgo
   * (categoryMaxResidualScore / appetiteMaxExposureScore / withinAppetite).
   * Reusa la MISMA función vía computeProjectPortfolio (sin objetivo → todo null).
   */
  async getRiskAppetiteFields(projectId: string, category: ObjectiveCategory | null) {
    if (!category) {
      return { categoryMaxResidualScore: null, appetiteMaxExposureScore: null, withinAppetite: null };
    }
    const portfolio = await this.computeProjectPortfolio(projectId);
    const row = portfolio.find((c) => c.category === category);
    return {
      categoryMaxResidualScore: row?.maxResidualScore ?? null,
      appetiteMaxExposureScore: row?.appetiteMaxExposureScore ?? null,
      withinAppetite: row?.withinAppetite ?? null,
    };
  }

  /**
   * Lectura INFORMATIVA por cliente: "agregado de proyectos ACTIVOS del cliente".
   * Anti-doble-conteo: solo proyectos no borrados y status != CERRADO; rollup por
   * categoría vía MÁX (no suma); bandera de solapamiento de periodo por categoría.
   */
  async computeClientComparison(clientId: string) {
    const client = await prisma.client.findFirst({
      where: { id: clientId, deletedAt: null },
      select: { id: true },
    });
    if (!client) throw AppError.notFound('Empresa no encontrada');

    const projects = await prisma.auditProject.findMany({
      where: { clientId, deletedAt: null, status: { not: 'CERRADO' } },
      select: { id: true, name: true, evaluationPeriodStart: true, evaluationPeriodEnd: true },
    });

    const appetiteMap = await this._appetiteMap(clientId);

    // Desglose por (categoría, proyecto): cada Risk cuenta una sola vez (pertenece a un proyecto).
    const breakdown: ClientComparisonBreakdown[] = [];
    for (const p of projects) {
      const rows = await this._projectExposureRows(p.id);
      const perCat = computeAppetiteComparison(rows, appetiteMap);
      for (const c of perCat) {
        breakdown.push({
          category: c.category,
          projectId: p.id,
          projectName: p.name,
          evaluationPeriod: {
            start: p.evaluationPeriodStart.toISOString().slice(0, 10),
            end: p.evaluationPeriodEnd.toISOString().slice(0, 10),
          },
          maxResidualScore: c.maxResidualScore,
        });
      }
    }

    // Rollup por categoría vía MÁX (no suma) + bandera de solapamiento de periodos.
    const cats = Array.from(new Set(breakdown.map((b) => b.category)));
    const byCategory = cats.map((category) => {
      const items = breakdown.filter((b) => b.category === category);
      const maxResidualScore = items.reduce((m, b) => Math.max(m, b.maxResidualScore), 0);
      const appetiteMaxExposureScore = appetiteMap.get(category) ?? null;
      const withinAppetite = appetiteMaxExposureScore != null ? maxResidualScore <= appetiteMaxExposureScore : null;
      // Solapamiento: dos proyectos de la categoría con periodos que se cruzan
      let solapamiento = false;
      for (let i = 0; i < items.length && !solapamiento; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i]!.evaluationPeriod;
          const b = items[j]!.evaluationPeriod;
          if (a.start <= b.end && b.start <= a.end) { solapamiento = true; break; }
        }
      }
      return { category, maxResidualScore, appetiteMaxExposureScore, withinAppetite, solapamiento, projects: items.length };
    }).sort((a, b) => a.category.localeCompare(b.category));

    return {
      scope: 'Agregado de proyectos activos del cliente (status ≠ CERRADO). Rollup por máximo; no mezcla periodos.',
      byCategory,
      breakdown,
    };
  }

  /**
   * Resumen ERM a nivel PORTAFOLIO (todos los proyectos activos del sistema).
   * Reusa computeProjectPortfolio por proyecto (el apetito se evalúa contra el
   * cliente de cada proyecto, no uno global). Agrega por categoría con MÁX residual
   * y cuenta cuántos proyectos exceden el apetito de su cliente ("sobre apetito").
   * Lectura aditiva para el dashboard ejecutivo; no toca el motor.
   */
  /** @param projectIds null = global (ADMIN/GERENTE); array = solo proyectos accesibles. */
  async computeErmOverview(projectIds: string[] | null = null) {
    const projects = await prisma.auditProject.findMany({
      where: {
        deletedAt: null,
        status: { not: 'CERRADO' },
        ...(projectIds === null ? {} : { id: { in: projectIds } }),
      },
      select: { id: true },
    });

    type Agg = {
      category: ObjectiveCategory;
      maxResidualScore: number;
      projectsOverAppetite: number;
      projectsWithAppetite: number;
      totalProjects: number;
      totalRisks: number;
      countOverTolerance: number;
    };
    const map = new Map<ObjectiveCategory, Agg>();

    for (const p of projects) {
      const perCat = await this.computeProjectPortfolio(p.id);
      for (const c of perCat) {
        const a = map.get(c.category) ?? {
          category: c.category, maxResidualScore: 0, projectsOverAppetite: 0,
          projectsWithAppetite: 0, totalProjects: 0, totalRisks: 0, countOverTolerance: 0,
        };
        a.maxResidualScore = Math.max(a.maxResidualScore, c.maxResidualScore); // MÁX, nunca suma
        a.totalProjects += 1;
        a.totalRisks += c.totalRisks;
        a.countOverTolerance += c.countOverTolerance;
        if (c.appetiteMaxExposureScore != null) a.projectsWithAppetite += 1;
        if (c.withinAppetite === false) a.projectsOverAppetite += 1;
        map.set(c.category, a);
      }
    }

    const byCategory = Array.from(map.values()).sort((a, b) => a.category.localeCompare(b.category));
    const cellsOverAppetite = byCategory.reduce((s, c) => s + c.projectsOverAppetite, 0);
    const categoriesOverAppetite = byCategory.filter((c) => c.projectsOverAppetite > 0).length;

    return {
      scope: 'Agregado de proyectos activos (status ≠ CERRADO). Máx residual por categoría; "sobre apetito" = nº de proyectos que exceden el apetito de su cliente.',
      projectsActive: projects.length,
      byCategory,
      totals: { categoriesOverAppetite, cellsOverAppetite },
    };
  }
}

export const appetiteService = new AppetiteService();
