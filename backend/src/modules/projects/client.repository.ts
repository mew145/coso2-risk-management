import { prisma } from '../../config/prisma.js';
import type { Prisma } from '../../generated/prisma/client.js';

type Db = Prisma.TransactionClient;
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';

const clientSelect = {
  id: true,
  businessName: true,
  nit: true,
  address: true,
  sector: true,
  contactPerson: true,
  phone: true,
  email: true,
  createdAt: true,
  updatedAt: true,
} as const;

export class ClientRepository {
  async findById(id: string) {
    return prisma.client.findUnique({
      where: { id },
      select: clientSelect,
    });
  }

  async findByIdWithProjects(id: string) {
    return prisma.client.findUnique({
      where: { id },
      select: {
        ...clientSelect,
        projects: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            name: true,
            status: true,
            evaluationPeriodStart: true,
            evaluationPeriodEnd: true,
            createdAt: true,
          },
        },
      },
    });
  }

  async findByNit(nit: string) {
    return prisma.client.findUnique({
      where: { nit },
      select: clientSelect,
    });
  }

  /** `allowedProjectIds` null = sin filtro (roles globales); array = empresas con algún proyecto de esa lista. */
  async findAll(search?: string, cursor?: string, limit = 25, allowedProjectIds: string[] | null = null) {
    const where: Record<string, unknown> = {
      deletedAt: null,
    };

    if (allowedProjectIds) {
      where.projects = { some: { id: { in: allowedProjectIds }, deletedAt: null } };
    }

    if (search) {
      where.OR = [
        { businessName: { contains: search, mode: 'insensitive' } },
        { nit: { contains: search, mode: 'insensitive' } },
        { sector: { contains: search, mode: 'insensitive' } },
      ];
    }

    const cursorArgs = buildCursorArgs({ cursor, limit });

    const [items, totalCount] = await Promise.all([
      prisma.client.findMany({
        where,
        select: clientSelect,
        ...cursorArgs,
      }),
      prisma.client.count({ where }),
    ]);

    return buildPaginatedResult(items, limit, totalCount);
  }

  async create(data: {
    businessName: string;
    nit: string;
    address?: string;
    sector?: string;
    contactPerson?: string;
    phone?: string;
    email?: string;
  }, db: Db = prisma) {
    return db.client.create({
      data,
      select: clientSelect,
    });
  }

  async update(id: string, data: Partial<{
    businessName: string;
    nit: string;
    address: string | null;
    sector: string | null;
    contactPerson: string | null;
    phone: string | null;
    email: string | null;
  }>, db: Db = prisma) {
    return db.client.update({
      where: { id },
      data,
      select: clientSelect,
    });
  }

  async softDelete(id: string, db: Db = prisma) {
    return db.client.update({
      where: { id },
      data: { deletedAt: new Date() },
      select: clientSelect,
    });
  }

  async hasProjects(id: string): Promise<boolean> {
    const count = await prisma.auditProject.count({
      where: { clientId: id, deletedAt: null },
    });
    return count > 0;
  }
}

export const clientRepository = new ClientRepository();
