import { prisma } from '../../config/prisma.js';
import type { Role } from '../../generated/prisma/client.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';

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

export class UserRepository {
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
  }) {
    return prisma.user.create({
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
  }>) {
    return prisma.user.update({
      where: { id },
      data,
      select: userSelect,
    });
  }

  async softDelete(id: string) {
    return prisma.user.update({
      where: { id },
      data: {
        isActive: false,
        deletedAt: new Date(),
      },
      select: userSelect,
    });
  }

  async revokeAllSessions(userId: string) {
    return prisma.session.deleteMany({ where: { userId } });
  }
}

export const userRepository = new UserRepository();
