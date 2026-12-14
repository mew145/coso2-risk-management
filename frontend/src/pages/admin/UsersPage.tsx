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
import { ROLE_LABELS } from '@lib/roles';
import { toast } from '@lib/toast';
import { useAuthStore } from '@stores/authStore';
import { Loader2, Mail, Pencil, Plus, ShieldCheck, UserX, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate } from 'react-router-dom';
import { z } from 'zod';
import type { ApiResponse, PaginatedResult, Role, User } from '../../types/index.js';

const ROLES: Role[] = ['ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'];

const ROLE_COLORS: Record<Role, { bg: string; color: string }> = {
  ADMIN: { bg: 'rgb(27 58 92 / 0.12)', color: '#1B3A5C' },
  GERENTE: { bg: 'rgb(232 168 56 / 0.28)', color: '#1B3A5C' },
  SUPERVISOR: { bg: 'rgb(245 158 11 / 0.12)', color: 'var(--color-status-yellow)' },
  AUDITOR: { bg: 'rgb(16 185 129 / 0.12)', color: 'var(--color-status-green)' },
  CONSULTOR: { bg: 'rgb(100 116 139 / 0.12)', color: 'var(--color-status-slate)' },
};

const ROLE_CHIPS = [
  { label: 'Todos los roles', value: '' },
  ...ROLES.map((r) => ({ label: ROLE_LABELS[r], value: r })),
];

const createUserSchema = z
  .object({
    fullName: z.string().min(2, 'El nombre debe tener al menos 2 caracteres').max(255),
    email: z.string().email('Correo electrónico inválido'),
    role: z.enum(['ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'], {
      error: 'Seleccione un rol',
    }),
    authType: z.enum(['password', 'oauth']),
    password: z.string().optional(),
  })
  .refine(
    (data) => {
      if (data.authType === 'password') {
        if (!data.password || data.password.length < 8) return false;
        if (!/[A-Z]/.test(data.password)) return false;
        if (!/[a-z]/.test(data.password)) return false;
        if (!/[0-9]/.test(data.password)) return false;
        if (!/[^A-Za-z0-9]/.test(data.password)) return false;
      }
      return true;
    },
    {
      message:
        'La contraseña debe tener mínimo 8 caracteres, una mayúscula, una minúscula, un número y un carácter especial',
      path: ['password'],
    },
  );

const editUserSchema = z.object({
  fullName: z.string().min(2, 'El nombre debe tener al menos 2 caracteres').max(255),
  email: z.string().email('Correo electrónico inválido'),
  role: z.enum(['ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR']),
  isActive: z.boolean(),
});

type CreateUserInput = z.infer<typeof createUserSchema>;
type EditUserInput = z.infer<typeof editUserSchema>;

function initialsOf(name: string) {
  return name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0] ?? '')
    .join('')
    .toUpperCase();
}

// Guard en un wrapper: el contenido (con todos sus hooks) solo se monta para
// ADMIN, así ningún hook queda detrás de un return condicional.
export default function UsersPage() {
  const role = useAuthStore((s) => s.user?.role);
  if (role !== 'ADMIN') return <Navigate to="/dashboard" replace />;
  return <UsersPageContent />;
}

