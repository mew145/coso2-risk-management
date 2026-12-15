import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * Atomicidad mutación + AuditLog (COSO: toda mutación debe dejar trazabilidad).
 *
 * Prisma falso con semántica de commit/rollback: las escrituras hechas con el
 * cliente de transacción quedan "staged" y solo se confirman (committed) si el
 * callback de $transaction resuelve. Si writeAuditLog lanza dentro de la tx, la
 * mutación de negocio NO debe quedar confirmada y el servicio debe rechazar.
 */
const h = vi.hoisted(() => {
  const WRITE_METHODS = new Set(['create', 'createMany', 'update', 'updateMany', 'upsert', 'delete', 'deleteMany']);
  const committed: string[] = [];
  /** Respuestas por 'modelo.método' (lecturas y escrituras). */
  const responses: Record<string, unknown> = {};

  function makeClient(sink: string[]) {
    return new Proxy(
      {},
      {
        get(_t, model: string) {
          return new Proxy(
            {},
            {
              get(_m, method: string) {
                return async (..._args: unknown[]) => {
                  const key = `${model}.${method}`;
                  if (WRITE_METHODS.has(method)) sink.push(key);
                  return responses[key];
                };
              },
            },
          );
        },
      },
    );
  }

  const base = makeClient(committed) as Record<string, unknown>;
  const prisma = new Proxy(base, {
    get(target, prop: string) {
      if (prop === '$transaction') {
        return async (fn: (tx: unknown) => Promise<unknown>) => {
          const staged: string[] = [];
          const result = await fn(makeClient(staged)); // si lanza → rollback (staged se descarta)
          committed.push(...staged);
          return result;
        };
      }
      if (prop === '$executeRaw') return async () => 0;
      return (target as Record<string, unknown>)[prop];
    },
  });

  return { prisma, committed, responses };
});

vi.mock('../config/prisma.js', () => ({ prisma: h.prisma }));

const auditMock = vi.hoisted(() => ({ writeAuditLog: vi.fn() }));
vi.mock('../shared/utils/audit.js', () => auditMock);

vi.mock('../config/redis.js', () => ({
  getRedisClient: () => ({ set: vi.fn(), get: vi.fn().mockResolvedValue(null) }),
}));
vi.mock('../shared/utils/email.js', () => ({
  sendEmail: vi.fn().mockResolvedValue(undefined),
  buildPasswordResetEmail: vi.fn().mockReturnValue({ subject: 's', html: 'h' }),
  buildInvitationEmail: vi.fn().mockReturnValue({ subject: 's', html: 'h' }),
  buildEmailVerificationEmail: vi.fn().mockReturnValue({ subject: 's', html: 'h' }),
}));
vi.mock('bcrypt', () => ({
  default: { hash: vi.fn().mockResolvedValue('$2b$12$nuevo'), compare: vi.fn().mockResolvedValue(true) },
}));
vi.mock('../shared/utils/access.js', () => ({
  assertProjectAccess: vi.fn().mockResolvedValue(undefined),
  accessibleProjectIds: vi.fn().mockResolvedValue(null),
}));
vi.mock('../websocket/socket.js', () => ({ getIO: vi.fn(() => ({ to: () => ({ emit: vi.fn() }) })) }));
vi.mock('../modules/notifications/notification.service.js', () => ({
  notificationService: { createForUser: vi.fn().mockResolvedValue({ id: 'n-1' }) },
}));

import { RiskService } from '../modules/risks/risk.service.js';
import { UserService } from '../modules/users/user.service.js';
import { AuthService } from '../modules/auth/auth.service.js';

const AUDIT_DOWN = new Error('fallo al insertar AuditLog');

/** writeAuditLog que falla SOLO cuando se le pasa la tx del llamador. */
function auditFailsInsideTx() {
  auditMock.writeAuditLog.mockImplementation(async (_input: unknown, opts?: { tx?: unknown }) => {
    if (opts?.tx) throw AUDIT_DOWN;
  });
}

const baseRisk = {
  id: 'risk-1', projectId: 'proj-1', componentId: 'comp-1', description: 'D',
  probability: 2, impact: 2, riskLevel: 'BAJO', nature: 'INHERENTE', category: null,
  responsibleUserId: null, status: 'ABIERTO', origin: 'MANUAL', sourceDeficiencyId: null,
  inherentProbability: 2, inherentImpact: 2, residualProbability: null, residualImpact: null,
  residualLevel: null, responseStrategy: null, objectiveId: null, riskEventId: null, version: 3,
};

