/**
 * Backfill one-time de la cadena de hashes sobre audit_logs existentes.
 * - Recorre por (createdAt asc, id asc), encadena solo acciones "chained" (no ruido de sesión).
 * - Idempotente: salta filas que ya tienen `hash`.
 * - Tras backfill, re-verifica toda la cadena y reporta el primer break (si lo hubiera).
 *
 * Ejecutar ANTES de instalar el trigger append-only:
 *   npx tsx scripts/backfill-audit-chain.ts
 */
import 'dotenv/config';
import { prisma } from '../src/config/prisma.js';
import { canonicalJSON, computeHash, isChainedAction, GENESIS, CHAIN_VERSION, auditCore } from '../src/shared/utils/audit.js';

const coreOf = auditCore;

async function main() {
  const rows = await prisma.auditLog.findMany({
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true, seq: true, hash: true, action: true, userId: true, entityType: true, entityId: true,
      previousValues: true, newValues: true, metadata: true, reason: true,
      actorEmail: true, actorRole: true, ipAddress: true, userAgent: true, sessionId: true, requestId: true, createdAt: true,
    },
  });

  // último seq ya asignado (idempotencia)
  let seq = rows.reduce((max, r) => (r.seq && r.seq > max ? r.seq : max), 0n);
  let prevHash = GENESIS;
  // si ya hay cadena previa, tomar el hash del mayor seq existente
  const existing = rows.filter((r) => r.seq !== null).sort((a, b) => (a.seq! < b.seq! ? -1 : 1));
  if (existing.length > 0) prevHash = existing[existing.length - 1]!.hash ?? GENESIS;

  let backfilled = 0;
  for (const r of rows) {
    if (!isChainedAction(r.action)) continue; // ruido → sin cadena
    if (r.hash) { prevHash = r.hash; continue; } // ya encadenada
    seq += 1n;
    const core = coreOf({ ...r, seq } as never);
    const hash = computeHash(core, prevHash);
    await prisma.auditLog.update({ where: { id: r.id }, data: { seq, prevHash, hash, chainVersion: CHAIN_VERSION } });
    prevHash = hash;
    backfilled++;
  }
  console.log(`✓ Backfill: ${backfilled} filas encadenadas (seq hasta ${seq}).`);

  // ── Verificación completa ──
  const chained = await prisma.auditLog.findMany({
    where: { seq: { not: null } }, orderBy: { seq: 'asc' },
    select: {
      seq: true, hash: true, prevHash: true, action: true, userId: true, entityType: true, entityId: true,
      previousValues: true, newValues: true, metadata: true, reason: true,
      actorEmail: true, actorRole: true, ipAddress: true, userAgent: true, sessionId: true, requestId: true, createdAt: true,
    },
  });
  let expectedPrev = GENESIS;
  for (const r of chained) {
    const expected = computeHash(coreOf(r as never), expectedPrev);
    if (r.prevHash !== expectedPrev || r.hash !== expected) {
      console.error(`❌ Cadena rota en seq=${r.seq}`);
      console.error(`   canonical=${canonicalJSON(coreOf(r as never)).slice(0, 120)}…`);
      process.exit(1);
    }
    expectedPrev = r.hash!;
  }
  console.log(`✓ Cadena verificada: ${chained.length} eslabones íntegros.`);
  await prisma.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