function UsersPageContent() {
  const [users, setUsers] = useState<User[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [currentPage, setCurrentPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [kpis, setKpis] = useState({ total: 0, active: 0, inactive: 0, admins: 0 });

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<Role | ''>('');
  const [statusFilter, setStatusFilter] = useState<'' | 'true' | 'false'>('');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [deactivatingUser, setDeactivatingUser] = useState<User | null>(null);
  const [roleChangeUser, setRoleChangeUser] = useState<User | null>(null);
  const [newRole, setNewRole] = useState<Role>('AUDITOR');

  const PAGE_SIZE = 25;

  const fetchKpis = useCallback(async () => {
    try {
      const [tot, act, ina, adm] = await Promise.all([
        api.get<ApiResponse<PaginatedResult<User>>>('/users?limit=1'),
        api.get<ApiResponse<PaginatedResult<User>>>('/users?isActive=true&limit=1'),
        api.get<ApiResponse<PaginatedResult<User>>>('/users?isActive=false&limit=1'),
        api.get<ApiResponse<PaginatedResult<User>>>('/users?role=ADMIN&limit=1'),
      ]);
      setKpis({
        total: tot.data.data?.totalCount ?? 0,
        active: act.data.data?.totalCount ?? 0,
        inactive: ina.data.data?.totalCount ?? 0,
        admins: adm.data.data?.totalCount ?? 0,
      });
    } catch {
      /* ignore */
    }
  }, []);

  const fetchUsers = useCallback(
    async (cursor?: string) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (cursor) params.set('cursor', cursor);
        params.set('limit', String(PAGE_SIZE));
        if (roleFilter) params.set('role', roleFilter);
        if (statusFilter) params.set('isActive', statusFilter);
        if (search.trim()) params.set('search', search.trim());
        const { data } = await api.get<ApiResponse<PaginatedResult<User>>>(`/users?${params}`);
        if (data.success && data.data) {
          setUsers(data.data.items);
          setTotalCount(data.data.totalCount);
          setNextCursor(data.data.nextCursor);
        }
      } catch {
        setError('Error al cargar los usuarios');
      } finally {
        setLoading(false);
      }
    },
    [roleFilter, statusFilter, search],
  );

  useEffect(() => {
    fetchKpis();
  }, [fetchKpis]);

  useEffect(() => {
    setCursors([undefined]);
    setCurrentPage(0);
    fetchUsers();
  }, [fetchUsers]);

  const goNextPage = () => {
    if (!nextCursor || loading) return; // lock contra doble-click
    const newCursors = [...cursors];
    if (!newCursors[currentPage + 1]) newCursors[currentPage + 1] = nextCursor;
    setCursors(newCursors);
    setCurrentPage((p) => p + 1);
    fetchUsers(nextCursor);
  };

  const goPrevPage = () => {
    if (currentPage === 0 || loading) return; // lock contra doble-click
    const prev = currentPage - 1;
    setCurrentPage(prev);
    fetchUsers(cursors[prev]);
  };

  const afterMutation = () => {
    fetchKpis();
    setCursors([undefined]);
    setCurrentPage(0);
    fetchUsers();
  };

  const handleDeactivate = async () => {
    if (!deactivatingUser) return;
    try {
      await api.delete(`/users/${deactivatingUser.id}`);
      setDeactivatingUser(null);
      afterMutation();
    } catch {
      setError('Error al desactivar el usuario');
      setDeactivatingUser(null);
    }
  };

  const handleRoleChange = async () => {
    if (!roleChangeUser) return;
    try {
      await api.patch(`/users/${roleChangeUser.id}/role`, { role: newRole });
      setRoleChangeUser(null);
      afterMutation();
    } catch {
      setError('Error al cambiar el rol del usuario');
      setRoleChangeUser(null);
    }
  };

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  return (
    <div className="space-y-6">
      <PageHead
        title="Usuarios"
        sub={`${kpis.total} usuario${kpis.total !== 1 ? 's' : ''} registrados`}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setShowInviteModal(true)}>
              <Mail className="size-4" />
              Invitar por correo
            </Button>
            <Button
              onClick={() => setShowCreateModal(true)}
              className="text-white hover:opacity-90"
              style={{ background: 'var(--ds-primary)' }}
            >
              <Plus className="size-4" />
              Nuevo Usuario
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard label="Total usuarios" value={kpis.total} />
        <KpiCard label="Activos" value={kpis.active} valueColor="var(--color-status-green)" />
        <KpiCard label="Inactivos" value={kpis.inactive} valueColor="var(--color-status-red)" />
        <KpiCard label="Administradores" value={kpis.admins} valueColor="var(--ds-primary)" />
      </div>

      <FilterBar
        search={search}
        onSearch={setSearch}
        placeholder="Buscar por nombre o correo…"
        chips={ROLE_CHIPS}
        activeChip={roleFilter}
        onChip={(v) => setRoleFilter(v as Role | '')}
        actions={
          <select
            aria-label="Filtrar por estado"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as '' | 'true' | 'false')}
            className="rounded-lg border px-2.5 py-1.5 text-[12.5px] bg-card text-[var(--ds-fg)] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]"
            style={{ borderColor: 'var(--ds-border)', height: '32px' }}
          >
            <option value="">Todos los estados</option>
            <option value="true">Activos</option>
            <option value="false">Inactivos</option>
          </select>
        }
      />

      {error && <ErrorMessage message={error} />}

      <div
        className="rounded-[var(--ds-radius-card,14px)] border bg-card overflow-hidden"
        style={{ borderColor: 'var(--ds-border)', boxShadow: 'var(--ds-shadow-sm)' }}
      >
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <LoadingSpinner size="lg" />
          </div>
        ) : users.length === 0 ? (
          <div className="py-12 text-center text-[13px] text-[var(--ds-fg-muted)]">
            No se encontraron usuarios
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr
                  className="border-b text-left text-[11px] uppercase tracking-[0.04em] text-[var(--ds-fg-subtle)]"
                  style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-bg-sunken)' }}
                >
                  <th className="px-4 py-3 font-medium">Usuario</th>
                  <th className="px-4 py-3 font-medium">Rol</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 font-medium">Creado</th>
                  <th className="px-4 py-3 text-right font-medium">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <UserRow
                    key={u.id}
                    user={u}
                    onEdit={() => setEditingUser(u)}
                    onDeactivate={() => setDeactivatingUser(u)}
                    onRoleChange={() => {
                      setRoleChangeUser(u);
                      setNewRole(u.role);
                    }}
                  />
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
            <span className="text-[12.5px] text-[var(--ds-fg-muted)]">
              Página {currentPage + 1} de {totalPages || 1} · {totalCount} total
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

      {showInviteModal && (
        <InviteUserModal
          onClose={() => setShowInviteModal(false)}
          onSuccess={() => {
            setShowInviteModal(false);
            afterMutation();
          }}
        />
      )}
      {showCreateModal && (
        <CreateUserModal
          onClose={() => setShowCreateModal(false)}
          onSuccess={() => {
            setShowCreateModal(false);
            afterMutation();
          }}
        />
      )}
      {editingUser && (
        <EditUserModal
          user={editingUser}
          onClose={() => setEditingUser(null)}
          onSuccess={() => {
            setEditingUser(null);
            afterMutation();
          }}
        />
      )}
      {deactivatingUser && (
        <ConfirmModal
          title="Desactivar usuario"
          message={`¿Está seguro de que desea desactivar a "${deactivatingUser.fullName}"? Se revocarán todas sus sesiones activas.`}
          confirmLabel="Desactivar"
          onConfirm={handleDeactivate}
          onCancel={() => setDeactivatingUser(null)}
        />
      )}
      {roleChangeUser && (
        <RoleChangeModal
          user={roleChangeUser}
          newRole={newRole}
          onRoleSelect={setNewRole}
          onConfirm={handleRoleChange}
          onCancel={() => setRoleChangeUser(null)}
        />
      )}
    </div>
  );
}

