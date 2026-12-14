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
  emailVerified?: string | null;
  totpEnabled?: boolean;
  hasPassword?: boolean;
  oauthProviders?: string[];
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

export type ReportStage =
  | 'PENDIENTE'
  | 'EVALUACION_COMPLETA'
  | 'INFORME_BORRADOR'
  | 'INFORME_REVISADO'
  | 'INFORME_FINAL'
  | 'ENTREGADO';

export type CategoriaObjetivo = 'OPERACIONES' | 'INFORMACION' | 'CUMPLIMIENTO';

export interface EntityProfile {
  naturaleza_juridica?: string;
  sector_economico?: string;
  tamano_operacional?: { empleados?: number; presupuesto?: number };
  cambios_recientes?: string[];
  evaluaciones_previas?: Array<{ fecha: string; resultado: string; fuente: string }>;
}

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
  strengths?: string[];
  paragraphEmphasis?: string | null;
  entityProfile?: EntityProfile | null;
  reportStage?: ReportStage;
  /** §7.2.1 — fecha de corte, origen de la orden, categorías de objetivos e informes de responsabilidad */
  fechaCorte?: string | null;
  origenOrden?: string | null;
  categoriasObjetivos?: CategoriaObjetivo[];
  informesResponsabilidad?: string[];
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
  riskId?: string | null;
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
export type RiskNature = 'INHERENTE' | 'FRAUDE' | 'CONTROL';
export type MitigationStatus = 'PENDIENTE' | 'EN_CURSO' | 'COMPLETADO' | 'VENCIDO';
// COSO ERM comp 5 · Respuesta al riesgo
export type RiskResponseStrategy = 'EVITAR' | 'ACEPTAR' | 'REDUCIR' | 'COMPARTIR';

export interface Risk {
  id: string;
  projectId: string;
  componentId: string;
  description: string;
  probability: number;
  impact: number;
  riskLevel: RiskLevel;
  nature?: RiskNature;
  origin?: 'MANUAL' | 'DERIVADO_DEFICIENCIA';
  sourceDeficiencyId?: string | null;
  category: string | null;
  responsibleUserId: string | null;
  status: RiskStatus;
  // COSO ERM comp 4/5 (aditivo, nullable)
  inherentProbability?: number | null;
  inherentImpact?: number | null;
  residualProbability?: number | null;
  residualImpact?: number | null;
  residualLevel?: RiskLevel | null;
  responseStrategy?: RiskResponseStrategy | null;
  objectiveId?: string | null;
  riskEventId?: string | null;
  version?: number;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string };
  component?: { id: string; name: string };
}

export interface RiskExposure {
  riskId: string;
  inherentScore: number;
  residualScore: number;
  toleranceThreshold: number | null;
  withinTolerance: boolean | null;
  // COSO ERM comp 8 — apetito (Sprint 4)
  categoryMaxResidualScore: number | null;
  appetiteMaxExposureScore: number | null;
  withinAppetite: boolean | null;
}

export interface ErmCategoryComparison {
  category: ObjectiveCategory;
  maxResidualScore: number;
  appetiteMaxExposureScore: number | null;
  withinAppetite: boolean | null;
  countOverTolerance: number;
  pctOverTolerance: number;
  totalRisks: number;
}

export interface ErmPortfolio {
  projectId: string;
  byCategory: ErmCategoryComparison[];
}

// Resumen ERM de portafolio (todos los proyectos activos) — dashboard ejecutivo
export interface ErmOverviewCategory {
  category: ObjectiveCategory;
  maxResidualScore: number;
  projectsOverAppetite: number;
  projectsWithAppetite: number;
  totalProjects: number;
  totalRisks: number;
  countOverTolerance: number;
}

export interface ErmOverview {
  scope: string;
  projectsActive: number;
  byCategory: ErmOverviewCategory[];
  totals: { categoriesOverAppetite: number; cellsOverAppetite: number };
}

