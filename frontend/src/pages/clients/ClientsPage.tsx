import { ErrorMessage } from '@components/shared/ErrorMessage';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { Button } from '@components/ui/button';
import { FilterBar } from '@components/ui/FilterBar';
import { Input } from '@components/ui/input';
import { KpiCard } from '@components/ui/KpiCard';
import { Label } from '@components/ui/label';
import { PageHead } from '@components/ui/PageHead';
import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import { Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import type { ApiResponse, Client, PaginatedResult } from '../../types/index.js';

const PAGE_SIZE = 25;

const clientSchema = z.object({
  businessName: z.string().min(2, 'Mínimo 2 caracteres'),
  nit: z.string().min(1, 'Requerido'),
  address: z.string().min(1, 'Requerido'),
  sector: z.string().min(1, 'Requerido'),
  contactPerson: z.string().min(1, 'Requerido'),
  phone: z.string().min(1, 'Requerido'),
  email: z.string().email('Email inválido'),
});
type ClientInput = z.infer<typeof clientSchema>;

function initialsOf(name: string): string {
  return name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0] ?? '')
    .join('')
    .toUpperCase();
}

export default function ClientsPage() {
  const { user } = useAuthStore();
  const canManage = user?.role === 'ADMIN' || user?.role === 'GERENTE';

  const [clients, setClients] = useState<Client[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [currentPage, setCurrentPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [deletingClient, setDeletingClient] = useState<Client | null>(null);

  const fetchClients = useCallback(
    async (cursor?: string) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (cursor) params.set('cursor', cursor);
        params.set('limit', String(PAGE_SIZE));
        if (search.trim()) params.set('search', search.trim());

        const { data } = await api.get<ApiResponse<PaginatedResult<Client>>>(`/clients?${params}`);
        if (data.success && data.data) {
          setClients(data.data.items);
          setTotalCount(data.data.totalCount);
          setNextCursor(data.data.nextCursor);
        }
      } catch {
        setError('Error al cargar empresas');
      } finally {
        setLoading(false);
      }
    },
    [search],
  );

  useEffect(() => {
    setCursors([undefined]);
    setCurrentPage(0);
    fetchClients();
  }, [fetchClients]);

  const goNextPage = () => {
    if (!nextCursor || loading) return; // lock contra doble-click
    const newCursors = [...cursors];
    if (!newCursors[currentPage + 1]) newCursors[currentPage + 1] = nextCursor;
    setCursors(newCursors);
    setCurrentPage((p) => p + 1);
    fetchClients(nextCursor);
  };

  const goPrevPage = () => {
    if (currentPage === 0 || loading) return; // lock contra doble-click
    const prevPage = currentPage - 1;
    setCurrentPage(prevPage);
    fetchClients(cursors[prevPage]);
  };

  const handleDelete = async () => {
    if (!deletingClient) return;
    try {
      await api.delete(`/clients/${deletingClient.id}`);
      setDeletingClient(null);
      fetchClients(cursors[currentPage]);
    } catch (err: unknown) {
      setError(
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          'Error al eliminar',
      );
      setDeletingClient(null);
    }
  };

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  // Derive sector count from loaded items (unique non-null sectors)
  const sectors = new Set(clients.map((c) => c.sector).filter(Boolean)).size;

  return (
    <div className="space-y-6">
      <PageHead
        title="Empresas Cliente"
        sub={`${totalCount} empresas registradas`}
        actions={
          canManage ? (
            <Button
              onClick={() => setShowCreateModal(true)}
              className="bg-[var(--ds-primary)] text-white hover:opacity-90"
              size="sm"
            >
              <Plus className="size-4" />
              Nueva Empresa
            </Button>
          ) : undefined
        }
      />

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Total empresas" value={totalCount} />
        <KpiCard label="Sectores únicos" value={sectors} delta="En vista actual" />
        <KpiCard
          label="Con contacto registrado"
          value={clients.filter((c) => c.contactPerson).length}
          delta="En vista actual"
        />
        <KpiCard
          label="Con email registrado"
          value={clients.filter((c) => c.email).length}
          delta="En vista actual"
        />
      </div>

      {/* Filter bar */}
      <FilterBar
        search={search}
        onSearch={setSearch}
        placeholder="Buscar por razón social, NIT o sector…"
      />

      {error && <ErrorMessage message={error} />}

      {/* Table */}
      <div
        className="rounded-[var(--ds-radius-card,14px)] border bg-card overflow-hidden"
        style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
      >
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <LoadingSpinner size="lg" />
          </div>
        ) : clients.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-[var(--ds-fg-muted)]">
            No se encontraron empresas
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr
                  className="border-b text-left text-[11px] uppercase tracking-[0.04em] text-[var(--ds-fg-subtle)]"
                  style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-bg-sunken)' }}
                >
                  <th className="px-4 py-3 font-medium">Razón Social</th>
                  <th className="px-4 py-3 font-medium">NIT</th>
                  <th className="px-4 py-3 font-medium">Sector</th>
                  <th className="px-4 py-3 font-medium">Contacto</th>
                  <th className="px-4 py-3 font-medium">Teléfono</th>
                  <th className="px-4 py-3 font-medium">Email</th>
                  {canManage && <th className="px-4 py-3 text-right font-medium">Acciones</th>}
                </tr>
              </thead>
              <tbody>
                {clients.map((c) => (
                  <tr
                    key={c.id}
                    className="border-b last:border-0 transition-colors hover:bg-[var(--ds-hover)]"
                    style={{ borderColor: 'var(--ds-border)' }}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="flex size-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                          style={{ background: 'var(--ds-primary)' }}
                        >
                          {initialsOf(c.businessName)}
                        </div>
                        <Link
                          to={`/clients/${c.id}`}
                          className="font-medium text-[var(--ds-fg)] hover:text-[var(--ds-primary)] hover:underline"
                        >
                          {c.businessName}
                        </Link>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px] text-[var(--ds-fg-muted)]">
                      {c.nit}
                    </td>
                    <td className="px-4 py-3 text-[var(--ds-fg-muted)]">
                      {c.sector ? (
                        <span
                          className="rounded-full px-2 py-0.5 text-[11.5px] font-medium"
                          style={{ background: 'rgb(27 58 92 / 0.1)', color: 'var(--ds-primary)' }}
                        >
                          {c.sector}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-[var(--ds-fg-muted)]">
                      {c.contactPerson ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-[var(--ds-fg-muted)]">{c.phone ?? '—'}</td>
                    <td className="px-4 py-3 text-[var(--ds-fg-muted)]">{c.email ?? '—'}</td>
                    {canManage && (
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            title="Editar"
                            onClick={() => setEditingClient(c)}
                            className="rounded-md p-1.5 text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] hover:text-[var(--ds-fg)] transition-colors"
                          >
                            <Pencil className="size-4" />
                          </button>
                          <button
                            type="button"
                            title="Eliminar"
                            onClick={() => setDeletingClient(c)}
                            className="rounded-md p-1.5 hover:bg-[var(--ds-hover)] transition-colors"
                            style={{ color: 'var(--color-status-red)' }}
                          >
                            <Trash2 className="size-4" />
                          </button>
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
          <div
            className="flex items-center justify-between border-t px-4 py-3"
            style={{ borderColor: 'var(--ds-border)' }}
          >
            <span className="text-[12px] text-[var(--ds-fg-muted)]">
              Página {currentPage + 1} de {totalPages || 1}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={goPrevPage}
                disabled={currentPage === 0 || loading}
              >
                Anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={goNextPage}
                disabled={!nextCursor || loading}
              >
                Siguiente
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Modales */}
      {showCreateModal && (
        <ClientFormModal
          onClose={() => setShowCreateModal(false)}
          onSuccess={() => {
            setShowCreateModal(false);
            setCursors([undefined]);
            setCurrentPage(0);
            fetchClients();
          }}
        />
      )}
      {editingClient && (
        <ClientFormModal
          client={editingClient}
          onClose={() => setEditingClient(null)}
          onSuccess={() => {
            setEditingClient(null);
            fetchClients(cursors[currentPage]);
          }}
        />
      )}
      {deletingClient && (
        // biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop de modal: el clic fuera es atajo de mouse; el cierre por teclado está en los botones Cancelar/Cerrar del diálogo
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeletingClient(null);
          }}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md rounded-xl border bg-card p-6 shadow-xl"
            style={{ borderColor: 'var(--ds-border)' }}
          >
            <h2 className="text-[16px] font-semibold text-[var(--ds-fg)]">Eliminar empresa</h2>
            <p className="mt-2 text-[13px] text-[var(--ds-fg-muted)]">
              ¿Está seguro de que desea eliminar <strong>{deletingClient.businessName}</strong>?
              Esta acción no se puede deshacer.
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeletingClient(null)}>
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

// ─── Client Form Modal ────────────────────────────────────────────────────────

function ClientFormModal({
  client,
  onClose,
  onSuccess,
}: {
  client?: Client;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const isEdit = !!client;
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ClientInput>({
    resolver: zodResolver(clientSchema),
    defaultValues: client
      ? {
          businessName: client.businessName,
          nit: client.nit,
          address: client.address ?? '',
          sector: client.sector ?? '',
          contactPerson: client.contactPerson ?? '',
          phone: client.phone ?? '',
          email: client.email ?? '',
        }
      : {},
  });

  const onSubmit = async (data: ClientInput) => {
    setSubmitting(true);
    setApiError(null);
    try {
      if (isEdit) await api.put(`/clients/${client.id}`, data);
      else await api.post('/clients', data);
      onSuccess();
    } catch (err: unknown) {
      setApiError(
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
          'Error al guardar',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop de modal: el clic fuera es atajo de mouse; el cierre por teclado está en los botones Cancelar/Cerrar del diálogo
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-lg rounded-xl border bg-card p-6 shadow-xl max-h-[90vh] overflow-y-auto"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-[16px] font-semibold text-[var(--ds-fg)]">
            {isEdit ? 'Editar Empresa' : 'Nueva Empresa'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)] transition-colors"
            aria-label="Cerrar"
          >
            <X className="size-5" />
          </button>
        </div>

        {apiError && <ErrorMessage message={apiError} className="mb-4" />}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <Label htmlFor="businessName">Razón Social *</Label>
            <Input id="businessName" {...register('businessName')} className="mt-1" />
            {errors.businessName && (
              <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                {errors.businessName.message}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="nit">NIT *</Label>
              <Input id="nit" {...register('nit')} className="mt-1" />
              {errors.nit && (
                <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                  {errors.nit.message}
                </p>
              )}
            </div>
            <div>
              <Label htmlFor="sector">Sector *</Label>
              <Input id="sector" {...register('sector')} className="mt-1" />
              {errors.sector && (
                <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                  {errors.sector.message}
                </p>
              )}
            </div>
          </div>

          <div>
            <Label htmlFor="address">Dirección *</Label>
            <Input id="address" {...register('address')} className="mt-1" />
            {errors.address && (
              <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                {errors.address.message}
              </p>
            )}
          </div>

          <div>
            <Label htmlFor="contactPerson">Contacto *</Label>
            <Input id="contactPerson" {...register('contactPerson')} className="mt-1" />
            {errors.contactPerson && (
              <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                {errors.contactPerson.message}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="phone">Teléfono *</Label>
              <Input id="phone" {...register('phone')} className="mt-1" />
              {errors.phone && (
                <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                  {errors.phone.message}
                </p>
              )}
            </div>
            <div>
              <Label htmlFor="email">Email *</Label>
              <Input id="email" type="email" {...register('email')} className="mt-1" />
              {errors.email && (
                <p className="mt-1 text-[11.5px] text-[var(--color-status-red)]">
                  {errors.email.message}
                </p>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-[var(--ds-primary)] text-white hover:opacity-90"
            >
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {isEdit ? 'Guardar Cambios' : 'Crear Empresa'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
