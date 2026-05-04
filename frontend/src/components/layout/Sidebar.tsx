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
  TrendingUp,
  Users,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { cn } from '@lib/utils';
import { useAuthStore } from '@stores/authStore';

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

const navItems = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/clients', icon: Building2, label: 'Empresas' },
  { to: '/projects', icon: FolderOpen, label: 'Proyectos' },
  { to: '/questionnaires', icon: BookOpen, label: 'Cuestionarios' },
  { to: '/risks', icon: ShieldAlert, label: 'Riesgos' },
  { to: '/kri', icon: BarChart3, label: 'KRI' },
  { to: '/dashboard-ejecutivo', icon: TrendingUp, label: 'Dashboard Ejec.' },
  { to: '/reportes', icon: FileText, label: 'Reportes' },
];

const adminItems = [
  { to: '/admin/users', icon: Users, label: 'Usuarios' },
  { to: '/admin/audit', icon: ClipboardList, label: 'Trazabilidad' },
  { to: '/admin/expert', icon: Brain, label: 'Motor Experto' },
];

const bottomItems = [{ to: '/settings', icon: Settings, label: 'Configuración' }];

export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const { user } = useAuthStore();
  const isAdmin = user?.role === 'ADMIN';

  return (
    <aside
      className={cn(
        'relative flex h-full flex-col border-r border-border bg-card transition-all duration-300',
        collapsed ? 'w-16' : 'w-64',
      )}
    >
      {/* Logo */}
      <div className="flex h-16 items-center justify-center border-b border-border px-4">
        <img
          src="/ISOTIPO-DELTA-NEGRO.svg"
          alt="Delta Consult"
          className={cn('dark:invert', collapsed ? 'size-8' : 'h-8 w-auto')}
        />
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-4">
        <ul className="space-y-1 px-2">
          {navItems.map((item) => (
            <NavItem key={item.to} {...item} collapsed={collapsed} />
          ))}
          {isAdmin && adminItems.map((item) => (
            <NavItem key={item.to} {...item} collapsed={collapsed} />
          ))}
        </ul>
      </nav>

      {/* Bottom */}
      <div className="border-t border-border py-4">
        <ul className="space-y-1 px-2">
          {bottomItems.map((item) => (
            <NavItem key={item.to} {...item} collapsed={collapsed} />
          ))}
        </ul>
      </div>

      {/* Collapse toggle */}
      <button
        onClick={onToggle}
        aria-label={collapsed ? 'Expandir sidebar' : 'Colapsar sidebar'}
        className="absolute -right-3 top-20 flex size-6 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-sm hover:text-foreground"
      >
        {collapsed ? <ChevronRight className="size-3" /> : <ChevronLeft className="size-3" />}
      </button>
    </aside>
  );
}

interface NavItemProps {
  to: string;
  icon: React.ElementType;
  label: string;
  collapsed: boolean;
}

function NavItem({ to, icon: Icon, label, collapsed }: NavItemProps) {
  return (
    <li>
      <NavLink
        to={to}
        title={collapsed ? label : undefined}
        className={({ isActive }) =>
          cn(
            'flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
            isActive
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            collapsed && 'justify-center px-2',
          )
        }
      >
        <Icon className="size-4 shrink-0" />
        {!collapsed && <span>{label}</span>}
      </NavLink>
    </li>
  );
}
