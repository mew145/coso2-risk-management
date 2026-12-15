// routes

import { ProfileGate } from '@components/auth/ProfileGate';
import { RoleGuard } from '@components/auth/RoleGuard';
import { AppLayout } from '@components/layout/AppLayout';
import { LoadingSpinner } from '@components/shared/LoadingSpinner';
import { fromLocationState, getPostLoginRedirect } from '@lib/redirect';
import { ROUTE_ROLES, type RouteRoleKey } from '@lib/roles';
import { useAuthStore } from '@stores/authStore';
import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';

const LoginPage = lazy(() => import('@pages/auth/LoginPage'));
const ForgotPasswordPage = lazy(() => import('@pages/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('@pages/auth/ResetPasswordPage'));
const AcceptInvitePage = lazy(() => import('@pages/auth/AcceptInvitePage'));
const OAuthCallbackPage = lazy(() => import('@pages/auth/OAuthCallbackPage'));
const VerifyEmailPage = lazy(() => import('@pages/auth/VerifyEmailPage'));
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
const InstanceDeficienciesPage = lazy(
  () => import('@pages/questionnaires/InstanceDeficienciesPage'),
);
const InstanceSamplingPage = lazy(() => import('@pages/questionnaires/InstanceSamplingPage'));
const DeficienciesListPage = lazy(() => import('@pages/cgr/DeficienciesListPage'));
const SamplingListPage = lazy(() => import('@pages/cgr/SamplingListPage'));
const RisksPage = lazy(() => import('@pages/risks/RisksPage'));
const RiskDetailPage = lazy(() => import('@pages/risks/RiskDetailPage'));
const KRIsPage = lazy(() => import('@pages/kri/KRIsPage'));
const KRIDetailPage = lazy(() => import('@pages/kri/KRIDetailPage'));
const ErmPortfolioPage = lazy(() => import('@pages/erm/ErmPortfolioPage'));
const ReportesPage = lazy(() => import('@pages/reports/ReportesPage'));
const ReportBuilderPage = lazy(() => import('@pages/reports/ReportBuilderPage'));
const NotificationsPage = lazy(() => import('@pages/notifications/NotificationsPage'));
const AuditLogPage = lazy(() => import('@pages/admin/AuditLogPage'));
const ExpertConfigPage = lazy(() => import('@pages/admin/ExpertConfigPage'));
const TemplatesAdminPage = lazy(() => import('@pages/admin/TemplatesAdminPage'));
const SettingsPage = lazy(() => import('@pages/settings/SettingsPage'));
const PrivacyPolicy = lazy(() => import('@pages/legal/PrivacyPolicy'));
const TermsOfService = lazy(() => import('@pages/legal/TermsOfService'));

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuthStore();
  const location = useLocation();
  if (isAuthenticated) return <>{children}</>;
  // Deep link: recordar destino para volver tras login (LoginPage lo persiste para OAuth)
  return <Navigate to="/login" replace state={{ from: location }} />;
}

function GuestRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAuthStore();
  const location = useLocation();
  if (isAuthenticated) {
    return <Navigate to={getPostLoginRedirect(fromLocationState(location.state), true)} replace />;
  }
  return <>{children}</>;
}

/** Atajo: envuelve un elemento con RoleGuard según ROUTE_ROLES[key]. */
function guard(key: RouteRoleKey, element: React.ReactNode) {
  return <RoleGuard roles={ROUTE_ROLES[key]}>{element}</RoleGuard>;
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
        <Route
          path="/login"
          element={
            <GuestRoute>
              <LoginPage />
            </GuestRoute>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <GuestRoute>
              <ForgotPasswordPage />
            </GuestRoute>
          }
        />
        <Route
          path="/reset-password"
          element={
            <GuestRoute>
              <ResetPasswordPage />
            </GuestRoute>
          }
        />
        <Route path="/auth/accept-invite" element={<AcceptInvitePage />} />
        <Route path="/auth/oauth/callback" element={<OAuthCallbackPage />} />
        <Route path="/auth/verify-email" element={<VerifyEmailPage />} />

        {/* Páginas legales (públicas) */}
        <Route path="/legal/privacy" element={<PrivacyPolicy />} />
        <Route path="/legal/terms" element={<TermsOfService />} />

        {/* Protected */}
        <Route
          element={
            <ProtectedRoute>
              <ProfileGate>
                <AppLayout />
              </ProfileGate>
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/clients" element={guard('clients', <ClientsPage />)} />
          <Route path="/clients/:id" element={guard('clients', <ClientDetailPage />)} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/projects/:id" element={<ProjectDetailPage />} />
          <Route path="/questionnaires" element={guard('questionnaires', <QuestionnairesPage />)} />
          <Route
            path="/questionnaires/instances"
            element={guard('questionnaires', <InstancesPage />)}
          />
          <Route
            path="/questionnaires/instances/:id"
            element={guard('questionnaires', <InstanceRespondPage />)}
          />
          <Route
            path="/questionnaires/instances/:id/diagnosis"
            element={<InstanceDiagnosisPage />}
          />
          <Route
            path="/questionnaires/instances/:id/deficiencies"
            element={guard('questionnaires', <InstanceDeficienciesPage />)}
          />
          <Route
            path="/questionnaires/instances/:id/sampling"
            element={guard('questionnaires', <InstanceSamplingPage />)}
          />
          <Route
            path="/questionnaires/:formCode"
            element={guard('questionnaires', <QuestionnaireDetailPage />)}
          />
          <Route path="/cgr/deficiencias" element={guard('cgrGlobal', <DeficienciesListPage />)} />
          <Route path="/cgr/muestreos" element={guard('cgrGlobal', <SamplingListPage />)} />
          <Route path="/risks" element={<RisksPage />} />
          <Route path="/risks/:id" element={<RiskDetailPage />} />
          <Route path="/kri" element={<KRIsPage />} />
          <Route path="/kri/:id" element={<KRIDetailPage />} />
          <Route path="/erm" element={<ErmPortfolioPage />} />
          <Route path="/reportes" element={<ReportesPage />} />
          <Route
            path="/reportes/constructor"
            element={guard('reportBuilder', <ReportBuilderPage />)}
          />
          <Route path="/admin/users" element={guard('adminUsers', <UsersPage />)} />
          <Route path="/admin/audit" element={guard('adminAudit', <AuditLogPage />)} />
          <Route path="/admin/expert" element={guard('adminExpert', <ExpertConfigPage />)} />
          <Route
            path="/admin/templates"
            element={guard('adminTemplates', <TemplatesAdminPage />)}
          />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
        </Route>

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </Suspense>
  );
}
