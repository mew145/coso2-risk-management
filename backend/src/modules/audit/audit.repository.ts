import { AuditAction } from '../../generated/prisma/client.js';
import { prisma } from '../../config/prisma.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';
import { auditCore, computeHash, GENESIS } from '../../shared/utils/audit.js';

export interface AuditLogFilters {
  entityType?: string;
  action?: AuditAction;
  userId?: string;
  actorEmail?: string;
  dateFrom?: string;
  dateTo?: string;
}

const auditLogSelect = {
  id: true,
  action: true,
  entityType: true,
  entityId: true,
  previousValues: true,
  newValues: true,
  ipAddress: true,
  metadata: true,
  createdAt: true,
  seq: true,
  prevHash: true,
  hash: true,
  chainVersion: true,
  actorName: true,
  actorEmail: true,
  actorRole: true,
  userAgent: true,
  sessionId: true,
  requestId: true,
  reason: true,
  user: {
    select: { id: true, email: true, fullName: true },
  },
} as const;

type RawRow = { seq: bigint | null } & Record<string, unknown>;
/** Convierte seq BigInt → string (res.json no serializa BigInt). */
function safe<T extends RawRow>(row: T) {
  return { ...row, seq: row.seq === null ? null : row.seq.toString() };
}

function buildWhere(f: AuditLogFilters): Record<string, unknown> {
  const where: Record<string, unknown> = {};
  if (f.entityType) where.entityType = f.entityType;
  if (f.action) where.action = f.action;
  if (f.userId) where.userId = f.userId;
  if (f.actorEmail) where.actorEmail = f.actorEmail;
  if (f.dateFrom || f.dateTo) {
    const range: Record<string, Date> = {};
    if (f.dateFrom) range.gte = new Date(f.dateFrom);
    if (f.dateTo) range.lte = new Date(f.dateTo);
    where.createdAt = range;
  }
  return where;
}

export class AuditLogRepository {
  async findById(id: string) {
    const row = await prisma.auditLog.findFirst({ where: { id }, select: auditLogSelect });
    return row ? safe(row) : null;
  }

  async findAll(filters: AuditLogFilters, cursor?: string, limit = 25) {
    const where = buildWhere(filters);
    const cursorArgs = buildCursorArgs({ cursor, limit });
    const [items, totalCount] = await Promise.all([
      prisma.auditLog.findMany({ where, select: auditLogSelect, ...cursorArgs }),
      prisma.auditLog.count({ where }),
    ]);
    return buildPaginatedResult(items.map(safe), limit, totalCount);
  }

  /** Historial cronológico de UNA entidad. */
  async findByEntity(entityType: string, entityId: string, cursor?: string, limit = 25) {
    const where = { entityType, entityId };
    const cursorArgs = buildCursorArgs({ cursor, limit });
    const [items, totalCount] = await Promise.all([
      prisma.auditLog.findMany({ where, select: auditLogSelect, ...cursorArgs }),
      prisma.auditLog.count({ where }),
    ]);
    return buildPaginatedResult(items.map(safe), limit, totalCount);
  }

  // ── Export (sin cambios de contrato; seq no se exporta) ──
  async *streamExport(filters: AuditLogFilters, totalLimit: number, batchSize = 500) {
    const where = buildWhere(filters);
    let cursor: string | undefined;
    let yielded = 0;
    while (yielded < totalLimit) {
      const take = Math.min(batchSize, totalLimit - yielded);
      const batch = await prisma.auditLog.findMany({
        where, select: auditLogSelect, orderBy: { createdAt: 'desc' }, take,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      });
      if (batch.length === 0) return;
      yield batch.map(safe);
      yielded += batch.length;
      const last = batch[batch.length - 1];
      if (!last || batch.length < take) return;
      cursor = last.id;
    }
  }

