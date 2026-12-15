import { createHash } from 'node:crypto';
import { prisma } from '../../config/prisma.js';
import { logger } from './logger.js';
import { getRequestContext } from '../context/requestContext.js';
import type { AuditAction, Prisma } from '../../generated/prisma/client.js';

/**
 * Auditoría tamper-evident — write-path ÚNICO.
 *
 * Cadena de hashes: cada evento "encadenado" obtiene seq monotónico + prevHash +
 * hash = sha256(canonicalJSON(core) + "\n" + prevHash). Las escrituras se serializan
 * con pg_advisory_xact_lock dentro de una transacción → multi-proceso-safe.
 *
 * ⚠️ La canonicalización es INMUTABLE: cambiarla rompe la verificación retroactiva.
 * Si alguna vez debe cambiar, incrementar CHAIN_VERSION y versionar la verificación.
 */

export const CHAIN_VERSION = 1;
export const GENESIS = 'GENESIS';
/** Clave del advisory lock de Postgres (constante arbitraria, namespace auditoría). */
export const AUDIT_LOCK_KEY = 481516234217n;

/** Eventos de ruido de sesión — NO se encadenan (se podan en retención). */
const UNCHAINED: ReadonlySet<string> = new Set(['LOGIN', 'LOGOUT', 'LOGIN_FAILED', 'ACCOUNT_LOCKED']);

export function isChainedAction(action: AuditAction | string): boolean {
  return !UNCHAINED.has(action);
}

/**
 * Serialización determinista: claves ordenadas recursivamente, Date→ISO, BigInt→string,
 * undefined omitido. Misma entrada ⇒ misma salida byte-a-byte.
 */
export function canonicalJSON(value: unknown): string {
  return serialize(value);
}

function serialize(v: unknown): string {
  if (v === null) return 'null';
  if (v === undefined) return 'null';
  const t = typeof v;
  if (t === 'number' || t === 'boolean') return JSON.stringify(v);
  if (t === 'bigint') return JSON.stringify((v as bigint).toString());
  if (t === 'string') return JSON.stringify(v);
  if (v instanceof Date) return JSON.stringify(v.toISOString());
  if (Array.isArray(v)) return `[${v.map(serialize).join(',')}]`;
  if (t === 'object') {
    const obj = v as Record<string, unknown>;
    const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${serialize(obj[k])}`).join(',')}}`;
  }
  return 'null';
}

interface ChainCore {
  seq: string;
  chainVersion: number;
  userId: string;
  action: string;
  entityType: string;
  entityId: string;
  previousValues: unknown;
  newValues: unknown;
  metadata: unknown;
  reason: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  sessionId: string | null;
  requestId: string | null;
  createdAt: string;
}

export function computeHash(core: ChainCore, prevHash: string): string {
  return createHash('sha256').update(`${canonicalJSON(core)}\n${prevHash}`).digest('hex');
}

/** Fila mínima para construir el core de la cadena (write/backfill/verify comparten esto). */
export interface AuditCoreRow {
  seq: bigint | string;
  userId: string;
  action: string;
  entityType: string;
  entityId: string;
  previousValues?: unknown;
  newValues?: unknown;
  metadata?: unknown;
  reason?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  sessionId?: string | null;
  requestId?: string | null;
  createdAt: Date | string;
}

/** Construye el core canónico de un eslabón. ÚNICA fuente de verdad de la forma. */
export function auditCore(row: AuditCoreRow): ChainCore {
  return {
    seq: String(row.seq),
    chainVersion: CHAIN_VERSION,
    userId: row.userId,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    previousValues: row.previousValues ?? null,
    newValues: row.newValues ?? null,
    metadata: row.metadata ?? null,
    reason: row.reason ?? null,
    actorEmail: row.actorEmail ?? null,
    actorRole: row.actorRole ?? null,
    ipAddress: row.ipAddress ?? null,
    userAgent: row.userAgent ?? null,
    sessionId: row.sessionId ?? null,
    requestId: row.requestId ?? null,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
  };
}

