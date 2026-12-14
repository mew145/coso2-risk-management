import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../config/prisma.js', () => ({
  prisma: {
    user: { findMany: vi.fn() },
  },
}));

import { AssignableUsersQueryDto } from '../modules/users/user.dto.js';
import { userRepository, ASSIGNABLE_USERS_CAP } from '../modules/users/user.repository.js';
import { prisma } from '../config/prisma.js';

describe('AssignableUsersQueryDto', () => {
  it('acepta query sin rol', () => {
    const r = AssignableUsersQueryDto.safeParse({});
    expect(r.success).toBe(true);
    expect(r.success && r.data.role).toBeUndefined();
  });

  it('acepta lista separada por comas y normaliza sin duplicados', () => {
    const r = AssignableUsersQueryDto.safeParse({ role: 'AUDITOR,supervisor,AUDITOR' });
    expect(r.success).toBe(true);
    expect(r.success && r.data.role).toEqual(['AUDITOR', 'SUPERVISOR']);
  });

  it('acepta rol repetido (array)', () => {
    const r = AssignableUsersQueryDto.safeParse({ role: ['GERENTE', 'ADMIN'] });
    expect(r.success).toBe(true);
    expect(r.success && r.data.role).toEqual(['GERENTE', 'ADMIN']);
  });

  it('rechaza rol inválido', () => {
    const r = AssignableUsersQueryDto.safeParse({ role: 'AUDITOR,HACKER' });
    expect(r.success).toBe(false);
  });
});

describe('userRepository.findAssignable', () => {
  beforeEach(() => vi.clearAllMocks());

  it('filtra activos/no eliminados, campos mínimos, orden por nombre y tope', async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([] as never);
    await userRepository.findAssignable(['AUDITOR'] as never);

    const args = vi.mocked(prisma.user.findMany).mock.calls[0]![0] as {
      where: Record<string, unknown>;
      select: Record<string, boolean>;
      orderBy: unknown;
      take: number;
    };
    expect(args.where).toEqual({ deletedAt: null, isActive: true, role: { in: ['AUDITOR'] } });
    expect(Object.keys(args.select).sort()).toEqual(['email', 'fullName', 'id', 'role']);
    expect(args.orderBy).toEqual({ fullName: 'asc' });
    expect(args.take).toBe(ASSIGNABLE_USERS_CAP);
    expect(ASSIGNABLE_USERS_CAP).toBe(200);
  });

  it('sin roles no agrega filtro de rol', async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([] as never);
    await userRepository.findAssignable();
    const args = vi.mocked(prisma.user.findMany).mock.calls[0]![0] as { where: Record<string, unknown> };
    expect(args.where).toEqual({ deletedAt: null, isActive: true });
  });
});
