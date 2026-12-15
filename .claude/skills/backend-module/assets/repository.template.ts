// Placeholders:
//   __Resource__       PascalCase singular   (Risk)
//   __resource__       camelCase singular    (risk)
//   __prismaModel__    Prisma client accessor — camelCase of the schema model name
//                       (Risk → risk; AuditProject → auditProject)

import { prisma } from '../../config/prisma.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';

export interface __Resource__Filters {
  search?: string;
  // CUSTOMIZE: add the same filter fields as in QueryDto
}

const __resource__Select = {
  id: true,
  // CUSTOMIZE: list every field you want to return (drop sensitive ones)
  name: true,
  createdAt: true,
  updatedAt: true,
} as const;

export class __Resource__Repository {
  async findById(id: string) {
    return prisma.__prismaModel__.findFirst({
      where: { id, deletedAt: null },
      select: __resource__Select,
    });
  }

  async findAll(filters: __Resource__Filters, cursor?: string, limit = 25) {
    const where: Record<string, unknown> = { deletedAt: null };

    if (filters.search) {
      // CUSTOMIZE: OR over the searchable text columns
      where.OR = [
        { name: { contains: filters.search, mode: 'insensitive' } },
      ];
    }
    // CUSTOMIZE: apply each filter from __Resource__Filters

    const cursorArgs = buildCursorArgs({ cursor, limit });

    const [items, totalCount] = await Promise.all([
      prisma.__prismaModel__.findMany({
        where,
        select: __resource__Select,
        ...cursorArgs,
      }),
      prisma.__prismaModel__.count({ where }),
    ]);

    return buildPaginatedResult(items, limit, totalCount);
  }

  async create(data: {
    // CUSTOMIZE: same shape as Create__Resource__Input
    name: string;
  }) {
    return prisma.__prismaModel__.create({
      data,
      select: __resource__Select,
    });
  }

  async update(id: string, data: Partial<{
    // CUSTOMIZE: same shape as Update__Resource__Input
    name: string;
  }>) {
    return prisma.__prismaModel__.update({
      where: { id },
      data,
      select: __resource__Select,
    });
  }

  async softDelete(id: string) {
    return prisma.__prismaModel__.update({
      where: { id },
      data: { deletedAt: new Date() },
      select: __resource__Select,
    });
  }
}

export const __resource__Repository = new __Resource__Repository();