describe('Atomicidad mutación + AuditLog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.committed.length = 0;
    for (const k of Object.keys(h.responses)) delete h.responses[k];
    auditMock.writeAuditLog.mockReset();
  });

  // ── risks ────────────────────────────────────────────────────────────────
  describe('RiskService', () => {
    it('updateRisk: si writeAuditLog falla dentro de la tx → rechaza y el UPDATE no se confirma', async () => {
      h.responses['risk.findFirst'] = baseRisk;
      h.responses['risk.updateMany'] = { count: 1 };
      h.responses['risk.findUnique'] = { ...baseRisk, description: 'Nuevo', version: 4 };
      auditFailsInsideTx();

      await expect(
        new RiskService().updateRisk('risk-1', { description: 'Nuevo', expectedVersion: 3 } as never, 'u-1'),
      ).rejects.toBe(AUDIT_DOWN);

      expect(auditMock.writeAuditLog).toHaveBeenCalledTimes(1);
      expect(h.committed).not.toContain('risk.updateMany');
      expect(h.committed).toEqual([]);
    });

    it('updateRisk: camino feliz → UPDATE y auditoría en la misma tx (se confirma)', async () => {
      h.responses['risk.findFirst'] = baseRisk;
      h.responses['risk.updateMany'] = { count: 1 };
      h.responses['risk.findUnique'] = { ...baseRisk, description: 'Nuevo', version: 4 };
      auditMock.writeAuditLog.mockResolvedValue(undefined);

      await new RiskService().updateRisk('risk-1', { description: 'Nuevo', expectedVersion: 3 } as never, 'u-1');

      expect(h.committed).toEqual(['risk.updateMany']);
      const opts = auditMock.writeAuditLog.mock.calls[0]![1] as { tx?: unknown };
      expect(opts.tx).toBeDefined();
    });

    it('deleteRisk: auditoría fallida → soft delete revertido', async () => {
      h.responses['risk.findFirst'] = baseRisk;
      auditFailsInsideTx();

      await expect(new RiskService().deleteRisk('risk-1', 'u-1')).rejects.toBe(AUDIT_DOWN);
      expect(h.committed).toEqual([]);
    });
  });

  // ── users ────────────────────────────────────────────────────────────────
  describe('UserService', () => {
    it('updateRole: auditoría fallida → ni cambio de rol ni revocación de sesiones se confirman', async () => {
      h.responses['user.findUnique'] = { id: 'u-2', email: 'a@b.bo', fullName: 'A', role: 'AUDITOR', isActive: true };
      h.responses['user.update'] = { id: 'u-2', role: 'SUPERVISOR' };
      h.responses['session.deleteMany'] = { count: 2 };
      auditFailsInsideTx();

      await expect(new UserService().updateRole('u-2', 'SUPERVISOR', 'admin-1')).rejects.toBe(AUDIT_DOWN);

      expect(h.committed).not.toContain('user.update');
      expect(h.committed).not.toContain('session.deleteMany');
    });

    it('create: auditoría fallida → el usuario no se crea', async () => {
      h.responses['user.findUnique'] = null; // email libre
      h.responses['user.create'] = { id: 'u-new' };
      auditFailsInsideTx();

      await expect(
        new UserService().create(
          { email: 'n@b.bo', fullName: 'N', role: 'AUDITOR', isActive: true } as never,
          'admin-1',
        ),
      ).rejects.toBe(AUDIT_DOWN);
      expect(h.committed).toEqual([]);
    });
  });

  // ── auth ─────────────────────────────────────────────────────────────────
  describe('AuthService', () => {
    it('changePassword: auditoría fallida → password y sesiones intactas', async () => {
      h.responses['user.findUnique'] = { id: 'u-1', passwordHash: '$2b$12$viejo' };
      auditFailsInsideTx();

      await expect(
        new AuthService().changePassword('u-1', 'Actual1!', 'NuevaClave1!', 'sess-1'),
      ).rejects.toBe(AUDIT_DOWN);

      expect(h.committed).not.toContain('user.update');
      expect(h.committed).not.toContain('session.deleteMany');
    });

    it('login fallido: contador + LOGIN_FAILED en una tx; si la auditoría falla, el contador igual se persiste', async () => {
      const bcrypt = (await import('bcrypt')).default;
      vi.mocked(bcrypt.compare).mockResolvedValueOnce(false as never);
      h.responses['user.findUnique'] = {
        id: 'u-1', email: 'x@b.bo', passwordHash: '$2b$12$h', isActive: true, deletedAt: null,
        lockedUntil: null, failedLoginAttempts: 0, totpEnabled: false,
      };
      auditFailsInsideTx();

      await expect(new AuthService().login('x@b.bo', 'mala')).rejects.toMatchObject({ statusCode: 401 });

      // La tx (update + auditoría) se revirtió y el fallback persistió SOLO el contador
      expect(h.committed).toEqual(['user.update']);
      expect(auditMock.writeAuditLog.mock.calls[0]![0]).toMatchObject({ action: 'LOGIN_FAILED' });
    });
  });
});
