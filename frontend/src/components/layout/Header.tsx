import { useTheme } from '@hooks/useTheme';
import { cn, resolveAvatarUrl } from '@lib/utils';
import { useAuthStore } from '@stores/authStore';
import { useNotificationStore } from '@stores/notificationStore';
import { Bell, ChevronRight, LogOut, Moon, Sun } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';

/* Map route paths to breadcrumb labels in Spanish */
const ROUTE_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  clients: 'Empresas',
  projects: 'Proyectos',
  questionnaires: 'Cuestionarios',
  instances: 'Instancias',
  risks: 'Riesgos',
  kri: 'KRI',
  reportes: 'Reportes',
  notifications: 'Notificaciones',
  admin: 'Admin',
  users: 'Usuarios',
  audit: 'Trazabilidad',
  expert: 'Motor Experto',
  profile: 'Mi Perfil',
  settings: 'Configuración',
  diagnosis: 'Diagnóstico',
};

function useBreadcrumbs() {
  const { pathname } = useLocation();
  const segments = pathname.split('/').filter(Boolean);
  return segments.map((seg, i) => ({
    label: ROUTE_LABELS[seg] ?? seg,
    last: i === segments.length - 1,
  }));
}

export function Header() {
  const { user, logout } = useAuthStore();
  const { unreadCount } = useNotificationStore();
  const navigate = useNavigate();
  const { isDark, toggle } = useTheme();
  const crumbs = useBreadcrumbs();

  const initials = user?.fullName
    ? user.fullName
        .split(' ')
        .slice(0, 2)
        .map((w) => w[0])
        .join('')
        .toUpperCase()
    : '?';

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <header
      className="sticky top-0 z-10 flex h-[60px] items-center gap-4 px-6"
      style={{
        background: 'var(--ds-header-bg)',
        borderBottom: '1px solid var(--ds-border)',
        backdropFilter: 'saturate(1.4) blur(12px)',
        WebkitBackdropFilter: 'saturate(1.4) blur(12px)',
      }}
    >
      {/* Breadcrumbs */}
      <nav className="flex items-center gap-2 text-[13px] text-[var(--ds-fg-muted)] min-w-0">
        {crumbs.map((crumb, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: El índice es la identidad posicional del elemento (celda/posición fija)
          <span key={i} className="flex items-center gap-2">
            {i > 0 && <ChevronRight className="size-3 text-[var(--ds-fg-subtle)] shrink-0" />}
            <span
              className={cn(
                'truncate',
                crumb.last ? 'font-medium text-[var(--ds-fg)]' : 'text-[var(--ds-fg-muted)]',
              )}
            >
              {crumb.label}
            </span>
          </span>
        ))}
      </nav>

      <div className="ml-auto flex items-center gap-1">
        {/* Theme toggle */}
        <IconBtn onClick={toggle} aria-label="Cambiar tema">
          {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </IconBtn>

        {/* Notifications */}
        <IconBtn
          onClick={() => navigate('/notifications')}
          aria-label={`Notificaciones${unreadCount > 0 ? ` (${unreadCount} sin leer)` : ''}`}
          className="relative"
        >
          <Bell className="size-4" />
          {unreadCount > 0 && (
            <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-[var(--ds-accent)]" />
          )}
        </IconBtn>

        {/* Divider */}
        <div className="mx-1 h-5 w-px bg-[var(--ds-border)]" aria-hidden />

        {/* Avatar / profile */}
        <button
          type="button"
          onClick={() => navigate('/profile')}
          aria-label="Mi perfil"
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#2a4d73] to-[#1B3A5C] text-white text-[11px] font-semibold border border-white/10 hover:opacity-90 transition-opacity overflow-hidden"
        >
          {user?.avatarUrl ? (
            <img
              src={resolveAvatarUrl(user.avatarUrl)}
              alt={initials}
              className="size-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          ) : (
            initials
          )}
        </button>

        {/* Logout */}
        <IconBtn onClick={handleLogout} aria-label="Cerrar sesión">
          <LogOut className="size-4" />
        </IconBtn>
      </div>
    </header>
  );
}

function IconBtn({ children, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={cn(
        'flex size-8 items-center justify-center rounded-lg text-[var(--ds-fg-muted)]',
        'hover:bg-[var(--ds-hover)] hover:text-[var(--ds-fg)] transition-colors duration-100',
        className,
      )}
    >
      {children}
    </button>
  );
}
