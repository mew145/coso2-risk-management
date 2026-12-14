import { prisma } from '../../config/prisma.js';
import type { Prisma, Role } from '../../generated/prisma/client.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';

/** Cliente Prisma o transacción del llamador (atomicidad mutación+AuditLog). */
type Db = Prisma.TransactionClient;

export interface UserFilters {
  role?: Role;
  isActive?: boolean;
  search?: string;
}

const userSelect = {
  id: true,
  email: true,
  fullName: true,
  avatarUrl: true,
  role: true,
  isActive: true,
  emailVerified: true,
  totpEnabled: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
} as const;

/** Campos mínimos para selectores de asignación (sin datos sensibles). */
const assignableUserSelect = {
  id: true,
  fullName: true,
  email: true,
  role: true,
} as const;

export const ASSIGNABLE_USERS_CAP = 200;

export class UserRepository {
  /** Usuarios activos y no eliminados, opcionalmente filtrados por rol. */
  async findAssignable(roles?: Role[]) {
    return prisma.user.findMany({
      where: {
        deletedAt: null,
        isActive: true,
        ...(roles && roles.length > 0 && { role: { in: roles } }),
      },
      select: assignableUserSelect,
      orderBy: { fullName: 'asc' },
      take: ASSIGNABLE_USERS_CAP,
    });
  }

  async findById(id: string) {
    return prisma.user.findUnique({
      where: { id },
      select: { ...userSelect, passwordHash: false },
    });
  }

  async findByIdWithHash(id: string) {
    return prisma.user.findUnique({ where: { id } });
  }

  async findByEmail(email: string) {
    return prisma.user.findUnique({ where: { email } });
  }

  async findAll(filters: UserFilters, cursor?: string, limit = 25) {
    const where: Record<string, unknown> = { deletedAt: null };

    if (filters.role) {
      where.role = filters.role;
    }

    if (filters.isActive !== undefined) {
      where.isActive = filters.isActive;
    }

    if (filters.search) {
      where.OR = [
        { fullName: { contains: filters.search, mode: 'insensitive' } },
        { email: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    const cursorArgs = buildCursorArgs({ cursor, limit });

    const [items, totalCount] = await Promise.all([
      prisma.user.findMany({
        where,
        select: userSelect,
        ...cursorArgs,
      }),
      prisma.user.count({ where }),
    ]);

    return buildPaginatedResult(items, limit, totalCount);
  }

  async create(data: {
    email: string;
    fullName: string;
    role: Role;
    isActive: boolean;
    passwordHash?: string;
  }, db: Db = prisma) {
    return db.user.create({
      data,
      select: userSelect,
    });
  }

  async update(id: string, data: Partial<{
    email: string;
    fullName: string;
    role: Role;
    isActive: boolean;
    avatarUrl: string | null;
    deletedAt: Date | null;
  }>, db: Db = prisma) {
    return db.user.update({
      where: { id },
      data,
      select: userSelect,
    });
  }

  async softDelete(id: string, db: Db = prisma) {
    return db.user.update({
      where: { id },
      data: {
        isActive: false,
        deletedAt: new Date(),
      },
      select: userSelect,
    });
  }

  async revokeAllSessions(userId: string, db: Db = prisma) {
    return db.session.deleteMany({ where: { userId } });
  }
}

export const userRepository = new UserRepository();
