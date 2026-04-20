// Placeholders:
//   __Resource__         PascalCase singular   (Risk)
//   __resource__         camelCase singular    (risk)
//   __resources__        kebab-case plural URL (risks)
//   __ResourceLabel__    Spanish singular      (Riesgo)
//   __ResourcesLabel__   Spanish plural        (Riesgos)
//
// This file bundles the list page AND the inline create/edit modal.
// Extract the modal to its own file only if it grows past ~100 LOC or is reused elsewhere.
//
// Default export is required for React Router's lazy() import.

import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link } from 'react-router-dom';
import { Loader2, Plus, Search, Pencil, Trash2, X } from 'lucide-react';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { Card, CardContent } from '@components/ui/card';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import type { ApiResponse, PaginatedResult, __Resource__ } from '../../types/index.js';

// CUSTOMIZE: match backend Create__Resource__Dto exactly.
const formSchema = z.object({
  name: z.string().min(2, 'Mínimo 2 caracteres').max(255),
  // description: z.string().max(1000).optional(),
});
type FormInput = z.infer<typeof formSchema>;

const PAGE_SIZE = 25;

export default function __Resource__sPage() {
  const { user } = useAuthStore();
  const canMutate = user?.role === 'ADMIN' || user?.role === 'GERENTE';

  const [items, setItems] = useState<__Resource__[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [cursorStack, setCursorStack] = useState<(string | undefined)[]>([undefined]);
  const [pageIndex, setPageIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<__Resource__ | null>(null);
  const [deleting, setDeleting] = useState<__Resource__ | null>(null);

  const fetchPage = useCallback(
    async (cursor?: string) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (cursor) params.set('cursor', cursor);
        params.set('limit', String(PAGE_SIZE));
        if (search.trim()) params.set('search', search.trim());
        // CUSTOMIZE: add filter params here, e.g. if (statusFilter) params.set('status', statusFilter);

        const { data } = await api.get<ApiResponse<PaginatedResult<__Resource__>>>(
          `/__resources__?${params}`,
        );
        if (data.success && data.data) {
          setItems(data.data.items);
          setTotalCount(data.data.totalCount);
          setNextCursor(data.data.nextCursor);
        }
      } catch {
        setError('Error al cargar __ResourcesLabel__');
      } finally {
        setLoading(false);
      }
    },
    [search],
  );

  useEffect(() => {
    setCursorStack([undefined]);
    setPageIndex(0);
    fetchPage();
  }, [fetchPage]);

  const goNext = () => {
    if (!nextCursor) return;
    const next = [...cursorStack];
    if (!next[pageIndex + 1]) next[pageIndex + 1] = nextCursor;
    setCursorStack(next);
    setPageIndex((p) => p + 1);
    fetchPage(nextCursor);
  };

  const goPrev = () => {
    if (pageIndex === 0) return;
    setPageIndex((p) => p - 1);
    fetchPage(cursorStack[pageIndex - 1]);
  };

  const handleDelete = async () => {
    if (!deleting) return;
    try {
      await api.delete(`/__resources__/${deleting.id}`);
      setDeleting(null);
      fetchPage(cursorStack[pageIndex]);
    } catch (e: unknown) {
      setError((e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Error al eliminar');
      setDeleting(null);
    }
  };

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">__ResourcesLabel__</h1>
          <p className="text-sm text-muted-foreground">Gestión ({totalCount} total)</p>
        </div>
        {canMutate && (
          <Button
            onClick={() => setShowCreate(true)}
            className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
            size="lg"
          >
            <Plus className="size-4" />
            Nuevo __ResourceLabel__
          </Button>
        )}
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <Label htmlFor="search">Buscar</Label>
          <div className="relative mt-1">
            <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="search"
              placeholder="Buscar..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
        </CardContent>
      </Card>

      {error && <ErrorMessage message={error} />}

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <LoadingSpinner size="lg" />
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              No se encontraron __ResourcesLabel__
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    {/* CUSTOMIZE: one <th> per column */}
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Nombre</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Creado</th>
                    {canMutate && (
                      <th className="px-4 py-3 text-right font-medium text-muted-foreground">Acciones</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id} className="border-b last:border-b-0 hover:bg-muted/30">
                      {/* CUSTOMIZE: one <td> per column; first cell is usually a <Link> to detail */}
                      <td className="px-4 py-3 font-medium">
                        <Link
                          to={`/__resources__/${item.id}`}
                          className="hover:underline text-[#1B3A5C] dark:text-[#E8A838]"
                        >
                          {item.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {new Date(item.createdAt).toLocaleDateString('es-BO')}
                      </td>
                      {canMutate && (
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => setEditing(item)}
                              title="Editar"
                            >
                              <Pencil className="size-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => setDeleting(item)}
                              title="Eliminar"
                            >
                              <Trash2 className="size-4 text-red-500" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totalCount > 0 && (
            <div className="flex items-center justify-between border-t px-4 py-3">
              <span className="text-sm text-muted-foreground">
                Página {pageIndex + 1} de {totalPages || 1}
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={goPrev} disabled={pageIndex === 0}>
                  Anterior
                </Button>
                <Button variant="outline" size="sm" onClick={goNext} disabled={!nextCursor}>
                  Siguiente
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {showCreate && (
        <FormModal
          onClose={() => setShowCreate(false)}
          onSuccess={() => {
            setShowCreate(false);
            setCursorStack([undefined]);
            setPageIndex(0);
            fetchPage();
          }}
        />
      )}
      {editing && (
        <FormModal
          item={editing}
          onClose={() => setEditing(null)}
          onSuccess={() => {
            setEditing(null);
            fetchPage(cursorStack[pageIndex]);
          }}
        />
      )}
      {deleting && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeleting(null);
          }}
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-lg">
            <h2 className="text-lg font-semibold">Eliminar __ResourceLabel__</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              ¿Seguro que desea eliminar {deleting.name}?
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeleting(null)}>
                Cancelar
              </Button>
              <Button variant="destructive" onClick={handleDelete}>
                Eliminar
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FormModal({
  item,
  onClose,
  onSuccess,
}: {
  item?: __Resource__;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const isEdit = !!item;
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormInput>({
    resolver: zodResolver(formSchema),
    // CUSTOMIZE: map item fields to defaultValues when editing
    defaultValues: item ? { name: item.name } : {},
  });

  const onSubmit = async (dto: FormInput) => {
    setSubmitting(true);
    setApiError(null);
    try {
      if (isEdit) {
        await api.put(`/__resources__/${item.id}`, dto);
      } else {
        await api.post('/__resources__', dto);
      }
      onSuccess();
    } catch (e: unknown) {
      setApiError(
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'Error al guardar',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border bg-card p-6 shadow-lg">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            {isEdit ? 'Editar __ResourceLabel__' : 'Nuevo __ResourceLabel__'}
          </h2>
          <button onClick={onClose} aria-label="Cerrar">
            <X className="size-5" />
          </button>
        </div>

        {apiError && <ErrorMessage message={apiError} className="mb-4" />}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {/* CUSTOMIZE: one <div> per field. Grid for side-by-side pairs (see ClientsPage for reference). */}
          <div>
            <Label htmlFor="name">Nombre *</Label>
            <Input id="name" {...register('name')} className="mt-1" />
            {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name.message}</p>}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
            >
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {isEdit ? 'Guardar' : 'Crear'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