export interface WriteAuditInput {
  action: AuditAction;
  entityType: string;
  entityId: string;
  /** Actor; si falta se toma del contexto de la petición. */
  userId?: string;
  previousValues?: unknown;
  newValues?: unknown;
  metadata?: unknown;
  reason?: string;
  /** Override de IP (p.ej. flujos de login antes del contexto). */
  ipAddress?: string | null;
  /** Override del actor denormalizado (evita el lookup si ya lo tienes). */
  actor?: { name?: string | null; email?: string | null; role?: string | null };
}

function toJson(v: unknown): Prisma.InputJsonValue | undefined {
  if (v === undefined || v === null) return undefined;
  return JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
}

export interface WriteAuditOptions {
  /**
   * Solo para ruido de sesión (login/refresh/logout/fallos de login): un fallo al
   * auditar se loguea y NO rompe el flujo. Para mutaciones de negocio NO usar —
   * COSO exige trazabilidad: si el AuditLog no persiste, la operación debe fallar.
   */
  bestEffort?: boolean;
  /**
   * Cliente de transacción del llamador: el AuditLog se escribe dentro de SU
   * $transaction (atomicidad mutación+auditoría). El advisory lock de la cadena
   * se toma en esa misma transacción.
   */
  tx?: Prisma.TransactionClient;
}

/**
 * Punto único de escritura de auditoría (hash chain).
 * Por defecto PROPAGA errores (la mutación debe fallar si no queda trazabilidad).
 * `bestEffort: true` → loguea y continúa (solo eventos de sesión).
 */
export async function writeAuditLog(input: WriteAuditInput, opts: WriteAuditOptions = {}): Promise<void> {
  if (!opts.bestEffort) {
    await writeAuditLogImpl(input, opts.tx);
    return;
  }
  try {
    await writeAuditLogImpl(input, opts.tx);
  } catch (err) {
    logger.error('writeAuditLog: fallo al auditar (bestEffort, no bloqueante)', {
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function writeAuditLogImpl(input: WriteAuditInput, tx?: Prisma.TransactionClient): Promise<void> {
  const db = tx ?? prisma;
  const ctx = getRequestContext();
  const userId = input.userId ?? ctx?.userId;
  if (!userId) {
    // Sin actor no se puede atribuir (FK userId obligatoria). Visible en logs.
    logger.warn('writeAuditLog: evento sin actor, no se registra', {
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
    });
    return;
  }

  // Actor denormalizado: override > contexto-lookup
  let actorName = input.actor?.name ?? null;
  let actorEmail = input.actor?.email ?? null;
  let actorRole = input.actor?.role ?? ctx?.role ?? null;
  if (input.actor === undefined) {
    const u = await db.user.findUnique({ where: { id: userId }, select: { fullName: true, email: true, role: true } });
    if (u) {
      actorName = u.fullName;
      actorEmail = u.email;
      actorRole = u.role;
    }
  }

  const base = {
    userId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    previousValues: toJson(input.previousValues),
    newValues: toJson(input.newValues),
    metadata: toJson(input.metadata),
    reason: input.reason ?? null,
    ipAddress: input.ipAddress ?? ctx?.ip ?? null,
    userAgent: ctx?.userAgent ?? null,
    sessionId: ctx?.sessionId ?? null,
    requestId: ctx?.requestId ?? null,
    actorName,
    actorEmail,
    actorRole,
  };

  if (!isChainedAction(input.action)) {
    await db.auditLog.create({ data: base });
    return;
  }

  const createdAt = new Date();
  const appendChained = async (t: Prisma.TransactionClient) => {
    await t.$executeRaw`SELECT pg_advisory_xact_lock(${AUDIT_LOCK_KEY})`;
    const last = await t.auditLog.findFirst({
      where: { seq: { not: null } },
      orderBy: { seq: 'desc' },
      select: { seq: true, hash: true },
    });
    const seq = (last?.seq ?? 0n) + 1n;
    const prevHash = last?.hash ?? GENESIS;

    const hash = computeHash(auditCore({ ...base, seq, createdAt }), prevHash);

    await t.auditLog.create({
      data: { ...base, createdAt, seq, prevHash, hash, chainVersion: CHAIN_VERSION },
    });
  };

  if (tx) {
    // Dentro de la transacción del llamador: el lock se libera en SU commit/rollback.
    await appendChained(tx);
  } else {
    await prisma.$transaction(appendChained);
  }
}
