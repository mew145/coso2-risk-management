import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ClipboardList, Search, X } from 'lucide-react';
import { api } from '@lib/api';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@components/ui/card';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import type { ApiResponse, AuditAction, AuditLog, PaginatedResult } from '../../types/index.js';

const ACTION_LABELS: Record<AuditAction, string> = {
  CREATE: 'Creación',
  UPDATE: 'Actualización',
  DELETE: 'Eliminación',
  LOGIN: 'Inicio sesión',
  LOGOUT: 'Cierre sesión',
  LOGIN_FAILED: 'Login fallido',
  ACCOUNT_LOCKED: 'Cuenta bloqueada',
  EXPORT: 'Exportación',
};

const ACTION_COLORS: Record<AuditAction, string> = {
  CREATE: 'bg-emerald-100 text-emerald-700',
  UPDATE: 'bg-blue-100 text-blue-700',
  DELETE: 'bg-red-100 text-red-700',
  LOGIN: 'bg-slate-100 text-slate-600',
  LOGOUT: 'bg-slate-100 text-slate-600',
  LOGIN_FAILED: 'bg-orange-100 text-orange-700',
  ACCOUNT_LOCKED: 'bg-red-100 text-red-700',
  EXPORT: 'bg-purple-100 text-purple-700',
};

const AUDIT_ACTIONS: AuditAction[] = [
  'CREATE', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT',
  'LOGIN_FAILED', 'ACCOUNT_LOCKED', 'EXPORT',
];

const ENTITY_TYPES = [
  'User', 'Client', 'AuditProject', 'QuestionnaireInstance',
  'QuestionnaireTemplate', 'Risk', 'KRI', 'ExpertDiagnosis', 'Report',
];

interface Filters {
  entityType: string;
  action: string;
  dateFrom: string;
  dateTo: string;
}

const EMPTY_FILTERS: Filters = { entityType: '', action: '', dateFrom: '', dateTo: '' };

