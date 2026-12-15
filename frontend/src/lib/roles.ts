import type { Role } from '../types/index.js';

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrador',
  GERENTE: 'Gerente',
  SUPERVISOR: 'Supervisor',
  AUDITOR: 'Auditor',
  CONSULTOR: 'Consultor',
};

/**
 * Criterio único de elegibilidad por puesto (ProjectsPage, ProjectDetailPage,
 * InstancesPage). Mantener sincronizado en un solo lugar.
 */
export const TEAM_ROLES = {
  manager: ['GERENTE', 'ADMIN'] as Role[],
  supervisor: ['SUPERVISOR'] as Role[],
  auditor: ['AUDITOR'] as Role[],
  /** Auditor asignado a una instancia de cuestionario (no CONSULTOR). */
  instanceAuditor: ['AUDITOR'] as Role[],
};

// ─── RBAC de navegación (espejo de la matriz backend) ───────────────────────
// Fuente de verdad: los `requireRole(...)` del backend. Esto solo oculta/guarda UI;
// el backend sigue siendo quien autoriza.

/** Todos los roles. */
export const ALL_ROLES: Role[] = ['ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'];

/** Personal de auditoría (todo menos CONSULTOR). */
export const STAFF_ROLES: Role[] = ['ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'];

/**
 * Roles permitidos por ruta de UI. CONSULTOR = solo lectura de proyectos asignados
 * (NAG 224 confidencialidad de papeles de trabajo; ISA 230 / ISQM 1).
 */
export const ROUTE_ROLES = {
  dashboard: ALL_ROLES,
  clients: STAFF_ROLES, // /clients (backend: ADMIN/GERENTE/SUPERVISOR/AUDITOR)
  projects: ALL_ROLES, // filtrado por asignación en backend
  questionnaires: STAFF_ROLES, // catálogo + instancias + respuestas (papeles de trabajo)
  diagnosis: ALL_ROLES, // GET /expert/instances/:id/diagnosis
  risks: ALL_ROLES,
  kri: ALL_ROLES,
  erm: ALL_ROLES,
  reports: ALL_ROLES, // CONSULTOR: solo informes CGR desde INFORME_REVISADO
  reportBuilder: STAFF_ROLES, // /report-templates sin CONSULTOR
  cgrGlobal: STAFF_ROLES, // /cgr/deficiencias, /cgr/muestreos
  notifications: ALL_ROLES,
  adminUsers: ['ADMIN'] as Role[], // /users CRUD → ADMIN
  adminTemplates: ['ADMIN', 'GERENTE'] as Role[], // autoría catálogo COSO → ADMIN/GERENTE
  adminAudit: ['ADMIN', 'GERENTE'] as Role[], // /audit → ADMIN/GERENTE
  adminExpert: ['ADMIN'] as Role[], // /expert-admin → ADMIN
} satisfies Record<string, Role[]>;

export type RouteRoleKey = keyof typeof ROUTE_ROLES;

/** true si `role` está en `allowed`. Rol desconocido/null → false. */
export function hasRole(role: Role | string | null | undefined, allowed: readonly Role[]): boolean {
  return !!role && (allowed as readonly string[]).includes(role);
}

/** Atajo: CONSULTOR (solo lectura, sin papeles de trabajo ni dashboards globales). */
export function isConsultor(role: Role | string | null | undefined): boolean {
  return role === 'CONSULTOR';
}
