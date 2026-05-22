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
import { ChevronLeft, ChevronRight, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import { PageHead } from '@components/ui/PageHead';
import { FilterBar } from '@components/ui/FilterBar';
// CUSTOMIZE: uncomment KpiCard if this page needs a stats row
// import { KpiCard } from '@components/ui/KpiCard';
import type { ApiResponse, PaginatedResult, __Resource__ } from '../../types/index.js';

// CUSTOMIZE: match backend Create__Resource__Dto / Update__Resource__Dto exactly.
const formSchema = z.object({
  name: z.string().min(2, 'Mínimo 2 caracteres').max(255),
  // description: z.string().max(1000).optional(),
});
type FormInput = z.infer<typeof formSchema>;

// CUSTOMIZE: add chip filters for status/type fields, e.g.:
// const STATUS_CHIPS = [
//   { label: 'Todos', value: '' },
//   { label: 'Activo', value: 'ACTIVO' },
//   { label: 'Cerrado', value: 'CERRADO' },
// ];

const PAGE_SIZE = 25;

export default function __Resource__sPage() {
  const { user } = useAuthStore();
  const canMutate = user?.role === 'ADMIN' || user?.role === 'GERENTE';

  const [items, setItems] = useState<__Resource__[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  // CUSTOMIZE: add state for chip filters, e.g.:
  // const [statusFilter, setStatusFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<__Resource__ | null>(null);
  const [deleting, setDeleting] = useState<__Resource__ | null>(null);

  const fetchPage = useCallback(
    async (cursor?: string) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
        if (cursor) params.set('cursor', cursor);
        if (search.trim()) params.set('search', search.trim());
        // CUSTOMIZE: add filter params here, e.g.:
        // if (statusFilter) params.set('status', statusFilter);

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
    [search /* , statusFilter */],
  );

  useEffect(() => {
    setCursorStack([]);
    fetchPage();
  }, [fetchPage]);

  const goNext = () => {
    if (!nextCursor) return;
    setCursorStack((prev) => [...prev, items[0]?.id ?? '']);
    fetchPage(nextCursor);
  };

  const goPrev = () => {
    const stack = [...cursorStack];
    stack.pop();
    setCursorStack(stack);
    fetchPage(stack[stack.length - 1]);
  };

  const handleDelete = async () => {
    if (!deleting) return;
    try {
      await api.delete(`/__resources__/${deleting.id}`);
      setDeleting(null);
      setCursorStack([]);
      fetchPage();
    } catch (e: unknown) {
      setError(
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          'Error al eliminar',
      );
      setDeleting(null);
    }
  };

  const page = cursorStack.length + 1;

  return (
    <div className="space-y-6">
      <PageHead
        title="__ResourcesLabel__"
        sub={`${totalCount} registro${totalCount !== 1 ? 's' : ''}`}
        actions={
          canMutate ? (
            <Button
              onClick={() => setShowCreate(true)}
              className="h-9 gap-2 rounded-lg bg-[#1B3A5C] px-4 text-[13px] text-white hover:bg-[#15304f]"
            >
              <Plus className="size-4" />
              Nuevo __ResourceLabel__
            </Button>
          ) : undefined
        }
      />

      {/* CUSTOMIZE: KpiCard row — uncomment and populate with real API data if needed
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Total" value={totalCount} />
        <KpiCard label="Activos" value={0} />
        <KpiCard label="..." value={0} />
        <KpiCard label="..." value={0} />
      </div>
      */}

      <FilterBar
        search={search}
        onSearch={setSearch}
        placeholder="Buscar __ResourcesLabel__…"
        // CUSTOMIZE: pass chips for status/type filtering
        // chips={STATUS_CHIPS}
        // activeChip={statusFilter}
        // onChip={setStatusFilter}
      />

      {error && <ErrorMessage message={error} />}

      {/* Table card */}
      <div
        className="overflow-hidden rounded-xl border"
        style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
      >
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <LoadingSpinner size="sm" />
          </div>
        ) : items.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-[var(--ds-fg-muted)]">
            No se encontraron __ResourcesLabel__
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr
                    className="border-b"
                    style={{ background: 'var(--ds-bg-sunken)', borderColor: 'var(--ds-border)' }}
                  >
                    {/* CUSTOMIZE: one <th> per column */}
                    <th className="px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">
                      Nombre
                    </th>
                    <th className="px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">
                      Creado
                    </th>
                    {canMutate && (
                      <th className="px-4 py-3 text-right text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">
                        Acciones
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr
                      key={item.id}
                      className="cursor-pointer border-b transition-colors hover:bg-[var(--ds-hover)] last:border-b-0"
                      style={{ borderColor: 'var(--ds-border)' }}
                    >
                      {/* CUSTOMIZE: one <td> per column — first cell is usually a link to detail */}
                      <td className="px-4 py-3 font-medium text-[var(--ds-fg)]">
                        {/* Replace with <Link to={`/__resources__/${item.id}`}> if detail page exists */}
                        {item.name}
                      </td>
                      <td className="px-4 py-3 text-[12.5px] text-[var(--ds-fg-muted)]">
                        {new Date(item.createdAt).toLocaleDateString('es-BO')}
                      </td>
                      {canMutate && (
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1">
                            <button
                              onClick={() => setEditing(item)}
                              title="Editar"
                              className="flex size-7 items-center justify-center rounded-lg text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] hover:text-[var(--ds-fg)]"
                            >
                              <Pencil className="size-3.5" />
                            </button>
                            <button
                              onClick={() => setDeleting(item)}
                              title="Eliminar"
                              className="flex size-7 items-center justify-center rounded-lg text-red-500 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-900/20"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div
              className="flex items-center justify-between border-t px-4 py-3"
              style={{ borderColor: 'var(--ds-border)' }}
            >
              <span className="text-[12px] text-[var(--ds-fg-muted)]">Página {page}</span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={cursorStack.length === 0}
                  onClick={goPrev}
                  className="h-7 gap-1 text-[12px]"
                >
                  <ChevronLeft className="size-3.5" />
                  Anterior
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!nextCursor}
                  onClick={goNext}
                  className="h-7 gap-1 text-[12px]"
                >
                  Siguiente
                  <ChevronRight className="size-3.5" />
                </Button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Create / Edit modal */}
      {(showCreate || editing) && (
        <FormModal
          item={editing ?? undefined}
          onClose={() => {
            setShowCreate(false);
            setEditing(null);
          }}
          onSuccess={() => {
            setShowCreate(false);
            setEditing(null);
            setCursorStack([]);
            fetchPage();
          }}
        />
      )}

      {/* Delete confirm */}
      {deleting && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => { if (e.target === e.currentTarget) setDeleting(null); }}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md rounded-xl border p-6 shadow-xl"
            style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
          >
            <h2 className="text-[16px] font-semibold text-[var(--ds-fg)]">
              Eliminar __ResourceLabel__
            </h2>
            <p className="mt-2 text-[13px] text-[var(--ds-fg-muted)]">
              ¿Seguro que desea eliminar <strong>{deleting.name}</strong>? Esta acción no se puede deshacer.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeleting(null)} className="h-8 text-[13px]">
                Cancelar
              </Button>
              <Button
                onClick={handleDelete}
                className="h-8 bg-red-600 text-[13px] text-white hover:bg-red-700"
              >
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
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          'Error al guardar',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border shadow-xl"
        style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
      >
        {/* Modal header */}
        <div
          className="flex items-center justify-between border-b px-6 py-4"
          style={{ borderColor: 'var(--ds-border)' }}
        >
          <h2 className="text-[15px] font-semibold text-[var(--ds-fg)]">
            {isEdit ? 'Editar __ResourceLabel__' : 'Nuevo __ResourceLabel__'}
          </h2>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className="flex size-7 items-center justify-center rounded-lg text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)]"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Modal body */}
        <div className="p-6">
          {apiError && <ErrorMessage message={apiError} className="mb-4" />}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {/* CUSTOMIZE: one block per field. Use grid grid-cols-2 gap-4 for side-by-side pairs. */}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="name" className="text-[12px] font-medium text-[var(--ds-fg-muted)]">
                Nombre *
              </Label>
              <Input id="name" {...register('name')} className="h-[34px] text-[13px]" />
              {errors.name && (
                <p className="text-[11.5px] text-red-600">{errors.name.message}</p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={onClose} className="h-8 text-[13px]">
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="h-8 gap-2 bg-[#1B3A5C] text-[13px] text-white hover:bg-[#15304f]"
              >
                {submitting && <Loader2 className="size-3.5 animate-spin" />}
                {isEdit ? 'Guardar' : 'Crear'}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
