import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Loader2,
  Plus,
  Search,
  UserX,
  Pencil,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { api } from '@lib/api';
import { useAuthStore } from '@stores/authStore';
import { Button } from '@components/ui/button';
import { Input } from '@components/ui/input';
import { Label } from '@components/ui/label';
import { Card, CardContent } from '@components/ui/card';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { ErrorMessage } from '@components/shared/ErrorMessage';
import type { ApiResponse, PaginatedResult, Role, User } from '../../types/index.js';

// ─── Schemas ──────────────────────────────────────────────────────────────────

const ROLES: Role[] = ['ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'];

const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrador',
  GERENTE: 'Gerente',
  SUPERVISOR: 'Supervisor',
  AUDITOR: 'Auditor',
  CONSULTOR: 'Consultor',
};

const createUserSchema = z.object({
  fullName: z.string().min(2, 'El nombre debe tener al menos 2 caracteres').max(255),
  email: z.string().email('Correo electrónico inválido'),
  role: z.enum(['ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'], {
    error: 'Seleccione un rol',
  }),
  authType: z.enum(['password', 'oauth']),
  password: z.string().optional(),
}).refine(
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
  { message: 'La contraseña debe tener mínimo 8 caracteres, una mayúscula, una minúscula, un número y un carácter especial', path: ['password'] },
);

const editUserSchema = z.object({
  fullName: z.string().min(2, 'El nombre debe tener al menos 2 caracteres').max(255),
  email: z.string().email('Correo electrónico inválido'),
  role: z.enum(['ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR']),
  isActive: z.boolean(),
});

type CreateUserInput = z.infer<typeof createUserSchema>;
type EditUserInput = z.infer<typeof editUserSchema>;

// ─── Main Component ───────────────────────────────────────────────────────────

