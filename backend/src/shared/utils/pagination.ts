export interface CursorPaginationOptions {
  cursor?: string;
  limit?: number;
}

export interface PrismaFindManyArgs {
  take: number;
  skip?: number;
  cursor?: { id: string };
  orderBy: { createdAt: 'desc' | 'asc' };
}

export function buildCursorArgs(options: CursorPaginationOptions): PrismaFindManyArgs {
  const limit = Math.min(options.limit ?? 25, 100);

  const args: PrismaFindManyArgs = {
    take: limit + 1, // fetch one extra to determine if there's a next page
    orderBy: { createdAt: 'desc' },
  };

  if (options.cursor) {
    args.cursor = { id: options.cursor };
    args.skip = 1; // skip the cursor item itself
  }

  return args;
}

export function buildPaginatedResult<T extends { id: string }>(
  items: T[],
  limit: number,
  totalCount: number,
): { items: T[]; nextCursor: string | null; totalCount: number } {
  const pageSize = Math.min(limit, 100);
  const hasNextPage = items.length > pageSize;
  const pageItems = hasNextPage ? items.slice(0, pageSize) : items;
  const nextCursor = hasNextPage ? (pageItems[pageItems.length - 1]?.id ?? null) : null;

  return { items: pageItems, nextCursor, totalCount };
}
