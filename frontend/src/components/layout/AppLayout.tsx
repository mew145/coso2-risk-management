import { Component, useState } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { Outlet } from 'react-router-dom';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { useNotifications } from '@hooks/useNotifications';

function NotificationsInit() {
  useNotifications();
  return null;
}

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
          <p className="text-lg font-semibold text-[var(--ds-primary)]">
            Ocurrió un error inesperado
          </p>
          <p className="text-sm text-[var(--ds-fg-muted)]">{this.state.error.message}</p>
          <button
            onClick={() => this.setState({ error: null })}
            className="rounded-lg bg-[var(--ds-accent)] px-4 py-2 text-sm font-medium text-[var(--ds-accent-fg)] hover:opacity-90 transition-opacity"
          >
            Reintentar
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div
      className="flex h-screen overflow-hidden"
      style={{ background: 'var(--ds-bg)', color: 'var(--ds-fg)' }}
    >
      <ErrorBoundary>
        <NotificationsInit />
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
        <div className="flex flex-1 flex-col overflow-hidden min-w-0">
          <Header />
          <main
            className="flex-1 overflow-y-auto"
            style={{ padding: '24px 32px 48px' }}
          >
            <ErrorBoundary>
              <Outlet />
            </ErrorBoundary>
          </main>
        </div>
      </ErrorBoundary>
    </div>
  );
}
