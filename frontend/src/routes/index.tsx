import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from '@components/layout/AppLayout';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { useAuthStore } from '@stores/authStore';

const LoginPage = lazy(() => import('@pages/auth/LoginPage'));
const ForgotPasswordPage = lazy(() => import('@pages/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('@pages/auth/ResetPasswordPage'));
const OAuthCallbackPage = lazy(() => import('@pages/auth/OAuthCallbackPage'));
const DashboardPage = lazy(() => import('@pages/DashboardPage'));
const ProfilePage = lazy(() => import('@pages/profile/ProfilePage'));
const UsersPage = lazy(() => import('@pages/admin/UsersPage'));

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuthStore();
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />;
}

function GuestRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuthStore();
  return isAuthenticated ? <Navigate to="/dashboard" replace /> : <>{children}</>;
}

function Fallback() {
  return (
    <div className="flex h-screen items-center justify-center">
      <LoadingSpinner size="lg" />
    </div>
  );
}

export function AppRoutes() {
  return (
    <Suspense fallback={<Fallback />}>
      <Routes>
        {/* Public auth routes */}
        <Route path="/login" element={<GuestRoute><LoginPage /></GuestRoute>} />
        <Route path="/forgot-password" element={<GuestRoute><ForgotPasswordPage /></GuestRoute>} />
        <Route path="/reset-password" element={<GuestRoute><ResetPasswordPage /></GuestRoute>} />
        <Route path="/auth/oauth/callback" element={<OAuthCallbackPage />} />

        {/* Protected */}
        <Route
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/projects" element={<div>Proyectos</div>} />
          <Route path="/questionnaires" element={<div>Cuestionarios</div>} />
          <Route path="/risks" element={<div>Riesgos</div>} />
          <Route path="/kri" element={<div>KRI</div>} />
          <Route path="/reports" element={<div>Reportes</div>} />
          <Route path="/admin/users" element={<UsersPage />} />
          <Route path="/settings" element={<div>Configuración</div>} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/notifications" element={<div>Notificaciones</div>} />
        </Route>

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </Suspense>
  );
}
