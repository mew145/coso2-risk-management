import { api } from '@lib/api';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiResponse, PaginatedResult } from '../types/index.js';

/**
 * Lista con paginación por cursor y "Cargar más". Evita selectores que se
 * cortan silenciosamente en `limit=100` (máximo del backend).
 *
 * @param path  endpoint sin `limit`/`cursor` (puede traer otros query params).
 * @param limit tamaño de página (≤ 100).
 * @param enabled si es false no se hace ninguna petición (p. ej. RBAC).
 */
export function useCursorList<T>(path: string, limit = 50, enabled = true) {
  const [items, setItems] = useState<T[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(enabled);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);

  const buildUrl = useCallback(
    (cursor?: string) => {
      const sep = path.includes('?') ? '&' : '?';
      return `${path}${sep}limit=${limit}${cursor ? `&cursor=${cursor}` : ''}`;
    },
    [path, limit],
  );

  const reload = useCallback(async () => {
    if (!enabled) {
      setItems([]);
      setNextCursor(null);
      setLoading(false);
      return;
    }
    const id = ++reqId.current;
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<ApiResponse<PaginatedResult<T>>>(buildUrl());
      if (id !== reqId.current) return;
      setItems(data.data?.items ?? []);
      setNextCursor(data.data?.nextCursor ?? null);
      setTotalCount(data.data?.totalCount ?? 0);
    } catch {
      if (id === reqId.current) setError('Error al cargar la lista.');
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [buildUrl, enabled]);

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMore) return;
    const id = reqId.current;
    setLoadingMore(true);
    try {
      const { data } = await api.get<ApiResponse<PaginatedResult<T>>>(buildUrl(nextCursor));
      if (id !== reqId.current) return;
      setItems((prev) => [...prev, ...(data.data?.items ?? [])]);
      setNextCursor(data.data?.nextCursor ?? null);
    } catch {
      setError('Error al cargar más elementos.');
    } finally {
      setLoadingMore(false);
    }
  }, [buildUrl, nextCursor, loadingMore]);

  useEffect(() => {
    reload();
  }, [reload]);

  return {
    items,
    setItems,
    totalCount,
    loading,
    loadingMore,
    error,
    hasMore: nextCursor !== null,
    loadMore,
    reload,
  };
}
