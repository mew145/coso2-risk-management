// ─── API ──────────────────────────────────────────────────────────────────────

export interface ApiError {
  field?: string;
  code: string;
  message: string;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  message: string;
  errors: ApiError[];
}

export interface PaginatedResult<T> {
  items: T[];
  nextCursor: string | null;
  totalCount: number;
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

export type Role = 'ADMIN' | 'GERENTE' | 'SUPERVISOR' | 'AUDITOR' | 'CONSULTOR';

export interface User {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

// ─── Projects ─────────────────────────────────────────────────────────────────

export type ProjectStatus =
  | 'PLANIFICACION'
  | 'EN_PROGRESO'
  | 'EN_REVISION'
  | 'APROBADO'
  | 'CERRADO';

export interface AuditProject {
  id: string;
  name: string;
  clientId: string;
  status: ProjectStatus;
  evaluationPeriodStart: string;
  evaluationPeriodEnd: string;
  createdAt: string;
}

// ─── KRI ──────────────────────────────────────────────────────────────────────

export type KRIStatus = 'GREEN' | 'YELLOW' | 'RED';

export interface KRI {
  id: string;
  name: string;
  value: number;
  unit?: string;
  status: KRIStatus;
  greenMax: number;
  yellowMax: number;
}

// ─── Risks ────────────────────────────────────────────────────────────────────

export type RiskLevel = 'BAJO' | 'MEDIO' | 'ALTO' | 'CRITICO';

export interface Risk {
  id: string;
  description: string;
  probability: number;
  impact: number;
  riskLevel: RiskLevel;
  status: string;
}

// ─── Notifications ────────────────────────────────────────────────────────────

export interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

// ─── Sessions ─────────────────────────────────────────────────────────────────

export interface Session {
  id: string;
  device: string;
  browser: string;
  ipAddress: string;
  lastActivity: string;
  isCurrent: boolean;
}
