import {
  BarChart3,
  Bell,
  BookOpen,
  Brain,
  Building2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileText,
  FolderOpen,
  LayoutDashboard,
  Settings,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { NavLink, useNavigate } from 'react-router-dom';
import { cn, resolveAvatarUrl } from '@lib/utils';
import { useAuthStore } from '@stores/authStore';
import { useNotificationStore } from '@stores/notificationStore';

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

const principalItems = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/clients',   icon: Building2,        label: 'Empresas' },
  { to: '/projects',  icon: FolderOpen,       label: 'Proyectos' },
];

const auditItems = [
  { to: '/questionnaires', icon: BookOpen,    label: 'Cuestionarios' },
  { to: '/risks',          icon: ShieldAlert, label: 'Riesgos' },
  { to: '/kri',            icon: BarChart3,   label: 'KRI' },
  { to: '/reportes',       icon: FileText,    label: 'Reportes' },
  { to: '/notifications',  icon: Bell,        label: 'Notificaciones' },
];

const adminItems = [
  { to: '/admin/users',   icon: Users,         label: 'Usuarios' },
  { to: '/admin/audit',   icon: ClipboardList, label: 'Trazabilidad' },
  { to: '/admin/expert',  icon: Brain,         label: 'Motor Experto' },
];

const bottomItems = [{ to: '/settings', icon: Settings, label: 'Configuración' }];

export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const { user } = useAuthStore();
  const { unreadCount } = useNotificationStore();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'ADMIN';

  const initials = user?.fullName
    ? user.fullName.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()
    : '?';

  return (
    <aside
      className={cn(
        'relative flex h-full flex-col border-r transition-all duration-300',
        'bg-[var(--ds-sidebar-bg)] border-[var(--ds-sidebar-border)]',
        collapsed ? 'w-16' : 'w-[248px]',
      )}
    >
      {/* Header */}
      <div
        className={cn(
          'flex h-[60px] items-center border-b border-[var(--ds-sidebar-border)]',
          collapsed ? 'justify-center px-3' : 'gap-3 px-[18px]',
        )}
      >
        <div
          className="flex size-7 shrink-0 items-center justify-center rounded-[7px] bg-[#1B3A5C] select-none"
          aria-hidden
        >
          <img
            src="/ISOTIPO-DELTA-NEGRO.svg"
            className="size-[18px]"
            style={{ filter: 'brightness(0) invert(1)' }}
            alt=""
          />
        </div>
        {!collapsed && (
          <div className="flex min-w-0 flex-col leading-tight">
            <strong className="text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--ds-fg)] truncate">
              Delta Consult
            </strong>
            <span className="text-[11px] uppercase tracking-[0.02em] text-[var(--ds-fg-subtle)]">
              Sistema Gerencial
            </span>
          </div>
        )}
      </div>

      {/* Nav groups */}
      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2.5 py-3.5">
        <NavGroup label="Principal" collapsed={collapsed}>
          {principalItems.map((item) => (
            <NavItem key={item.to} {...item} collapsed={collapsed} />
          ))}
        </NavGroup>

        <NavGroup label="Auditoría" collapsed={collapsed}>
          {auditItems.map((item) => (
            <NavItem
              key={item.to}
              {...item}
              collapsed={collapsed}
              badge={
                item.to === '/notifications' && unreadCount > 0
                  ? String(unreadCount > 9 ? '9+' : unreadCount)
                  : undefined
              }
            />
          ))}
        </NavGroup>

        {isAdmin && (
          <NavGroup label="Administración" collapsed={collapsed}>
            {adminItems.map((item) => (
              <NavItem key={item.to} {...item} collapsed={collapsed} />
            ))}
          </NavGroup>
        )}

        <div className="mt-auto pt-2">
          {bottomItems.map((item) => (
            <NavItem key={item.to} {...item} collapsed={collapsed} />
          ))}
        </div>
      </nav>

      {/* User chip */}
      <div className="border-t border-[var(--ds-sidebar-border)] p-2.5">
        <button
          onClick={() => navigate('/profile')}
          className={cn(
            'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors',
            'hover:bg-[var(--ds-hover)]',
            collapsed && 'justify-center',
          )}
          aria-label="Mi perfil"
        >
          <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--brand-navy-700,#2a4d73)] to-[var(--brand-navy,#1B3A5C)] text-white text-[11.5px] font-semibold select-none border border-white/[0.08] overflow-hidden">
            {user?.avatarUrl
              ? <img src={resolveAvatarUrl(user.avatarUrl)} alt={initials} className="size-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
              : initials}
          </div>
          {!collapsed && (
            <div className="min-w-0 text-left">
              <div className="truncate text-[12.5px] font-medium text-[var(--ds-fg)] leading-tight">
                {user?.fullName ?? 'Usuario'}
              </div>
              <div className="text-[10.5px] uppercase tracking-[0.02em] text-[var(--ds-fg-subtle)] leading-tight">
                {user?.role ?? ''}
              </div>
            </div>
          )}
        </button>
      </div>

      {/* Collapse toggle */}
      <button
        onClick={onToggle}
        aria-label={collapsed ? 'Expandir sidebar' : 'Colapsar sidebar'}
        className="absolute -right-3 top-[72px] flex size-6 items-center justify-center rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg-elev)] text-[var(--ds-fg-muted)] shadow-sm hover:text-[var(--ds-fg)] z-10"
      >
        {collapsed ? <ChevronRight className="size-3" /> : <ChevronLeft className="size-3" />}
      </button>
    </aside>
  );
}

/* ── NavGroup ─────────────────────────────────────────────────────────── */
function NavGroup({
  label,
  collapsed,
  children,
}: {
  label: string;
  collapsed: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-1">
      {!collapsed && (
        <div className="px-2.5 pb-1.5 pt-3 text-[10.5px] font-medium uppercase tracking-[0.08em] text-[var(--ds-fg-subtle)]">
          {label}
        </div>
      )}
      <div className="flex flex-col gap-0.5">{children}</div>
    </div>
  );
}

/* ── NavItem ──────────────────────────────────────────────────────────── */
interface NavItemProps {
  to: string;
  icon: React.ElementType;
  label: string;
  collapsed: boolean;
  badge?: string;
}

function NavItem({ to, icon: Icon, label, collapsed, badge }: NavItemProps) {
  return (
    <NavLink
      to={to}
      title={collapsed ? label : undefined}
      className={({ isActive }) =>
        cn(
          'nav-active-indicator group relative flex items-center gap-[11px] rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors duration-100',
          isActive
            ? 'bg-[var(--ds-active)] text-[var(--ds-fg)]'
            : 'text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] hover:text-[var(--ds-fg)]',
          !isActive && 'before:!hidden',
          collapsed && 'justify-center px-2',
        )
      }
    >
      <Icon className="size-4 shrink-0 opacity-85" />
      {!collapsed && <span className="min-w-0 truncate">{label}</span>}
      {badge && !collapsed && (
        <span className="ml-auto rounded-full bg-[var(--ds-accent)] px-1.5 py-0.5 text-[10.5px] font-semibold leading-none text-[var(--ds-accent-fg)]">
          {badge}
        </span>
      )}
      {badge && collapsed && (
        <span className="absolute right-0.5 top-0.5 flex size-3.5 items-center justify-center rounded-full bg-[var(--ds-accent)] text-[9px] font-bold text-[var(--ds-accent-fg)]">
          {badge}
        </span>
      )}
    </NavLink>
  );
}