function UserRow({
  user,
  onEdit,
  onDeactivate,
  onRoleChange,
}: {
  user: User;
  onEdit: () => void;
  onDeactivate: () => void;
  onRoleChange: () => void;
}) {
  const { user: currentUser } = useAuthStore();
  const isSelf = currentUser?.id === user.id;
  const initials = initialsOf(user.fullName);

  return (
    <tr
      className="border-b last:border-0 transition-colors hover:bg-[var(--ds-hover)]"
      style={{ borderColor: 'var(--ds-border)' }}
    >
      <td className="px-4 py-3">
        <div className="flex items-center gap-3">
          <div
            className="size-8 shrink-0 rounded-full flex items-center justify-center text-[11.5px] font-bold text-white"
            style={{ background: 'var(--ds-primary)' }}
          >
            {initials}
          </div>
          <div>
            <div className="font-semibold text-[13px] text-[var(--ds-fg)]">{user.fullName}</div>
            <div className="text-[11.5px] text-[var(--ds-fg-muted)]">{user.email}</div>
          </div>
        </div>
      </td>
      <td className="px-4 py-3">
        <RoleBadge role={user.role} />
      </td>
      <td className="px-4 py-3">
        <UserStatusBadge isActive={user.isActive} />
      </td>
      <td className="px-4 py-3 text-[12.5px] text-[var(--ds-fg-muted)]">
        {new Date(user.createdAt).toLocaleDateString('es-BO', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        })}
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            title="Editar"
            aria-label={`Editar a ${user.fullName}`}
            onClick={onEdit}
          >
            <Pencil className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title="Cambiar rol"
            aria-label={`Cambiar rol de ${user.fullName}`}
            onClick={onRoleChange}
            disabled={isSelf}
          >
            <ShieldCheck className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title="Desactivar"
            aria-label={`Desactivar a ${user.fullName}`}
            onClick={onDeactivate}
            disabled={isSelf || !user.isActive}
          >
            <UserX className="size-3.5" />
          </Button>
        </div>
      </td>
    </tr>
  );
}

