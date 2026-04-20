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

// ─── Clients ──────────────────────────────────────────────────────────────────

export interface Client {
  id: string;
  businessName: string;
  nit: string;
  address?: string;
  sector?: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClientWithProjects extends Client {
  projects: {
    id: string;
    name: string;
    status: ProjectStatus;
    evaluationPeriodStart: string;
    evaluationPeriodEnd: string;
    createdAt: string;
  }[];
}

// ─── Stats ────────────────────────────────────────────────────────────────────

export interface DashboardStats {
  clientsActive: number;
  usersActive: number;
  projectsTotal: number;
  projectsByStatus: Record<ProjectStatus, number>;
  recentProjects: {
    id: string;
    name: string;
    status: ProjectStatus;
    updatedAt: string;
    client: { id: string; businessName: string };
  }[];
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
  clientId: string;
  name: string;
  evaluationPeriodStart: string;
  evaluationPeriodEnd: string;
  scope?: string;
  status: ProjectStatus;
  managerId: string;
  supervisorId: string;
  createdAt: string;
  updatedAt: string;
  client?: { id: string; businessName: string };
  auditors?: { auditorId: string }[];
}

// ─── KRI ──────────────────────────────────────────────────────────────────────

export type KRIStatus = 'GREEN' | 'YELLOW' | 'RED';
export type KRIFrequency = 'DIARIA' | 'SEMANAL' | 'MENSUAL' | 'TRIMESTRAL' | 'ANUAL';

export interface KRIMeasurement {
  id: string;
  kriId: string;
  value: number;
  status: KRIStatus;
  calculatedAt: string;
}

export interface KRI {
  id: string;
  projectId: string;
  componentId: string;
  name: string;
  description: string | null;
  formula: string;
  unit: string | null;
  frequency: KRIFrequency;
  greenMax: number;
  yellowMax: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
  component?: { id: string; name: string };
  latestMeasurement?: KRIMeasurement | null;
}

export interface KRIDetail extends KRI {
  project: { id: string; name: string };
  component: { id: string; name: string };
  history: KRIMeasurement[];
}

// ─── Risks ────────────────────────────────────────────────────────────────────

export type RiskLevel = 'BAJO' | 'MEDIO' | 'ALTO' | 'CRITICO';
export type RiskStatus = 'ABIERTO' | 'EN_MITIGACION' | 'CERRADO';
export type MitigationStatus = 'PENDIENTE' | 'EN_CURSO' | 'COMPLETADO' | 'VENCIDO';

export interface Risk {
  id: string;
  projectId: string;
  componentId: string;
  description: string;
  probability: number;
  impact: number;
  riskLevel: RiskLevel;
  category: string | null;
  responsibleUserId: string | null;
  status: RiskStatus;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
  component?: { id: string; name: string };
}

export interface MitigationPlan {
  id: string;
  riskId?: string;
  proposedActions: string;
  responsibleUserId: string | null;
  deadline: string | null;
  expectedResidualRisk: string | null;
  followUpStatus: MitigationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface RiskDetail extends Risk {
  project: { id: string; name: string; clientId: string };
  component: { id: string; name: string; orderIndex: number };
  mitigationPlans: MitigationPlan[];
}

export interface RiskMatrixCell {
  probability: number;
  impact: number;
  riskLevel: RiskLevel;
  count: number;
}

export interface RiskMatrix {
  projectId: string;
  projectName: string;
  cells: RiskMatrixCell[];
}

// ─── Questionnaires ───────────────────────────────────────────────────────────

export interface QuestionnaireTemplateSummary {
  id: string;
  formCode: string;
  name: string;
  description: string | null;
  isActive: boolean;
  stats: { components: number; factors: number; questions: number; subQuestions: number };
}

export interface SubQuestionNode { id: string; text: string; orderIndex: number }
export interface MainQuestionNode { id: string; text: string; orderIndex: number; subQuestions: SubQuestionNode[] }
export interface FactorNode {
  id: string; name: string; code: string | null; optimalScore: number; orderIndex: number;
  children: FactorNode[]; questions: MainQuestionNode[];
}
export interface ComponentNode { id: string; name: string; orderIndex: number; factors: FactorNode[] }
export interface QuestionnaireTemplateDetail extends QuestionnaireTemplateSummary { components: ComponentNode[] }

export type ApprovalStatus = 'EN_PROGRESO' | 'PENDIENTE_REVISION' | 'OBSERVADO' | 'PENDIENTE_APROBACION' | 'APROBADO';
export type DesignAnswer = 'SI' | 'NO' | 'NA';
export interface QuestionResponseData {
  id: string;
  designAnswer: DesignAnswer | null;
  complianceScore: number | null;
  workPaperRef: string | null;
  doneBy: string | null;
  subChecks: Record<string, boolean>;
}
export interface InstanceMainQuestion extends MainQuestionNode { response: QuestionResponseData | null }
export interface InstanceFactor {
  id: string; name: string; code: string | null; optimalScore: number; orderIndex: number;
  children: InstanceFactor[]; questions: InstanceMainQuestion[];
}
export interface InstanceComponent { id: string; name: string; orderIndex: number; factors: InstanceFactor[] }
export interface QuestionnaireInstanceSummary {
  id: string; projectId: string; templateId: string; auditorId: string; status: ApprovalStatus;
  createdAt: string; updatedAt: string;
  template: { formCode: string; name: string };
  project: { id: string; name: string; client: { businessName: string } | null } | null;
  progress: { answered: number; total: number };
}
export interface QuestionnaireInstanceDetail extends QuestionnaireInstanceSummary {
  components: InstanceComponent[];
}

export type Linguistic = 'Deficiente' | 'Aceptable' | 'Satisfactorio';
export interface FactorResult {
  factorId: string; name: string; code: string | null;
  parentId: string | null; componentId: string; isLeaf: boolean;
  score: number | null;
  memberships: { Deficiente: number; Aceptable: number; Satisfactorio: number };
  linguistic: Linguistic;
}
export interface ComponentResult {
  componentId: string; name: string;
  score: number | null; crispFuzzy: number;
  memberships: { Deficiente: number; Aceptable: number; Satisfactorio: number };
  linguistic: Linguistic;
  rulesFired: number;
}
export interface ExpertDiagnosis {
  id: string; instanceId: string;
  factorResults: FactorResult[];
  componentResults: ComponentResult[];
  overallAssessment: string;
  recommendations: string[];
  createdAt: string;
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