export default function UsersPage() {
  const { user: currentUser } = useAuthStore();

  if (currentUser?.role !== 'ADMIN') {
    return <Navigate to="/dashboard" replace />;
  }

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

  // Filters
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<Role | ''>('');
  const [statusFilter, setStatusFilter] = useState<'' | 'true' | 'false'>('');

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [deactivatingUser, setDeactivatingUser] = useState<User | null>(null);
  const [roleChangeUser, setRoleChangeUser] = useState<User | null>(null);
  const [newRole, setNewRole] = useState<Role>('AUDITOR');

  const PAGE_SIZE = 25;

  const fetchUsers = useCallback(async (cursor?: string) => {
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
  }, [roleFilter, statusFilter, search]);

  useEffect(() => {
    setCursors([undefined]);
    setCurrentPage(0);
    fetchUsers();
  }, [fetchUsers]);

  const goNextPage = () => {
    if (!nextCursor) return;
    const newCursors = [...cursors];
    if (!newCursors[currentPage + 1]) {
      newCursors[currentPage + 1] = nextCursor;
    }
    setCursors(newCursors);
    setCurrentPage((p) => p + 1);
    fetchUsers(nextCursor);
  };

  const goPrevPage = () => {
    if (currentPage === 0) return;
    const prevPage = currentPage - 1;
    setCurrentPage(prevPage);
    fetchUsers(cursors[prevPage]);
  };

  const handleCreateSuccess = () => {
    setShowCreateModal(false);
    setCursors([undefined]);
    setCurrentPage(0);
    fetchUsers();
  };

  const handleEditSuccess = () => {
    setEditingUser(null);
    fetchUsers(cursors[currentPage]);
  };

  const handleDeactivate = async () => {
    if (!deactivatingUser) return;
    try {
      await api.delete(`/users/${deactivatingUser.id}`);
      setDeactivatingUser(null);
      fetchUsers(cursors[currentPage]);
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
      fetchUsers(cursors[currentPage]);
    } catch {
      setError('Error al cambiar el rol del usuario');
      setRoleChangeUser(null);
    }
  };

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Gestión de Usuarios</h1>
          <p className="text-sm text-muted-foreground">
            Administre los usuarios del sistema ({totalCount} total)
          </p>
        </div>
        <Button
          onClick={() => setShowCreateModal(true)}
          className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
          size="lg"
        >
          <Plus className="size-4" />
          Nuevo Usuario
        </Button>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <div className="flex-1">
              <Label htmlFor="search">Buscar</Label>
              <div className="relative mt-1">
                <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="search"
                  placeholder="Buscar por nombre o correo..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
            <div className="w-full lg:w-48">
              <Label htmlFor="role-filter">Rol</Label>
              <select
                id="role-filter"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as Role | '')}
                className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
              >
                <option value="">Todos los roles</option>
                {ROLES.map((r) => (
                  <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                ))}
              </select>
            </div>
            <div className="w-full lg:w-48">
              <Label htmlFor="status-filter">Estado</Label>
              <select
                id="status-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as '' | 'true' | 'false')}
                className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
              >
                <option value="">Todos</option>
                <option value="true">Activo</option>
                <option value="false">Inactivo</option>
              </select>
            </div>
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
          ) : users.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              No se encontraron usuarios
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Nombre</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Correo</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Rol</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Estado</th>
                    <th className="px-4 py-3 text-left font-medium text-muted-foreground">Creado</th>
                    <th className="px-4 py-3 text-right font-medium text-muted-foreground">Acciones</th>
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

          {/* Pagination */}
          {totalCount > 0 && (
            <div className="flex items-center justify-between border-t px-4 py-3">
              <span className="text-sm text-muted-foreground">
                Página {currentPage + 1} de {totalPages || 1}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={goPrevPage}
                  disabled={currentPage === 0}
                >
                  Anterior
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={goNextPage}
                  disabled={!nextCursor}
                >
                  Siguiente
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modals */}
      {showCreateModal && (
        <CreateUserModal
          onClose={() => setShowCreateModal(false)}
          onSuccess={handleCreateSuccess}
        />
      )}
      {editingUser && (
        <EditUserModal
          user={editingUser}
          onClose={() => setEditingUser(null)}
          onSuccess={handleEditSuccess}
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


// ─── User Row ─────────────────────────────────────────────────────────────────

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

  return (
    <tr className="border-b last:border-b-0 hover:bg-muted/30 transition-colors">
      <td className="px-4 py-3 font-medium text-foreground">{user.fullName}</td>
      <td className="px-4 py-3 text-muted-foreground">{user.email}</td>
      <td className="px-4 py-3">
        <RoleBadge role={user.role} />
      </td>
      <td className="px-4 py-3">
        <StatusBadge isActive={user.isActive} />
      </td>
      <td className="px-4 py-3 text-muted-foreground">
        {new Date(user.createdAt).toLocaleDateString('es-BO', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        })}
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-end gap-1">
          <Button variant="ghost" size="icon-sm" title="Editar" onClick={onEdit}>
            <Pencil className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title="Cambiar rol"
            onClick={onRoleChange}
            disabled={isSelf}
          >
            <ShieldCheck className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title="Desactivar"
            onClick={onDeactivate}
            disabled={isSelf || !user.isActive}
          >
            <UserX className="size-4" />
          </Button>
        </div>
      </td>
    </tr>
  );
}

// ─── Badges ───────────────────────────────────────────────────────────────────

function RoleBadge({ role }: { role: Role }) {
  const colors: Record<Role, string> = {
    ADMIN: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-300',
    GERENTE: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300',
    SUPERVISOR: 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-300',
    AUDITOR: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
    CONSULTOR: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300',
  };

  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${colors[role]}`}>
      {ROLE_LABELS[role]}
    </span>
  );
}

function StatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
        isActive
          ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300'
          : 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-300'
      }`}
    >
      {isActive ? 'Activo' : 'Inactivo'}
    </span>
  );
}

// ─── Modal Backdrop ───────────────────────────────────────────────────────────