export function RoleBadge({ role }: { role: Role }) {
  const css = ROLE_COLORS[role];
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-medium"
      style={{ background: css.bg, color: css.color }}
    >
      {ROLE_LABELS[role]}
    </span>
  );
}

function UserStatusBadge({ isActive }: { isActive: boolean }) {
  const css = isActive
    ? { bg: 'rgb(16 185 129 / 0.12)', color: 'var(--color-status-green)' }
    : { bg: 'rgb(239 68 68 / 0.12)', color: 'var(--color-status-red)' };
  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-medium"
      style={{ background: css.bg, color: css.color }}
    >
      {isActive ? 'Activo' : 'Inactivo'}
    </span>
  );
}

function ModalBackdrop({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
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
      {children}
    </div>
  );
}

function ModalCard({
  children,
  title,
  onClose,
}: {
  children: React.ReactNode;
  title: string;
  onClose: () => void;
}) {
  return (
    <ModalBackdrop onClose={onClose}>
      <div
        className="w-full max-w-lg rounded-[var(--ds-radius-card,14px)] border bg-card p-6 shadow-lg"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-[var(--ds-fg)]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]"
            aria-label="Cerrar"
          >
            <X className="size-4.5" />
          </button>
        </div>
        {children}
      </div>
    </ModalBackdrop>
  );
}

const selectCls =
  'mt-1 flex h-9 w-full rounded-lg border px-3 py-1 text-[13px] bg-card text-[var(--ds-fg)] outline-none focus:ring-2 focus:ring-[var(--ds-primary)]';

function CreateUserModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<CreateUserInput>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { authType: 'password', role: 'AUDITOR' },
  });

  const authType = watch('authType');

  const onSubmit = async (data: CreateUserInput) => {
    setSubmitting(true);
    setApiError(null);
    try {
      const body: Record<string, unknown> = {
        fullName: data.fullName,
        email: data.email,
        role: data.role,
        isActive: true,
      };
      if (data.authType === 'password' && data.password) body.password = data.password;
      else body.useOAuth = true;
      await api.post('/users', body);
      onSuccess();
    } catch (err: unknown) {
      const resp = (
        err as {
          response?: {
            data?: { message?: string; errors?: { field?: string; message: string }[] };
          };
        }
      )?.response?.data;
      const fieldErrors = resp?.errors;
      if (fieldErrors && fieldErrors.length > 0) {
        setApiError(
          fieldErrors.map((e) => (e.field ? `${e.field}: ${e.message}` : e.message)).join(', '),
        );
      } else {
        setApiError(resp?.message ?? 'Error al crear el usuario');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalCard title="Crear Nuevo Usuario" onClose={onClose}>
      {apiError && <ErrorMessage message={apiError} className="mb-4" />}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <Label htmlFor="create-name">Nombre completo</Label>
          <Input id="create-name" {...register('fullName')} className="mt-1" />
          {errors.fullName && (
            <p className="mt-1 text-xs text-red-600">{errors.fullName.message}</p>
          )}
        </div>
        <div>
          <Label htmlFor="create-email">Correo electrónico</Label>
          <Input id="create-email" type="email" {...register('email')} className="mt-1" />
          {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
        </div>
        <div>
          <Label htmlFor="create-role">Rol</Label>
          <select
            id="create-role"
            {...register('role')}
            className={selectCls}
            style={{ borderColor: 'var(--ds-border)' }}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
          {errors.role && <p className="mt-1 text-xs text-red-600">{errors.role.message}</p>}
        </div>
        <div>
          <Label htmlFor="create-auth">Tipo de autenticación</Label>
          <select
            id="create-auth"
            {...register('authType')}
            className={selectCls}
            style={{ borderColor: 'var(--ds-border)' }}
          >
            <option value="password">Contraseña</option>
            <option value="oauth">OAuth (Google/Microsoft/LinkedIn)</option>
          </select>
        </div>
        {authType === 'password' && (
          <div>
            <Label htmlFor="create-password">Contraseña</Label>
            <Input
              id="create-password"
              type="password"
              {...register('password')}
              className="mt-1"
            />
            {errors.password && (
              <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>
            )}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="submit"
            disabled={submitting}
            className="text-white hover:opacity-90"
            style={{ background: 'var(--ds-primary)' }}
          >
            {submitting && <Loader2 className="size-4 animate-spin" />}
            Crear Usuario
          </Button>
        </div>
      </form>
    </ModalCard>
  );
}

const inviteSchema = z.object({
  fullName: z.string().trim().min(2, 'El nombre completo es requerido').max(200),
  email: z.string().email('Correo electrónico inválido'),
  role: z.enum(['ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR']),
});
type InviteInput = z.infer<typeof inviteSchema>;

/** POST /auth/invite (solo ADMIN): crea la cuenta inactiva y envía el enlace de activación. */
function InviteUserModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<InviteInput>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { role: 'AUDITOR' },
  });

  const onSubmit = async (data: InviteInput) => {
    setSubmitting(true);
    setApiError(null);
    try {
      await api.post('/auth/invite', data);
      toast.success(`Invitación enviada a ${data.email}`);
      onSuccess();
    } catch (err: unknown) {
      const resp = (
        err as {
          response?: {
            data?: { message?: string; errors?: { field?: string; message: string }[] };
          };
        }
      )?.response?.data;
      const fieldErrors = resp?.errors;
      setApiError(
        fieldErrors && fieldErrors.length > 0
          ? fieldErrors.map((e) => e.message).join(', ')
          : (resp?.message ?? 'Error al enviar la invitación'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalCard title="Invitar usuario por correo" onClose={onClose}>
      <p className="mb-4 text-[12.5px] text-[var(--ds-fg-muted)]">
        Se creará la cuenta inactiva y el usuario recibirá un enlace para definir su contraseña.
      </p>
      {apiError && <ErrorMessage message={apiError} className="mb-4" />}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <Label htmlFor="invite-name">Nombre completo</Label>
          <Input id="invite-name" {...register('fullName')} className="mt-1" />
          {errors.fullName && (
            <p className="mt-1 text-xs text-red-600">{errors.fullName.message}</p>
          )}
        </div>
        <div>
          <Label htmlFor="invite-email">Correo electrónico</Label>
          <Input id="invite-email" type="email" {...register('email')} className="mt-1" />
          {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
        </div>
        <div>
          <Label htmlFor="invite-role">Rol</Label>
          <select
            id="invite-role"
            {...register('role')}
            className={selectCls}
            style={{ borderColor: 'var(--ds-border)' }}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="submit"
            disabled={submitting}
            className="text-white hover:opacity-90"
            style={{ background: 'var(--ds-primary)' }}
          >
            {submitting ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}
            Enviar invitación
          </Button>
        </div>
      </form>
    </ModalCard>
  );
}

function EditUserModal({
  user,
  onClose,
  onSuccess,
}: {
  user: User;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<EditUserInput>({
    resolver: zodResolver(editUserSchema),
    defaultValues: {
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
    },
  });

  const onSubmit = async (data: EditUserInput) => {
    setSubmitting(true);
    setApiError(null);
    try {
      await api.put(`/users/${user.id}`, data);
      onSuccess();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Error al actualizar el usuario';
      setApiError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalCard title="Editar Usuario" onClose={onClose}>
      {apiError && <ErrorMessage message={apiError} className="mb-4" />}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <Label htmlFor="edit-name">Nombre completo</Label>
          <Input id="edit-name" {...register('fullName')} className="mt-1" />
          {errors.fullName && (
            <p className="mt-1 text-xs text-red-600">{errors.fullName.message}</p>
          )}
        </div>
        <div>
          <Label htmlFor="edit-email">Correo electrónico</Label>
          <Input id="edit-email" type="email" {...register('email')} className="mt-1" />
          {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
        </div>
        <div>
          <Label htmlFor="edit-role">Rol</Label>
          <select
            id="edit-role"
            {...register('role')}
            className={selectCls}
            style={{ borderColor: 'var(--ds-border)' }}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <input
            id="edit-active"
            type="checkbox"
            {...register('isActive')}
            className="size-4 rounded"
          />
          <Label htmlFor="edit-active">Usuario activo</Label>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="submit"
            disabled={submitting}
            className="text-white hover:opacity-90"
            style={{ background: 'var(--ds-primary)' }}
          >
            {submitting && <Loader2 className="size-4 animate-spin" />}
            Guardar Cambios
          </Button>
        </div>
      </form>
    </ModalCard>
  );
}

function ConfirmModal({
  title,
  message,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const handleConfirm = async () => {
    setLoading(true);
    await onConfirm();
    setLoading(false);
  };
  return (
    <ModalBackdrop onClose={onCancel}>
      <div
        className="w-full max-w-md rounded-[var(--ds-radius-card,14px)] border bg-card p-6 shadow-lg"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <h2 className="text-[15px] font-semibold text-[var(--ds-fg)]">{title}</h2>
        <p className="mt-2 text-[13px] text-[var(--ds-fg-muted)]">{message}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button variant="destructive" onClick={handleConfirm} disabled={loading}>
            {loading && <Loader2 className="size-4 animate-spin" />}
            {confirmLabel}
          </Button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

function RoleChangeModal({
  user,
  newRole,
  onRoleSelect,
  onConfirm,
  onCancel,
}: {
  user: User;
  newRole: Role;
  onRoleSelect: (role: Role) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const handleConfirm = async () => {
    setLoading(true);
    await onConfirm();
    setLoading(false);
  };
  return (
    <ModalCard title="Cambiar Rol" onClose={onCancel}>
      <p className="text-[13px] text-[var(--ds-fg-muted)]">
        Cambiar el rol de <span className="font-medium text-[var(--ds-fg)]">{user.fullName}</span>
      </p>
      <div className="mt-4">
        <Label htmlFor="new-role">Nuevo rol</Label>
        <select
          id="new-role"
          value={newRole}
          onChange={(e) => onRoleSelect(e.target.value as Role)}
          className={`${selectCls} mt-1`}
          style={{ borderColor: 'var(--ds-border)' }}
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      </div>
      <div className="mt-2 flex items-center gap-2 text-[12.5px] text-[var(--ds-fg-muted)]">
        <RoleBadge role={user.role} />
        <span>→</span>
        <RoleBadge role={newRole} />
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button
          onClick={handleConfirm}
          disabled={loading || newRole === user.role}
          className="text-white hover:opacity-90"
          style={{ background: 'var(--ds-primary)' }}
        >
          {loading && <Loader2 className="size-4 animate-spin" />}
          Confirmar Cambio
        </Button>
      </div>
    </ModalCard>
  );
}
