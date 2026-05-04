// routes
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
const ClientsPage = lazy(() => import('@pages/clients/ClientsPage'));
const ClientDetailPage = lazy(() => import('@pages/clients/ClientDetailPage'));
const ProjectsPage = lazy(() => import('@pages/projects/ProjectsPage'));
const ProjectDetailPage = lazy(() => import('@pages/projects/ProjectDetailPage'));
const QuestionnairesPage = lazy(() => import('@pages/questionnaires/QuestionnairesPage'));
const QuestionnaireDetailPage = lazy(() => import('@pages/questionnaires/QuestionnaireDetailPage'));
const InstancesPage = lazy(() => import('@pages/questionnaires/InstancesPage'));
const InstanceRespondPage = lazy(() => import('@pages/questionnaires/InstanceRespondPage'));
const InstanceDiagnosisPage = lazy(() => import('@pages/questionnaires/InstanceDiagnosisPage'));
const RisksPage = lazy(() => import('@pages/risks/RisksPage'));
const RiskDetailPage = lazy(() => import('@pages/risks/RiskDetailPage'));
const KRIsPage = lazy(() => import('@pages/kri/KRIsPage'));
const KRIDetailPage = lazy(() => import('@pages/kri/KRIDetailPage'));
const ReportesPage = lazy(() => import('@pages/reports/ReportesPage'));
const EjecutivoDashboardPage = lazy(() => import('@pages/dashboard/DashboardPage'));
const AuditLogPage = lazy(() => import('@pages/admin/AuditLogPage'));
const ExpertConfigPage = lazy(() => import('@pages/admin/ExpertConfigPage'));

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
          <Route path="/clients" element={<ClientsPage />} />
          <Route path="/clients/:id" element={<ClientDetailPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/projects/:id" element={<ProjectDetailPage />} />
          <Route path="/questionnaires" element={<QuestionnairesPage />} />
          <Route path="/questionnaires/instances" element={<InstancesPage />} />
          <Route path="/questionnaires/instances/:id" element={<InstanceRespondPage />} />
          <Route path="/questionnaires/instances/:id/diagnosis" element={<InstanceDiagnosisPage />} />
          <Route path="/questionnaires/:formCode" element={<QuestionnaireDetailPage />} />
          <Route path="/risks" element={<RisksPage />} />
          <Route path="/risks/:id" element={<RiskDetailPage />} />
          <Route path="/kri" element={<KRIsPage />} />
          <Route path="/kri/:id" element={<KRIDetailPage />} />
          <Route path="/reportes" element={<ReportesPage />} />
          <Route path="/dashboard-ejecutivo" element={<EjecutivoDashboardPage />} />
          <Route path="/admin/users" element={<UsersPage />} />
          <Route path="/admin/audit" element={<AuditLogPage />} />
          <Route path="/admin/expert" element={<ExpertConfigPage />} />
          <Route path="/settings" element={<div>Configuración</div>} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/notifications" element={<div>Notificaciones</div>} />
        </Route>

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </Suspense>
  );
}
