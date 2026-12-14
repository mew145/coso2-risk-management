import { describe, it, expect, vi, beforeEach } from 'vitest';

// Prisma mockeado (patrón del repo: los unit tests no tocan BD real).
interface Created { seq?: bigint; prevHash?: string; hash?: string; action: string; entityType: string }
const created: Created[] = [];
let lastChained: { seq: bigint; hash: string } | null = null;

vi.mock('../config/prisma.js', () => ({
  prisma: {
    user: { findUnique: vi.fn().mockResolvedValue({ fullName: 'Admin', email: 'admin@x.co', role: 'ADMIN' }) },
    auditLog: {
      create: vi.fn(async ({ data }: { data: Created }) => { created.push(data); return {}; }),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<void>) =>
      fn({
        $executeRaw: vi.fn(),
        auditLog: {
          findFirst: vi.fn(async () => lastChained),
          create: vi.fn(async ({ data }: { data: Created }) => {
            created.push(data);
            if (data.seq) lastChained = { seq: data.seq, hash: data.hash! };
            return {};
          }),
        },
      }),
    ),
  },
}));

import { canonicalJSON, computeHash, isChainedAction, auditCore, GENESIS, writeAuditLog } from '../shared/utils/audit.js';
import { prisma } from '../config/prisma.js';

describe('canonicalJSON (determinista)', () => {
  it('independiente del orden de claves', () => {
    expect(canonicalJSON({ b: 1, a: 2 })).toBe(canonicalJSON({ a: 2, b: 1 }));
  });
  it('serializa anidado, fechas y bigint estable', () => {
    const d = new Date('2026-01-02T03:04:05.000Z');
    expect(canonicalJSON({ x: { z: 1, y: [3, 2] }, d, n: 10n })).toBe(
      '{"d":"2026-01-02T03:04:05.000Z","n":"10","x":{"y":[3,2],"z":1}}',
    );
  });
  it('omite undefined', () => {
    expect(canonicalJSON({ a: 1, b: undefined })).toBe('{"a":1}');
  });
});

describe('computeHash (tamper-sensitive)', () => {
  const core = auditCore({ seq: 1n, userId: 'u', action: 'CREATE', entityType: 'X', entityId: '1', createdAt: new Date('2026-01-01T00:00:00.000Z') });
  it('estable para la misma entrada', () => {
    expect(computeHash(core, GENESIS)).toBe(computeHash(core, GENESIS));
  });
  it('cambia si cambia un campo', () => {
    const other = auditCore({ seq: 1n, userId: 'u', action: 'UPDATE', entityType: 'X', entityId: '1', createdAt: new Date('2026-01-01T00:00:00.000Z') });
    expect(computeHash(core, GENESIS)).not.toBe(computeHash(other, GENESIS));
  });
  it('cambia si cambia el prevHash', () => {
    expect(computeHash(core, GENESIS)).not.toBe(computeHash(core, 'otro'));
  });
});

describe('isChainedAction', () => {
  it('ruido de sesión NO se encadena', () => {
    for (const a of ['LOGIN', 'LOGOUT', 'LOGIN_FAILED', 'ACCOUNT_LOCKED']) expect(isChainedAction(a)).toBe(false);
  });
  it('mutaciones/EXPORT/APPROVE sí', () => {
    for (const a of ['CREATE', 'UPDATE', 'DELETE', 'EXPORT', 'APPROVE', 'REJECT', 'RESTORE']) expect(isChainedAction(a)).toBe(true);
  });
});

describe('writeAuditLog — lógica de cadena (prisma mockeado)', () => {
  beforeEach(() => { created.length = 0; lastChained = null; });

  it('encadena: seq incremental + prevHash = hash anterior', async () => {
    await writeAuditLog({ userId: 'u1', action: 'CREATE', entityType: 'T', entityId: 'a', newValues: { v: 1 } });
    await writeAuditLog({ userId: 'u1', action: 'UPDATE', entityType: 'T', entityId: 'a', newValues: { v: 2 } });
    expect(created).toHaveLength(2);
    expect(created[0]!.seq).toBe(1n);
    expect(created[1]!.seq).toBe(2n);
    expect(created[0]!.prevHash).toBe(GENESIS);
    expect(created[1]!.prevHash).toBe(created[0]!.hash);
  });

  it('el ruido de sesión NO obtiene seq/hash', async () => {
    await writeAuditLog({ userId: 'u1', action: 'LOGIN', entityType: 'User', entityId: 'u1' });
    expect(created).toHaveLength(1);
    expect(created[0]!.seq).toBeUndefined();
    expect(created[0]!.hash).toBeUndefined();
  });

  it('omite la escritura si no hay actor', async () => {
    await writeAuditLog({ action: 'CREATE', entityType: 'T', entityId: 'x' });
    expect(created).toHaveLength(0);
  });
});

describe('writeAuditLog — robustez (propagación / bestEffort / tx)', () => {
  beforeEach(() => { created.length = 0; lastChained = null; vi.clearAllMocks(); });

  it('por defecto PROPAGA el error (la mutación debe fallar sin trazabilidad)', async () => {
    vi.mocked(prisma.$transaction).mockRejectedValueOnce(new Error('DB caída'));
    await expect(
      writeAuditLog({ userId: 'u1', action: 'UPDATE', entityType: 'T', entityId: 'a' }),
    ).rejects.toThrow('DB caída');
  });

  it('bestEffort: true → loguea y NO lanza (solo ruido de sesión)', async () => {
    vi.mocked(prisma.auditLog.create).mockRejectedValueOnce(new Error('DB caída'));
    await expect(
      writeAuditLog({ userId: 'u1', action: 'LOGIN', entityType: 'User', entityId: 'u1' }, { bestEffort: true }),
    ).resolves.toBeUndefined();
  });

  it('con tx: escribe en la transacción del llamador (sin abrir otra) con advisory lock', async () => {
    const txCreated: Created[] = [];
    const tx = {
      $executeRaw: vi.fn(),
      user: { findUnique: vi.fn().mockResolvedValue(null) },
      auditLog: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn(async ({ data }: { data: Created }) => { txCreated.push(data); return {}; }),
      },
    };
    await writeAuditLog(
      { userId: 'u1', action: 'DELETE', entityType: 'T', entityId: 'a' },
      { tx: tx as never },
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.$executeRaw).toHaveBeenCalled();
    expect(txCreated).toHaveLength(1);
    expect(txCreated[0]!.seq).toBe(1n);
    expect(txCreated[0]!.prevHash).toBe(GENESIS);
  });
});