export default function AuditLogPage() {
  const [items, setItems] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<Filters>(EMPTY_FILTERS);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const LIMIT = 25;

  const fetchPage = useCallback(async (cursor: string | undefined, active: Filters) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: String(LIMIT) });
      if (cursor) params.set('cursor', cursor);
      if (active.entityType) params.set('entityType', active.entityType);
      if (active.action) params.set('action', active.action);
      if (active.dateFrom) params.set('dateFrom', new Date(active.dateFrom).toISOString());
      if (active.dateTo) {
        const d = new Date(active.dateTo);
        d.setHours(23, 59, 59, 999);
        params.set('dateTo', d.toISOString());
      }

      const { data } = await api.get<ApiResponse<PaginatedResult<AuditLog>>>(
        `/audit?${params.toString()}`,
      );
      if (data.success && data.data) {
        setItems(data.data.items);
        setNextCursor(data.data.nextCursor);
        setTotalCount(data.data.totalCount);
      }
    } catch {
      setError('Error al cargar registros de auditoría.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPage(undefined, EMPTY_FILTERS);
  }, [fetchPage]);

  const applyFilters = () => {
    setCursorStack([]);
    setAppliedFilters(filters);
    fetchPage(undefined, filters);
  };

  const clearFilters = () => {
    const empty = EMPTY_FILTERS;
    setFilters(empty);
    setAppliedFilters(empty);
    setCursorStack([]);
    fetchPage(undefined, empty);
  };

  const goNext = () => {
    if (!nextCursor) return;
    setCursorStack((prev) => [...prev, items[0]?.id ?? '']);
    fetchPage(nextCursor, appliedFilters);
  };

  const goPrev = () => {
    const stack = [...cursorStack];
    stack.pop();
    setCursorStack(stack);
    fetchPage(stack[stack.length - 1], appliedFilters);
  };

  const hasActiveFilters = Object.values(appliedFilters).some(Boolean);
  const page = cursorStack.length + 1;

  return (
    <div className="flex flex-col gap-6 p-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-lg bg-[#1B3A5C]">
          <ClipboardList className="size-5 text-white" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-[#1B3A5C]">Trazabilidad</h1>
          <p className="text-sm text-muted-foreground">
            Registro completo de todas las acciones del sistema (COSO II — Control de actividades)
          </p>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium text-muted-foreground">Filtros</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted-foreground">Tipo de entidad</label>
              <select
                value={filters.entityType}
                onChange={(e) => setFilters((f) => ({ ...f, entityType: e.target.value }))}
                className="rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">Todos</option>
                {ENTITY_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted-foreground">Acción</label>
              <select
                value={filters.action}
                onChange={(e) => setFilters((f) => ({ ...f, action: e.target.value }))}
                className="rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              >
                <option value="">Todas</option>
                {AUDIT_ACTIONS.map((a) => (
                  <option key={a} value={a}>{ACTION_LABELS[a]}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted-foreground">Desde</label>
              <Input
                type="date"
                value={filters.dateFrom}
                onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs text-muted-foreground">Hasta</label>
              <Input
                type="date"
                value={filters.dateTo}
                onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
              />
            </div>
          </div>

          <div className="mt-3 flex gap-2">
            <Button onClick={applyFilters} className="bg-[#1B3A5C] text-white hover:bg-[#15304d]">
              <Search className="mr-2 size-4" />
              Buscar
            </Button>
            {hasActiveFilters && (
              <Button variant="outline" onClick={clearFilters}>
                <X className="mr-2 size-4" />
                Limpiar
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between rounded-t-lg bg-[#1B3A5C] py-4">
          <CardTitle className="text-base text-white">
            Registros
            {!loading && (
              <span className="ml-2 text-sm font-normal opacity-75">
                ({totalCount.toLocaleString('es-BO')} total)
              </span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <LoadingSpinner size="sm" />
            </div>
          ) : error ? (
            <div className="p-4">
              <ErrorMessage message={error} />
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted-foreground">
              No hay registros con los filtros seleccionados.
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/40">
                      <th className="px-4 py-3 text-left font-medium text-muted-foreground">Fecha</th>
                      <th className="px-4 py-3 text-left font-medium text-muted-foreground">Usuario</th>
                      <th className="px-4 py-3 text-left font-medium text-muted-foreground">Acción</th>
                      <th className="px-4 py-3 text-left font-medium text-muted-foreground">Entidad</th>
                      <th className="px-4 py-3 text-left font-medium text-muted-foreground">ID Entidad</th>
                      <th className="px-4 py-3 text-left font-medium text-muted-foreground">IP</th>
                      <th className="px-4 py-3 text-right font-medium text-muted-foreground">Detalle</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {items.map((log) => (
                      <>
                        <tr
                          key={log.id}
                          className="hover:bg-muted/30 cursor-pointer transition-colors"
                          onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                        >
                          <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                            {new Date(log.createdAt).toLocaleString('es-BO', {
                              year: 'numeric', month: '2-digit', day: '2-digit',
                              hour: '2-digit', minute: '2-digit',
                            })}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium">{log.user.fullName}</div>
                            <div className="text-xs text-muted-foreground">{log.user.email}</div>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${ACTION_COLORS[log.action]}`}>
                              {ACTION_LABELS[log.action]}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs">{log.entityType}</td>
                          <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                            {log.entityId.slice(0, 8)}…
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {log.ipAddress ?? '—'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span className="text-xs text-[#1B3A5C] underline cursor-pointer">
                              {expandedId === log.id ? 'Ocultar' : 'Ver cambios'}
                            </span>
                          </td>
                        </tr>
                        {expandedId === log.id && (
                          <tr key={`${log.id}-detail`} className="bg-muted/20">
                            <td colSpan={7} className="px-6 py-4">
                              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                {log.previousValues !== null && (
                                  <div>
                                    <p className="mb-1 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                                      Valores anteriores
                                    </p>
                                    <pre className="rounded bg-red-50 border border-red-100 p-3 text-xs overflow-x-auto text-red-800">
                                      {JSON.stringify(log.previousValues, null, 2)}
                                    </pre>
                                  </div>
                                )}
                                {log.newValues !== null && (
                                  <div>
                                    <p className="mb-1 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                                      Valores nuevos
                                    </p>
                                    <pre className="rounded bg-emerald-50 border border-emerald-100 p-3 text-xs overflow-x-auto text-emerald-800">
                                      {JSON.stringify(log.newValues, null, 2)}
                                    </pre>
                                  </div>
                                )}
                                {log.previousValues === null && log.newValues === null && (
                                  <p className="text-xs text-muted-foreground">Sin datos de cambio registrados.</p>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="flex items-center justify-between border-t px-4 py-3">
                <span className="text-xs text-muted-foreground">
                  Página {page}
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={cursorStack.length === 0}
                    onClick={goPrev}
                  >
                    <ChevronLeft className="size-4" />
                    Anterior
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!nextCursor}
                    onClick={goNext}
                  >
                    Siguiente
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
