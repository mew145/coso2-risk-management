import { prisma } from '../../config/prisma.js';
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

  async findAll(search?: string, cursor?: string, limit = 25) {
    const where: Record<string, unknown> = {
      deletedAt: null,
    };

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
  }) {
    return prisma.client.create({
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
  }>) {
    return prisma.client.update({
      where: { id },
      data,
      select: clientSelect,
    });
  }

  async softDelete(id: string) {
    return prisma.client.update({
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