function ModalBackdrop({
  children,
  onClose,
}: {
  children: React.ReactNode;
  onClose: () => void;
}) {
  return (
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

// ─── Create User Modal ───────────────────────────────────────────────────────

function CreateUserModal({
  onClose,
  onSuccess,
}: {
  onClose: () => void;
  onSuccess: () => void;
}) {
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
      if (data.authType === 'password' && data.password) {
        body.password = data.password;
      } else {
        body.useOAuth = true;
      }
      await api.post('/users', body);
      onSuccess();
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { message?: string; errors?: { field?: string; message: string }[] } } })?.response?.data;
      const fieldErrors = resp?.errors;
      if (fieldErrors && fieldErrors.length > 0) {
        const msg = fieldErrors.map((e) => e.field ? `${e.field}: ${e.message}` : e.message).join(', ');
        setApiError(msg);
      } else {
        setApiError(resp?.message ?? 'Error al crear el usuario');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalBackdrop onClose={onClose}>
      <div className="w-full max-w-lg rounded-xl border bg-card p-6 shadow-lg">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">Crear Nuevo Usuario</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Cerrar">
            <X className="size-5" />
          </button>
        </div>

        {apiError && <ErrorMessage message={apiError} className="mb-4" />}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <Label htmlFor="create-name">Nombre completo</Label>
            <Input id="create-name" {...register('fullName')} className="mt-1" />
            {errors.fullName && <p className="mt-1 text-xs text-red-600">{errors.fullName.message}</p>}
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
              className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
            {errors.role && <p className="mt-1 text-xs text-red-600">{errors.role.message}</p>}
          </div>

          <div>
            <Label htmlFor="create-auth">Tipo de autenticación</Label>
            <select
              id="create-auth"
              {...register('authType')}
              className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
            >
              <option value="password">Contraseña</option>
              <option value="oauth">OAuth (Google/Microsoft/LinkedIn)</option>
            </select>
          </div>

          {authType === 'password' && (
            <div>
              <Label htmlFor="create-password">Contraseña</Label>
              <Input id="create-password" type="password" {...register('password')} className="mt-1" />
              {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>}
            </div>
          )}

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
              Crear Usuario
            </Button>
          </div>
        </form>
      </div>
    </ModalBackdrop>
  );
}


// ─── Edit User Modal ──────────────────────────────────────────────────────────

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
    <ModalBackdrop onClose={onClose}>
      <div className="w-full max-w-lg rounded-xl border bg-card p-6 shadow-lg">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">Editar Usuario</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Cerrar">
            <X className="size-5" />
          </button>
        </div>

        {apiError && <ErrorMessage message={apiError} className="mb-4" />}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <Label htmlFor="edit-name">Nombre completo</Label>
            <Input id="edit-name" {...register('fullName')} className="mt-1" />
            {errors.fullName && <p className="mt-1 text-xs text-red-600">{errors.fullName.message}</p>}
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
              className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <input
              id="edit-active"
              type="checkbox"
              {...register('isActive')}
              className="size-4 rounded border-gray-300"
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
              className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
            >
              {submitting && <Loader2 className="size-4 animate-spin" />}
              Guardar Cambios
            </Button>
          </div>
        </form>
      </div>
    </ModalBackdrop>
  );
}

// ─── Confirm Modal ────────────────────────────────────────────────────────────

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
      <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-lg">
        <h2 className="text-lg font-semibold text-foreground">{title}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{message}</p>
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

// ─── Role Change Modal ────────────────────────────────────────────────────────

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
    <ModalBackdrop onClose={onCancel}>
      <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-lg">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">Cambiar Rol</h2>
          <button onClick={onCancel} className="text-muted-foreground hover:text-foreground" aria-label="Cerrar">
            <X className="size-5" />
          </button>
        </div>

        <p className="text-sm text-muted-foreground">
          Cambiar el rol de <span className="font-medium text-foreground">{user.fullName}</span>
        </p>

        <div className="mt-4">
          <Label htmlFor="new-role">Nuevo rol</Label>
          <select
            id="new-role"
            value={newRole}
            onChange={(e) => onRoleSelect(e.target.value as Role)}
            className="mt-1 flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100"
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>{ROLE_LABELS[r]}</option>
            ))}
          </select>
        </div>

        <div className="mt-2 text-xs text-muted-foreground">
          Rol actual: <RoleBadge role={user.role} /> → Nuevo: <RoleBadge role={newRole} />
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={loading || newRole === user.role}
            className="bg-[#1B3A5C] text-white hover:bg-[#1B3A5C]/90"
          >
            {loading && <Loader2 className="size-4 animate-spin" />}
            Confirmar Cambio
          </Button>
        </div>
      </div>
    </ModalBackdrop>
  );
}