// Tendencia de madurez de control (CPO) del portafolio, gestión a gestión
export interface MaturityTrendPoint {
  period: string;
  cpo: number;
  nivel: string;
  projectsEvaluated: number;
}

export interface MaturityTrend {
  points: MaturityTrendPoint[];
  delta: number | null;
  latestCpo: number | null;
  latestPeriod: string | null;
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

// ─── COSO ERM — Objetivos (comp 2) y Apetito (comp 1) ─────────────────────────

export type ObjectiveCategory = 'ESTRATEGICO' | 'OPERATIVO' | 'REPORTE' | 'CUMPLIMIENTO';
export type AppetiteLevel = 'BAJO' | 'MODERADO' | 'ALTO';

export interface Objective {
  id: string;
  projectId: string;
  code: string | null;
  title: string;
  description: string | null;
  category: ObjectiveCategory;
  toleranceThreshold: number | null;
  ownerUserId: string | null;
  status: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface RiskAppetite {
  id: string;
  clientId: string;
  category: ObjectiveCategory;
  level: AppetiteLevel;
  maxExposureScore: number;
  statement: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export type EventType = 'AMENAZA' | 'OPORTUNIDAD';

export interface RiskEvent {
  id: string;
  projectId: string;
  objectiveId: string | null;
  componentId: string | null;
  title: string;
  description: string | null;
  type: EventType;
  source: string | null;
  status: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

// ─── Dashboard Ejecutivo ──────────────────────────────────────────────────────

export interface DashboardSummary {
  project: {
    id: string;
    name: string;
    status: ProjectStatus;
    evaluationPeriodStart: string;
    evaluationPeriodEnd: string;
    client: { id: string; businessName: string };
  };
  instances: {
    total: number;
    byStatus: Record<string, number>;
    progressPct: number;
  };
  risks: {
    total: number;
    byLevel: Record<string, number>;
  };
  kris: {
    total: number;
    byStatus: Record<string, number>;
  };
}

export interface DashboardRadarItem {
  componentId: string;
  componentName: string;
  score: number | null;
}

export interface DashboardHeatmapRisk {
  id: string;
  description: string;
  probability: number;
  impact: number;
  riskLevel: RiskLevel;
  componentName: string;
}

export interface DashboardHeatmap {
  grid: Array<Array<{ count: number; riskIds: string[] }>>;
  risks: DashboardHeatmapRisk[];
}

export interface DashboardActivityItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  createdAt: string;
  user: { fullName: string };
}

export interface DashboardTransitionItem {
  id: string;
  fromStatus: string;
  toStatus: string;
  comment: string | null;
  createdAt: string;
  user: { fullName: string };
}

export interface DashboardActivity {
  auditLogs: DashboardActivityItem[];
  transitions: DashboardTransitionItem[];
}

export interface DashboardAlert {
  type: string;
  severity: 'critical' | 'warning';
  message: string;
  entityId: string;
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

export interface SubQuestionNode {
  id: string;
  text: string;
  orderIndex: number;
}
export interface MainQuestionNode {
  id: string;
  text: string;
  orderIndex: number;
  subQuestions: SubQuestionNode[];
}
export interface FactorNode {
  id: string;
  name: string;
  code: string | null;
  optimalScore: number;
  influence: number;
  orderIndex: number;
  children: FactorNode[];
  questions: MainQuestionNode[];
}
export interface ComponentNode {
  id: string;
  name: string;
  orderIndex: number;
  factors: FactorNode[];
}
export interface QuestionnaireTemplateDetail extends QuestionnaireTemplateSummary {
  components: ComponentNode[];
}

// ─── Reportes personalizados (constructor) ──────────────────────────────────
export type WidgetType = 'kpi' | 'bar' | 'line' | 'pie' | 'donut' | 'radar' | 'heatmap' | 'table';
export type ReportScope = 'PROJECT' | 'PORTFOLIO';

export interface MetricCatalogItem {
  key: string;
  label: string;
  group: string;
  scope: 'PROJECT' | 'PORTFOLIO' | 'CLIENT';
  defaultKind: string;
  allowedKinds: string[];
}
export interface MetricSeries {
  name: string;
  data: number[] | Array<{ name: string; value: number }>;
  color?: string;
  itemColors?: string[];
}
export interface MetricData {
  key: string;
  kind: string;
  categories?: string[];
  series: MetricSeries[];
  heatmap?: {
    xLabels: string[];
    yLabels: string[];
    data: Array<[number, number, number]>;
    max?: number;
  };
  gaugeValue?: number;
  max?: number;
  valueFmt?: 'pct' | 'int' | 'float';
  kpi?: { value: string; sublabel?: string };
  empty?: boolean;
}
export interface ReportWidget {
  id: string;
  type: WidgetType;
  metricKey: string;
  title?: string;
  grid: { x: number; y: number; w: number; h: number };
  options?: Record<string, unknown>;
}
export interface ReportTemplate {
  id: string;
  name: string;
  description: string | null;
  scope: ReportScope;
  layout: ReportWidget[];
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export type ApprovalStatus =
  | 'EN_PROGRESO'
  | 'PENDIENTE_REVISION'
  | 'OBSERVADO'
  | 'PENDIENTE_APROBACION'
  | 'APROBADO';
export type DesignAnswer = 'SI' | 'NO' | 'NA';
export interface ComplianceTests {
  aplicaron?: string;
  comoSeLlevaron?: string;
  quienRealizo?: string;
}
export interface QuestionResponseData {
  id: string;
  designAnswer: DesignAnswer | null;
  complianceScore: number | null;
  /** Ref. PT de eficacia (Tabla Nº 3) */
  workPaperRef: string | null;
  /** Ref. PT de diseño (Tabla Nº 3) */
  workPaperRefDesign?: string | null;
  /** Justificación obligatoria cuando designAnswer = NA */
  naJustification?: string | null;
  doneBy: string | null;
  complianceTests?: ComplianceTests | null;
  subChecks: Record<string, boolean>;
}
export interface InstanceMainQuestion extends MainQuestionNode {
  response: QuestionResponseData | null;
  /** G/CE-018 v2: número del control (ej. "1.1") y título que lo agrupa */
  numero?: string | null;
  seccion?: string | null;
}
export interface InstanceFactor {
  id: string;
  name: string;
  code: string | null;
  optimalScore: number;
  orderIndex: number;
  children: InstanceFactor[];
  questions: InstanceMainQuestion[];
}
export interface InstanceComponent {
  id: string;
  name: string;
  orderIndex: number;
  factors: InstanceFactor[];
}
export interface QuestionnaireInstanceSummary {
  id: string;
  projectId: string;
  templateId: string;
  auditorId: string;
  status: ApprovalStatus;
  dueDate?: string | null;
  createdAt: string;
  updatedAt: string;
  /** escala: BINARIA = G/CE-018 v2 (eficacia 0/1); ESCALA_0_5 = cuestionarios CE/18 anteriores */
  template: {
    formCode: string;
    name: string;
    escala?: 'BINARIA' | 'ESCALA_0_5';
    version?: string | null;
  };
  project: {
    id: string;
    name: string;
    client: { businessName: string } | null;
    status?: ProjectStatus;
    reportStage?: ReportStage;
  } | null;
  progress: { answered: number; total: number };
  /** "Supervisado por" (Tabla Nº 3) */
  supervisorId?: string | null;
  supervisor?: InstanceUserRef | null;
  auditor?: InstanceUserRef | null;
  reopenedAt?: string | null;
}
export interface InstanceUserRef {
  id: string;
  fullName: string;
  email: string;
}
export interface QuestionnaireInstanceDetail extends QuestionnaireInstanceSummary {
  components: InstanceComponent[];
  reopenReason?: string | null;
  reopenedBy?: InstanceUserRef | null;
}

export type Linguistic = 'Deficiente' | 'Aceptable' | 'Satisfactorio';
export interface FactorResult {
  factorId: string;
  name: string;
  code: string | null;
  parentId: string | null;
  componentId: string;
  isLeaf: boolean;
  score: number | null;
  memberships: { Deficiente: number; Aceptable: number; Satisfactorio: number };
  /** null = sin datos (VO = 0) */
  linguistic: Linguistic | null;
  // v3 (G/CE-018)
  vr?: number;
  vo?: number;
  nivelCGR?: string;
}
export interface ComponentResult {
  componentId: string;
  name: string;
  score: number | null;
  crispFuzzy: number;
  memberships: { Deficiente: number; Aceptable: number; Satisfactorio: number };
  /** null = sin datos (VO = 0) */
  linguistic: Linguistic | null;
  rulesFired: number;
  // v3 (G/CE-018)
  vr?: number;
  vo?: number;
  cpo?: number | null;
  nivelTabla4?: 'EFICAZ' | 'EFICAZ_CON_SALVEDADES' | 'INEFICAZ' | null;
  nivelCGR?: string;
  /** KB-6: reglas de producción por control (Tablas Nº 5-6, p. 79). Ausente en diagnósticos anteriores. */
  deficiencias?: {
    controlesEvaluados: number;
    porTipo: Record<string, number>;
    porSignificatividad: Record<string, number>;
    reglasDisparadas: Record<string, number>;
  };
}
// ─── Expert Engine v2 types ───────────────────────────────────────────────────

export type HedgeType = 'very' | 'somewhat' | 'extremely' | 'more_or_less' | 'not';

export interface AntecedentBreakdown {
  factorId: string;
  linguisticValue: Linguistic;
  hedge?: HedgeType;
  mu: number;
}

export interface RuleFiringTrace {
  ruleId: string;
  code?: string | null;
  source?: string | null;
  antecedentMu: number;
  antecedentBreakdown: AntecedentBreakdown[];
  consequent: Linguistic;
  contribution: number;
}

export interface ComponentFiringTrace {
  componentId: string;
  rules: RuleFiringTrace[];
  defuzzedOutput: number;
  outputMemberships: { Deficiente: number; Aceptable: number; Satisfactorio: number };
  warning?: string;
}

export interface ComponentUncertainty {
  entropy: number;
  ambiguity: number;
  confidence: number;
}

export interface ExpertDiagnosis {
  id: string;
  instanceId: string;
  factorResults: FactorResult[];
  componentResults: ComponentResult[];
  overallAssessment: string;
  recommendations: string[];
  firingTrace?: ComponentFiringTrace[] | null;
  uncertainty?: Record<string, ComponentUncertainty> | null;
  warnings?: string[] | null;
  engineVersion?: string;
  pciResult?: PciResult | null;
  workingMemory?: WorkingMemorySnapshot | null;
  createdAt: string;
}

// ─── Motor v3: base de conocimiento G/CE-018 + memoria de trabajo ────────────
export interface RecomendacionKB {
  code: string;
  severity: 'critical' | 'warning' | 'info' | string;
  texto: string;
  mu: number;
  sujeto: string;
  fuente: string | null;
}

export interface PciResult {
  ambito: string;
  ambienteControl: {
    origen: 'INSTANCIA' | 'PROYECTO' | 'NO_DISPONIBLE';
    cpo: number | null;
    instanceId?: string;
  };
  cpo: number | null;
  nivelTabla4: 'EFICAZ' | 'EFICAZ_CON_SALVEDADES' | 'INEFICAZ' | null;
  inputMemberships: { Deficiente: number; Aceptable: number; Satisfactorio: number };
  algunComponenteIneficaz: number;
  trace: ComponentFiringTrace;
  memberships: { Deficiente: number; Aceptable: number; Satisfactorio: number };
  linguistic: Linguistic;
  nivelCGR: string;
  crispFuzzy: number;
  uncertainty: ComponentUncertainty;
  recomendaciones: RecomendacionKB[];
  kbVersion: string;
  /** Huella sha256 corta de las reglas/MFs activas al diagnosticar */
  kbHash?: string;
  /** Hay controles sin calificar: diagnóstico preliminar (G/CE-018 p. 49) */
  preliminar?: boolean;
  controlesSinCalificar?: number;
  naSinJustificar?: number;
  kbFuente: string;
  supuestosDeDiseno: Record<string, { valor: number | string; justificacion: string }>;
}

export interface HechoMemoria {
  clave: string;
  tipo: string;
  valor: unknown;
  derivadoPor: string;
  fuente?: string;
  dependeDe?: string[];
  orden: number;
}

export interface WorkingMemorySnapshot {
  totalHechos: number;
  porTipo: Record<string, number>;
  hechos: HechoMemoria[];
}

export interface SensitivityResult {
  factorId: string;
  delta: number;
  baseScore: number;
  hypotheticalScore: number;
  componentId: string;
  baseDefuzzed: number;
  hypotheticalDefuzzed: number;
  deltaDefuzzed: number;
  baseNivel?: string;
  hypotheticalNivel?: string;
  /** Efecto sobre el agregado (formulario / PCI) */
  pci?: {
    baseNivel: string;
    hypotheticalNivel: string;
    baseDefuzzed: number;
    hypotheticalDefuzzed: number;
  };
}

// ─── Audit Log ────────────────────────────────────────────────────────────────

export type AuditAction =
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'LOGIN'
  | 'LOGOUT'
  | 'LOGIN_FAILED'
  | 'ACCOUNT_LOCKED'
  | 'EXPORT'
  | 'APPROVE'
  | 'REJECT'
  | 'RESTORE'
  | 'VERIFY';

export interface AuditLog {
  id: string;
  action: AuditAction;
  entityType: string;
  entityId: string;
  previousValues: unknown;
  newValues: unknown;
  ipAddress: string | null;
  metadata: unknown;
  createdAt: string;
  // Cadena de hashes + contexto enriquecido
  seq: string | null;
  prevHash: string | null;
  hash: string | null;
  chainVersion: number;
  actorName: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  userAgent: string | null;
  sessionId: string | null;
  requestId: string | null;
  reason: string | null;
  user: { id: string; email: string; fullName: string };
}

export interface AuditVerifyResult {
  status: 'INTACT' | 'BROKEN' | 'EMPTY';
  totalChained: number;
  verifiedUpTo: string | null;
  firstBrokenSeq: string | null;
}

export interface AuditStats {
  total: number;
  byAction: Array<{ action: AuditAction; count: number }>;
  byEntity: Array<{ entityType: string; count: number }>;
  topActors: Array<{ actorEmail: string | null; actorName: string | null; count: number }>;
  byDay: Array<{ day: string; count: number }>;
  integrity: AuditVerifyResult;
}

// ─── Files ────────────────────────────────────────────────────────────────────

export interface FileRecord {
  id: string;
  entityType: string;
  entityId: string;
  originalName: string;
  storedName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  uploadedBy: { id: string; fullName: string };
}

// ─── Workflow ─────────────────────────────────────────────────────────────────

export interface WorkflowTransitionItem {
  id: string;
  fromStatus: ApprovalStatus;
  toStatus: ApprovalStatus;
  comment: string | null;
  createdAt: string;
  user: { id: string; fullName: string; email: string };
}

// ─── Notifications ────────────────────────────────────────────────────────────

export interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  metadata: Record<string, string> | null;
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

// ─── Usuarios asignables (GET /users/assignable) ─────────────────────────────
/** Proyección mínima de usuario para selectores de equipo/auditor. */
export interface AssignableUser {
  id: string;
  fullName: string;
  email: string;
  role: Role;
}