  // ── Verificación de la cadena ──
  async verifyChain(): Promise<{
    status: 'INTACT' | 'BROKEN' | 'EMPTY';
    totalChained: number;
    verifiedUpTo: string | null;
    firstBrokenSeq: string | null;
  }> {
    const total = await prisma.auditLog.count({ where: { seq: { not: null } } });
    if (total === 0) return { status: 'EMPTY', totalChained: 0, verifiedUpTo: null, firstBrokenSeq: null };

    let prevHash = GENESIS;
    let verifiedUpTo: string | null = null;
    let lastSeq: bigint | null = null;
    const batchSize = 1000;

    interface VerifyRow {
      seq: bigint; hash: string | null; prevHash: string | null;
      userId: string; action: string; entityType: string; entityId: string;
      previousValues: unknown; newValues: unknown; metadata: unknown; reason: string | null;
      actorEmail: string | null; actorRole: string | null; ipAddress: string | null;
      userAgent: string | null; sessionId: string | null; requestId: string | null; createdAt: Date;
    }

    for (;;) {
      const batch = (await prisma.auditLog.findMany({
        where: { seq: lastSeq === null ? { not: null } : { gt: lastSeq } },
        orderBy: { seq: 'asc' },
        take: batchSize,
        select: {
          seq: true, hash: true, prevHash: true, userId: true, action: true, entityType: true, entityId: true,
          previousValues: true, newValues: true, metadata: true, reason: true,
          actorEmail: true, actorRole: true, ipAddress: true, userAgent: true, sessionId: true, requestId: true, createdAt: true,
        },
      })) as unknown as VerifyRow[];
      if (batch.length === 0) break;
      for (const r of batch) {
        const expected = computeHash(auditCore(r as never), prevHash);
        if (r.prevHash !== prevHash || r.hash !== expected) {
          return { status: 'BROKEN', totalChained: total, verifiedUpTo, firstBrokenSeq: r.seq!.toString() };
        }
        prevHash = r.hash!;
        verifiedUpTo = r.seq!.toString();
        lastSeq = r.seq;
      }
      if (batch.length < batchSize) break;
    }
    return { status: 'INTACT', totalChained: total, verifiedUpTo, firstBrokenSeq: null };
  }

  // ── Estadísticas para el dashboard de trazabilidad ──
  async stats(dateFrom?: string, dateTo?: string) {
    const where = buildWhere({ dateFrom, dateTo });
    const [byAction, byEntity, topActors, total] = await Promise.all([
      prisma.auditLog.groupBy({ by: ['action'], where, _count: { _all: true } }),
      prisma.auditLog.groupBy({ by: ['entityType'], where, _count: { _all: true }, orderBy: { _count: { entityType: 'desc' } }, take: 10 }),
      prisma.auditLog.groupBy({ by: ['userId'], where, _count: { _all: true }, orderBy: { _count: { userId: 'desc' } }, take: 8 }),
      prisma.auditLog.count({ where }),
    ]);

    // Resolver nombre/email del actor por userId (los backfilleados no tienen actorEmail denormalizado)
    const actorIds = topActors.map((t) => t.userId).filter((id): id is string => !!id);
    const actorUsers = actorIds.length
      ? await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, fullName: true, email: true } })
      : [];
    const actorById = new Map(actorUsers.map((u) => [u.id, u]));

    // Serie diaria (sparkline) vía SQL crudo
    const from = dateFrom ? new Date(dateFrom) : new Date(Date.now() - 30 * 86400000);
    const to = dateTo ? new Date(dateTo) : new Date();
    const byDay = await prisma.$queryRaw<Array<{ day: Date; count: bigint }>>`
      SELECT date_trunc('day', "createdAt") AS day, count(*)::bigint AS count
      FROM audit_logs
      WHERE "createdAt" >= ${from} AND "createdAt" <= ${to}
      GROUP BY 1 ORDER BY 1 ASC`;

    return {
      total,
      byAction: byAction.map((a) => ({ action: a.action, count: a._count._all })),
      byEntity: byEntity.map((e) => ({ entityType: e.entityType, count: e._count._all })),
      topActors: topActors.map((t) => {
        const u = t.userId ? actorById.get(t.userId) : undefined;
        return { actorEmail: u?.email ?? null, actorName: u?.fullName ?? null, count: t._count._all };
      }),
      byDay: byDay.map((d) => ({ day: d.day.toISOString().slice(0, 10), count: Number(d.count) })),
    };
  }
}

export const auditLogRepository = new AuditLogRepository();
