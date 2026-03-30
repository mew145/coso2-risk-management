# Documento de Diseño Técnico — Sistema Experto de Auditoría COSO II con KRI

## Visión General

El Sistema Experto de Auditoría COSO II con KRI es una aplicación web monolítica de single-tenant diseñada para Delta Consult Ltda. (La Paz, Bolivia). Centraliza la evaluación de control interno bajo el marco COSO II, integrando cuestionarios dinámicos basados en los formularios del Manual de Control Gubernamental boliviano (F-6209, F-6210, F-6211), un motor experto con lógica difusa para diagnósticos automáticos, indicadores clave de riesgo (KRI) con alertas en tiempo real, y un flujo de aprobación de tres niveles (Auditor → Supervisor → Gerente).

El sistema está orientado a ~65 usuarios internos con 5 roles diferenciados (Admin, Gerente, Supervisor, Auditor, Consultor) y cumple con la normativa boliviana (Ley 1178 SAFCO, Normas de Auditoría Gubernamental).

### Decisiones de Diseño Clave

- **Monolito modular**: Dado el tamaño del equipo y la cantidad de usuarios (~65), se opta por un monolito bien estructurado en lugar de microservicios. Los módulos (Motor de Cuestionarios, Motor Experto, KRI, Riesgos, etc.) se implementan como módulos internos con interfaces claras.
- **Motor Experto con Lógica Difusa**: Contribución de ingeniería (tesis universitaria). Se implementa como un módulo independiente con funciones de membresía configurables y reglas de inferencia almacenadas en base de datos.
- **WebSocket para tiempo real**: Socket.IO para alertas de KRI, notificaciones y actualizaciones del Dashboard sin polling.
- **Pista de Auditoría inmutable**: Tabla append-only sin operaciones UPDATE/DELETE para cumplir con normativa gubernamental.
- **Soft delete universal**: Todas las entidades principales usan borrado lógico para preservar trazabilidad.

## Arquitectura

### Diagrama de Arquitectura de Alto Nivel

```mermaid
graph TB
    subgraph Cliente["Frontend - React 19 + Vite 6"]
        UI[Interfaz de Usuario<br/>shadcn/ui v2 + Tailwind CSS 4]
        RHF[React Hook Form + Zod]
        SIO_C[Socket.IO Client]
        STORE[Zustand Store]
    end

    subgraph Servidor["Backend - Node.js 22 + Express 5"]
        subgraph API["Capa API REST /api/v1/"]
            AUTH_C[Auth Controller]
            USER_C[Users Controller]
            PROJECT_C[Projects Controller]
            QUEST_C[Questionnaires Controller]
            RISK_C[Risks Controller]
            KRI_C[KRI Controller]
            REPORT_C[Reports Controller]
            ADMIN_C[Admin Controller]
            FILES_C[Files Controller]
        end

        subgraph Services["Capa de Servicios"]
            AUTH_S[Auth Service]
            USER_S[User Service]
            PROJECT_S[Project Service]
            QUEST_S[Questionnaire Service]
            RISK_S[Risk Service]
            KRI_S[KRI Service]
            EXPERT_S[Expert Engine Service]
            REPORT_S[Report Service]
            NOTIF_S[Notification Service]
            AUDIT_S[Audit Trail Service]
            BACKUP_S[Backup Service]
            FILE_S[File Service]
        end

        subgraph Repos["Capa de Repositorios"]
            PRISMA[Prisma 6 ORM]
        end

        subgraph Middleware["Middleware"]
            JWT_MW[JWT Auth Middleware]
            RBAC_MW[RBAC Middleware]
            RATE_MW[Rate Limiter]
            HELMET_MW[Helmet.js]
            VALID_MW[Zod Validation]
            AUDIT_MW[Audit Trail Middleware]
        end

        WS[Socket.IO Server]
    end

    subgraph Data["Capa de Datos"]
        PG[(PostgreSQL 17)]
        REDIS[(Redis 7)]
        FS[Sistema de Archivos<br/>Evidencias]
    end

    UI --> API
    RHF --> API
    SIO_C <--> WS
    API --> Services
    Services --> Repos
    Repos --> PRISMA
    PRISMA --> PG
    Services --> REDIS
    FILE_S --> FS
    WS --> NOTIF_S
    WS --> KRI_S
```

### Diagrama de Contenedores Docker

```mermaid
graph LR
    subgraph Docker Compose
        FE[frontend<br/>Node 22 Alpine<br/>Puerto 5173]
        BE[backend<br/>Node 22 Alpine<br/>Puerto 3000]
        DB[(postgres<br/>PostgreSQL 17<br/>Puerto 5432)]
        CACHE[(redis<br/>Redis 7 Alpine<br/>Puerto 6379)]
    end

    FE -->|HTTP/WS| BE
    BE -->|TCP 5432| DB
    BE -->|TCP 6379| CACHE
```

### Estructura de Directorios del Proyecto

```
coso2-risk-management/
├── docker-compose.yml
├── .github/
│   └── workflows/
│       └── ci.yml
├── frontend/
│   ├── Dockerfile
│   ├── package.json
│   ├── vite.config.ts
│   ├── biome.json
│   ├── tsconfig.json
│   ├── src/
│   │   ├── main.tsx
│   │   ├── App.tsx
│   │   ├── routes/
│   │   ├── components/
│   │   │   ├── ui/              # shadcn/ui components
│   │   │   ├── layout/          # Sidebar, Header, ThemeToggle
│   │   │   ├── dashboard/       # KRI cards, radar, heatmap
│   │   │   ├── questionnaires/  # Dynamic form components
│   │   │   └── shared/          # FileUpload, DataTable, etc.
│   │   ├── hooks/
│   │   ├── lib/
│   │   │   ├── api.ts           # Axios instance
│   │   │   ├── socket.ts        # Socket.IO client
│   │   │   └── validators.ts    # Zod schemas compartidos
│   │   ├── stores/              # Zustand stores
│   │   └── types/
│   └── public/
│       ├── ISOLOGO-DELTA-BLANCO.svg
│       └── ISOTIPO-DELTA-NEGRO.svg
├── backend/
│   ├── Dockerfile
│   ├── package.json
│   ├── biome.json
│   ├── tsconfig.json
│   ├── src/
│   │   ├── index.ts
│   │   ├── config/
│   │   │   ├── env.ts
│   │   │   ├── cors.ts
│   │   │   └── redis.ts
│   │   ├── middleware/
│   │   │   ├── auth.middleware.ts
│   │   │   ├── rbac.middleware.ts
│   │   │   ├── rateLimiter.middleware.ts
│   │   │   ├── validation.middleware.ts
│   │   │   └── auditTrail.middleware.ts
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   │   ├── auth.controller.ts
│   │   │   │   ├── auth.service.ts
│   │   │   │   ├── auth.repository.ts
│   │   │   │   ├── auth.routes.ts
│   │   │   │   ├── auth.dto.ts
│   │   │   │   └── strategies/     # Passport strategies
│   │   │   ├── users/
│   │   │   ├── projects/
│   │   │   ├── questionnaires/
│   │   │   │   ├── questionnaire.controller.ts
│   │   │   │   ├── questionnaire.service.ts
│   │   │   │   ├── questionnaire.repository.ts
│   │   │   │   ├── questionnaire.serializer.ts
│   │   │   │   └── questionnaire.dto.ts
│   │   │   ├── risks/
│   │   │   ├── kri/
│   │   │   │   ├── kri.controller.ts
│   │   │   │   ├── kri.service.ts
│   │   │   │   ├── kri.calculator.ts
│   │   │   │   └── kri.repository.ts
│   │   │   ├── expert-engine/
│   │   │   │   ├── expert.controller.ts
│   │   │   │   ├── expert.service.ts
│   │   │   │   ├── fuzzy/
│   │   │   │   │   ├── membership.ts
│   │   │   │   │   ├── inference.ts
│   │   │   │   │   └── defuzzifier.ts
│   │   │   │   └── recommendations.ts
│   │   │   ├── reports/
│   │   │   ├── notifications/
│   │   │   ├── files/
│   │   │   ├── audit-trail/
│   │   │   ├── approval-workflow/
│   │   │   └── backup/
│   │   ├── shared/
│   │   │   ├── dto/
│   │   │   ├── errors/
│   │   │   └── utils/
│   │   └── websocket/
│   │       ├── socket.ts
│   │       └── events.ts
│   └── prisma/
│       ├── schema.prisma
│       ├── migrations/
│       └── seed.ts
└── lefthook.yml
```


## Componentes e Interfaces

### 1. Módulo de Autenticación (`auth`)

**Responsabilidad**: Gestión de autenticación multi-proveedor, tokens JWT, sesiones y seguridad de acceso.

**Interfaces**:
```typescript
// auth.service.ts
interface AuthService {
  login(email: string, password: string): Promise<TokenPair>;
  loginOAuth(provider: 'google' | 'microsoft' | 'linkedin', profile: OAuthProfile): Promise<TokenPair>;
  refreshToken(refreshToken: string): Promise<TokenPair>;
  logout(userId: string, sessionId: string): Promise<void>;
  logoutAllSessions(userId: string, exceptSessionId?: string): Promise<void>;
  resetPasswordRequest(email: string): Promise<void>;
  resetPassword(token: string, newPassword: string): Promise<void>;
  changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void>;
}

interface TokenPair {
  accessToken: string;   // JWT, expira en 15 min
  refreshToken: string;  // Opaco, expira en 7 días
}
```

**Estrategias Passport.js**: `LocalStrategy`, `GoogleStrategy`, `MicrosoftStrategy`, `LinkedInStrategy`

**Rate Limiting**: 100 req/min por IP en endpoints `/api/v1/auth/*`

**Bloqueo de cuenta**: Tras 5 intentos fallidos consecutivos → bloqueo 15 min + registro en Pista de Auditoría.

### 2. Módulo de Usuarios (`users`)

**Responsabilidad**: CRUD de usuarios, asignación de roles, gestión de perfiles.

```typescript
interface UserService {
  create(dto: CreateUserDto): Promise<User>;
  update(id: string, dto: UpdateUserDto): Promise<User>;
  deactivate(id: string): Promise<void>;  // Soft delete + revoca tokens
  findById(id: string): Promise<User>;
  findAll(filters: UserFilters, cursor?: string): Promise<PaginatedResult<User>>;
  updateRole(id: string, newRole: Role, adminId: string): Promise<User>;
  updateProfile(id: string, dto: UpdateProfileDto): Promise<User>;
}

type Role = 'ADMIN' | 'GERENTE' | 'SUPERVISOR' | 'AUDITOR' | 'CONSULTOR';
```

### 3. Módulo de Proyectos (`projects`)

**Responsabilidad**: Gestión de empresas cliente y proyectos de auditoría con equipo asignado.

```typescript
interface ProjectService {
  // Empresas Cliente
  createClient(dto: CreateClientDto): Promise<Client>;
  updateClient(id: string, dto: UpdateClientDto): Promise<Client>;
  deleteClient(id: string): Promise<void>;  // Falla si tiene proyectos asociados
  findClients(filters: ClientFilters, cursor?: string): Promise<PaginatedResult<Client>>;

  // Proyectos de Auditoría
  createProject(dto: CreateProjectDto): Promise<AuditProject>;
  updateProject(id: string, dto: UpdateProjectDto): Promise<AuditProject>;
  changeProjectStatus(id: string, newStatus: ProjectStatus, userId: string): Promise<AuditProject>;
  assignTeam(projectId: string, dto: AssignTeamDto): Promise<void>;
  findProjects(filters: ProjectFilters, cursor?: string): Promise<PaginatedResult<AuditProject>>;
}

type ProjectStatus = 'PLANIFICACION' | 'EN_PROGRESO' | 'EN_REVISION' | 'APROBADO' | 'CERRADO';
```

### 4. Motor de Cuestionarios (`questionnaires`)

**Responsabilidad**: Gestión de la estructura jerárquica de cuestionarios COSO II, llenado, calificación y cálculos automáticos.

```typescript
interface QuestionnaireService {
  // Configuración (Admin)
  createTemplate(dto: CreateTemplateDto): Promise<QuestionnaireTemplate>;
  updateTemplate(id: string, dto: UpdateTemplateDto): Promise<QuestionnaireTemplate>;
  addFactor(templateId: string, dto: CreateFactorDto): Promise<Factor>;
  addQuestion(factorId: string, dto: CreateQuestionDto): Promise<MainQuestion>;
  addSubQuestion(questionId: string, dto: CreateSubQuestionDto): Promise<SubQuestion>;
  reorderQuestions(factorId: string, orderedIds: string[]): Promise<void>;

  // Llenado (Auditor)
  createInstance(projectId: string, templateId: string): Promise<QuestionnaireInstance>;
  saveResponse(instanceId: string, dto: SaveResponseDto): Promise<void>;
  saveDraft(instanceId: string): Promise<void>;
  submitForReview(instanceId: string, auditorId: string): Promise<void>;

  // Cálculos
  calculateFactorScore(instanceId: string, factorId: string): FactorScore;
  calculateComponentScore(instanceId: string, componentId: string): ComponentScore;

  // Serialización
  serialize(instance: QuestionnaireInstance): string;  // → JSON
  deserialize(json: string): QuestionnaireInstance;    // JSON → modelo
}

interface FactorScore {
  factorId: string;
  optimalScore: number;        // Calificación Óptima
  obtainedScore: number;       // Calificación Obtenida
  influence: number;           // Factor de Influencia
  proportionalScore: number;   // (Obtenida × Influencia) / Óptima
}
```

**Estructura jerárquica**:
```
Formulario (F-6209, F-6210, F-6211)
  └── Componente COSO
       └── Factor (con Calificación Óptima e Influencia)
            └── Pregunta Principal (Diseño: SI/NO/N/A | Cumplimiento: 0-5)
                 └── Sub-Pregunta (checkbox verificación)
```

### 5. Motor Experto con Lógica Difusa (`expert-engine`)

**Responsabilidad**: Evaluación difusa de cuestionarios, generación de diagnósticos y recomendaciones automáticas. Este es el componente central de la contribución de ingeniería (tesis).

```typescript
// Funciones de Membresía
interface MembershipFunction {
  id: string;
  name: string;                          // 'Deficiente', 'Aceptable', 'Satisfactorio'
  type: 'triangular' | 'trapezoidal';
  parameters: number[];                  // [a, b, c] o [a, b, c, d]
}

// Motor de Inferencia Difusa
interface FuzzyInferenceEngine {
  fuzzify(value: number, functions: MembershipFunction[]): FuzzySet;
  applyRules(inputs: Map<string, FuzzySet>, rules: FuzzyRule[]): FuzzySet;
  defuzzify(fuzzySet: FuzzySet, method: 'centroid' | 'bisector' | 'mom'): number;
}

interface FuzzyRule {
  id: string;
  antecedents: FuzzyAntecedent[];  // SI Factor_X es Deficiente Y Factor_Y es Aceptable
  consequent: FuzzyConsequent;      // ENTONCES Componente es Medio
  weight: number;                   // Peso de la regla [0, 1]
}

interface ExpertService {
  evaluate(instanceId: string): Promise<ExpertDiagnosis>;
  getRecommendations(diagnosis: ExpertDiagnosis): Promise<Recommendation[]>;
  configureMembershipFunctions(factorId: string, functions: MembershipFunction[]): Promise<void>;
  configureRules(componentId: string, rules: FuzzyRule[]): Promise<void>;
}

interface ExpertDiagnosis {
  id: string;
  instanceId: string;
  factorResults: FactorFuzzyResult[];
  componentResults: ComponentFuzzyResult[];
  overallAssessment: string;
  recommendations: Recommendation[];
  createdAt: Date;
}

interface FactorFuzzyResult {
  factorId: string;
  crispValue: number;                    // Valor numérico normalizado [0, 1]
  membershipDegrees: {
    deficiente: number;                  // Grado en [0, 1]
    aceptable: number;
    satisfactorio: number;
  };
  classification: 'DEFICIENTE' | 'ACEPTABLE' | 'SATISFACTORIO';
}
```

**Proceso de evaluación difusa**:
1. **Fuzzificación**: Convertir calificaciones proporcionales de cada Factor a grados de membresía usando funciones triangulares/trapezoidales configurables.
2. **Inferencia**: Aplicar reglas difusas tipo Mamdani: `SI Factor_X es Deficiente Y Factor_Y es Aceptable ENTONCES Componente es Medio`.
3. **Defuzzificación**: Convertir el resultado difuso a un valor crisp usando el método del centroide.
4. **Generación de recomendaciones**: Asociar recomendaciones textuales priorizadas a factores con clasificación Deficiente o Aceptable.

### 6. Módulo KRI (`kri`)

**Responsabilidad**: Configuración, cálculo, monitoreo y alertas de Indicadores Clave de Riesgo.

```typescript
interface KRIService {
  create(dto: CreateKRIDto): Promise<KRI>;
  update(id: string, dto: UpdateKRIDto): Promise<KRI>;
  updateThresholds(id: string, thresholds: KRIThresholds, adminId: string): Promise<KRI>;
  calculate(kriId: string): Promise<KRIValue>;
  recalculateAll(projectId: string): Promise<KRIValue[]>;
  getHistory(kriId: string, dateRange: DateRange): Promise<KRIHistoryEntry[]>;
  getTrend(kriId: string, period: 'week' | 'month' | 'quarter'): Promise<TrendData>;
}

interface KRIThresholds {
  greenMax: number;    // Hasta este valor → verde (aceptable)
  yellowMax: number;   // Hasta este valor → amarillo (precaución)
  // Por encima de yellowMax → rojo (crítico)
}

interface KRIValue {
  kriId: string;
  value: number;
  status: 'GREEN' | 'YELLOW' | 'RED';
  previousStatus: 'GREEN' | 'YELLOW' | 'RED' | null;
  calculatedAt: Date;
}
```

**Flujo de alertas KRI**:
1. Se recalcula el valor del KRI (por cambio de datos o programación).
2. Se compara con umbrales configurados.
3. Si cruza a zona amarilla/roja → emitir evento WebSocket `kri:alert`.
4. Si cruza a zona roja → enviar correo electrónico a Gerente y Supervisor.
5. Almacenar valor en historial con marca de tiempo.
6. Invalidar caché Redis del KRI.

### 7. Módulo de Riesgos (`risks`)

**Responsabilidad**: Registro, evaluación, clasificación y seguimiento de riesgos con matrices y mapas de calor.

```typescript
interface RiskService {
  create(dto: CreateRiskDto): Promise<Risk>;
  update(id: string, dto: UpdateRiskDto): Promise<Risk>;
  calculateRiskLevel(probability: number, impact: number): RiskLevel;
  createMitigationPlan(riskId: string, dto: CreateMitigationDto): Promise<MitigationPlan>;
  getHeatmapData(projectId: string): Promise<HeatmapCell[]>;
  getRiskHistory(riskId: string): Promise<RiskHistoryEntry[]>;
}

type RiskLevel = 'BAJO' | 'MEDIO' | 'ALTO' | 'CRITICO';
// BAJO: 1-4, MEDIO: 5-9, ALTO: 10-16, CRITICO: 17-25
```

### 8. Flujo de Aprobación (`approval-workflow`)

**Responsabilidad**: Máquina de estados para el ciclo de revisión y aprobación de cuestionarios.

```mermaid
stateDiagram-v2
    [*] --> EN_PROGRESO: Auditor crea instancia
    EN_PROGRESO --> PENDIENTE_REVISION: Auditor envía para revisión
    PENDIENTE_REVISION --> PENDIENTE_APROBACION: Supervisor aprueba
    PENDIENTE_REVISION --> EN_PROGRESO: Supervisor rechaza (con observaciones)
    PENDIENTE_REVISION --> OBSERVADO: Supervisor observa (correcciones específicas)
    OBSERVADO --> PENDIENTE_REVISION: Auditor corrige y reenvía
    PENDIENTE_APROBACION --> APROBADO: Gerente aprueba
    PENDIENTE_APROBACION --> PENDIENTE_REVISION: Gerente devuelve (con observaciones)
    APROBADO --> [*]
```

```typescript
interface ApprovalWorkflowService {
  submitForReview(instanceId: string, auditorId: string): Promise<void>;
  supervisorApprove(instanceId: string, supervisorId: string, comment?: string): Promise<void>;
  supervisorReject(instanceId: string, supervisorId: string, comment: string): Promise<void>;
  supervisorObserve(instanceId: string, supervisorId: string, comment: string): Promise<void>;
  managerApprove(instanceId: string, managerId: string, comment?: string): Promise<void>;
  managerReturn(instanceId: string, managerId: string, comment: string): Promise<void>;
  getHistory(instanceId: string): Promise<WorkflowTransition[]>;
}

type ApprovalStatus = 'EN_PROGRESO' | 'PENDIENTE_REVISION' | 'OBSERVADO' | 'PENDIENTE_APROBACION' | 'APROBADO';
```

### 9. Módulo de Reportes (`reports`)

**Responsabilidad**: Generación de reportes PDF y Excel con gráficos y datos de evaluación.

```typescript
interface ReportService {
  generatePDF(projectId: string, options: ReportOptions): Promise<Buffer>;
  generateExcel(projectId: string, options: ExcelOptions): Promise<Buffer>;
  generateComparative(clientId: string, periodIds: string[]): Promise<Buffer>;
}
```

**Bibliotecas**: `pdfkit` o `puppeteer` para PDF, `exceljs` para Excel.

### 10. Módulo de Notificaciones (`notifications`)

**Responsabilidad**: Notificaciones en tiempo real (Socket.IO) y por correo electrónico.

```typescript
interface NotificationService {
  send(dto: CreateNotificationDto): Promise<void>;
  sendEmail(to: string, subject: string, body: string): Promise<void>;
  getUnread(userId: string): Promise<Notification[]>;
  markAsRead(notificationId: string, userId: string): Promise<void>;
  getPending(userId: string): Promise<Notification[]>;
  updatePreferences(userId: string, prefs: NotificationPreferences): Promise<void>;
}
```

**Eventos WebSocket**:
| Evento | Payload | Destinatarios |
|--------|---------|---------------|
| `kri:alert` | `{ kriId, value, status, projectId }` | Usuarios suscritos al proyecto |
| `risk:critical` | `{ riskId, level, projectId }` | Supervisor + Gerente del proyecto |
| `workflow:transition` | `{ instanceId, fromStatus, toStatus, comment }` | Usuario de la etapa anterior |
| `notification:new` | `{ id, type, message, createdAt }` | Usuario destinatario |
| `dashboard:update` | `{ projectId, type, data }` | Usuarios viendo el dashboard |

### 11. Módulo de Gestión Documental (`files`)

**Responsabilidad**: Carga, almacenamiento, previsualización y gestión de archivos de evidencia.

```typescript
interface FileService {
  upload(files: Express.Multer.File[], context: FileContext): Promise<FileRecord[]>;
  download(fileId: string): Promise<{ stream: ReadableStream; metadata: FileRecord }>;
  preview(fileId: string): Promise<{ url: string; mimeType: string }>;
  softDelete(fileId: string, userId: string): Promise<void>;
  getByEntity(entityType: string, entityId: string): Promise<FileRecord[]>;
  validateFile(file: Express.Multer.File): ValidationResult;  // Magic bytes + extensión
}
```

**Estructura de almacenamiento en disco**:
```
uploads/
  └── {projectId}/
       ├── questionnaires/
       │    └── {instanceId}/
       │         └── {uuid}.{ext}
       ├── risks/
       ├── mitigations/
       ├── approvals/
       └── general/
```

### 12. Módulo de Respaldo (`backup`)

```typescript
interface BackupService {
  createBackup(type: 'manual' | 'automatic'): Promise<BackupRecord>;
  restoreBackup(backupId: string, adminPassword: string): Promise<void>;
  scheduleBackup(config: BackupScheduleConfig): Promise<void>;
  listBackups(): Promise<BackupRecord[]>;
  downloadBackup(backupId: string): Promise<ReadableStream>;
  pruneOldBackups(maxCount: number): Promise<number>;
}
```

### 13. Pista de Auditoría (`audit-trail`)

```typescript
interface AuditTrailService {
  log(entry: AuditEntry): Promise<void>;  // Append-only, sin UPDATE/DELETE
  query(filters: AuditFilters, cursor?: string): Promise<PaginatedResult<AuditLog>>;
}

interface AuditEntry {
  userId: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'LOGIN' | 'LOGOUT' | 'LOGIN_FAILED' | 'ACCOUNT_LOCKED';
  entityType: string;
  entityId: string;
  previousValues?: Record<string, unknown>;
  newValues?: Record<string, unknown>;
  ipAddress: string;
  metadata?: Record<string, unknown>;
}
```

### Formato de Respuesta API Estándar

Todos los endpoints retornan el siguiente formato consistente:

```typescript
interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  message: string;
  errors: ApiError[];
}

interface ApiError {
  field?: string;
  code: string;
  message: string;
}

interface PaginatedResult<T> {
  items: T[];
  nextCursor: string | null;
  totalCount: number;
}
```


## Diseño de Endpoints API REST

Todos los endpoints están bajo el prefijo `/api/v1/`. Los que requieren autenticación se marcan con 🔒. Los roles permitidos se indican entre paréntesis.

### Autenticación

| Método | Ruta | Descripción | Roles |
|--------|------|-------------|-------|
| POST | `/auth/login` | Login con email/contraseña | Público |
| POST | `/auth/refresh` | Renovar access token | Público (con refresh token) |
| POST | `/auth/logout` | Cerrar sesión actual | 🔒 Todos |
| POST | `/auth/forgot-password` | Solicitar restablecimiento | Público |
| POST | `/auth/reset-password` | Restablecer contraseña con token | Público |
| PUT | `/auth/change-password` | Cambiar contraseña (autenticado) | 🔒 Todos |
| GET | `/auth/google` | Iniciar OAuth Google | Público |
| GET | `/auth/google/callback` | Callback OAuth Google | Público |
| GET | `/auth/microsoft` | Iniciar OAuth Microsoft | Público |
| GET | `/auth/microsoft/callback` | Callback OAuth Microsoft | Público |
| GET | `/auth/linkedin` | Iniciar OAuth LinkedIn | Público |
| GET | `/auth/linkedin/callback` | Callback OAuth LinkedIn | Público |
| GET | `/auth/sessions` | Listar sesiones activas | 🔒 Todos |
| DELETE | `/auth/sessions/:id` | Cerrar sesión remota | 🔒 Todos |
| DELETE | `/auth/sessions` | Cerrar todas excepto actual | 🔒 Todos |

### Usuarios

| Método | Ruta | Descripción | Roles |
|--------|------|-------------|-------|
| GET | `/users` | Listar usuarios (paginado) | 🔒 Admin |
| POST | `/users` | Crear usuario | 🔒 Admin |
| GET | `/users/:id` | Obtener usuario | 🔒 Admin |
| PUT | `/users/:id` | Editar usuario | 🔒 Admin |
| PATCH | `/users/:id/role` | Cambiar rol | 🔒 Admin |
| DELETE | `/users/:id` | Desactivar (soft delete) | 🔒 Admin |
| GET | `/users/me` | Perfil propio | 🔒 Todos |
| PUT | `/users/me` | Editar perfil propio | 🔒 Todos |

### Empresas Cliente

| Método | Ruta | Descripción | Roles |
|--------|------|-------------|-------|
| GET | `/clients` | Listar empresas (paginado) | 🔒 Admin, Gerente |
| POST | `/clients` | Registrar empresa | 🔒 Gerente |
| GET | `/clients/:id` | Obtener empresa | 🔒 Admin, Gerente, Supervisor |
| PUT | `/clients/:id` | Editar empresa | 🔒 Gerente |
| DELETE | `/clients/:id` | Eliminar empresa | 🔒 Gerente |

### Proyectos de Auditoría

| Método | Ruta | Descripción | Roles |
|--------|------|-------------|-------|
| GET | `/projects` | Listar proyectos (paginado) | 🔒 Todos |
| POST | `/projects` | Crear proyecto | 🔒 Gerente |
| GET | `/projects/:id` | Obtener proyecto | 🔒 Todos (asignados) |
| PUT | `/projects/:id` | Editar proyecto | 🔒 Gerente |
| PATCH | `/projects/:id/status` | Cambiar estado | 🔒 Gerente |
| POST | `/projects/:id/team` | Asignar equipo | 🔒 Admin, Gerente |

### Cuestionarios

| Método | Ruta | Descripción | Roles |
|--------|------|-------------|-------|
| GET | `/questionnaire-templates` | Listar plantillas | 🔒 Admin |
| POST | `/questionnaire-templates` | Crear plantilla | 🔒 Admin |
| PUT | `/questionnaire-templates/:id` | Editar plantilla | 🔒 Admin |
| POST | `/questionnaire-templates/:id/factors` | Agregar factor | 🔒 Admin |
| POST | `/questionnaire-templates/:id/factors/:fid/questions` | Agregar pregunta | 🔒 Admin |
| POST | `/projects/:pid/questionnaires` | Crear instancia | 🔒 Auditor |
| GET | `/projects/:pid/questionnaires` | Listar instancias del proyecto | 🔒 Todos (asignados) |
| GET | `/questionnaires/:id` | Obtener instancia completa | 🔒 Todos (asignados) |
| PUT | `/questionnaires/:id/responses` | Guardar respuestas | 🔒 Auditor |
| POST | `/questionnaires/:id/draft` | Guardar borrador | 🔒 Auditor |
| GET | `/questionnaires/:id/scores` | Obtener calificaciones calculadas | 🔒 Todos (asignados) |
| GET | `/questionnaires/:id/export` | Exportar JSON serializado | 🔒 Supervisor, Gerente |

### Flujo de Aprobación

| Método | Ruta | Descripción | Roles |
|--------|------|-------------|-------|
| POST | `/questionnaires/:id/submit` | Enviar para revisión | 🔒 Auditor |
| POST | `/questionnaires/:id/review` | Aprobar/Rechazar/Observar | 🔒 Supervisor |
| POST | `/questionnaires/:id/approve` | Aprobación final | 🔒 Gerente |
| GET | `/questionnaires/:id/workflow-history` | Historial de transiciones | 🔒 Todos (asignados) |

### Riesgos

| Método | Ruta | Descripción | Roles |
|--------|------|-------------|-------|
| GET | `/projects/:pid/risks` | Listar riesgos del proyecto | 🔒 Todos (asignados) |
| POST | `/projects/:pid/risks` | Registrar riesgo | 🔒 Auditor |
| GET | `/risks/:id` | Obtener riesgo | 🔒 Todos (asignados) |
| PUT | `/risks/:id` | Editar riesgo | 🔒 Auditor, Supervisor |
| POST | `/risks/:id/mitigations` | Crear plan de mitigación | 🔒 Auditor |
| PUT | `/mitigations/:id` | Editar plan de mitigación | 🔒 Auditor |
| GET | `/projects/:pid/risks/heatmap` | Datos del mapa de calor | 🔒 Todos (asignados) |

### KRI

| Método | Ruta | Descripción | Roles |
|--------|------|-------------|-------|
| GET | `/projects/:pid/kris` | Listar KRIs del proyecto | 🔒 Todos (asignados) |
| POST | `/projects/:pid/kris` | Crear KRI | 🔒 Admin |
| GET | `/kris/:id` | Obtener KRI | 🔒 Todos (asignados) |
| PUT | `/kris/:id` | Editar KRI | 🔒 Admin |
| PATCH | `/kris/:id/thresholds` | Modificar umbrales | 🔒 Admin |
| POST | `/kris/:id/calculate` | Recalcular valor | 🔒 Admin, Gerente |
| GET | `/kris/:id/history` | Historial de valores | 🔒 Todos (asignados) |
| GET | `/kris/:id/trend` | Datos de tendencia | 🔒 Todos (asignados) |

### Motor Experto

| Método | Ruta | Descripción | Roles |
|--------|------|-------------|-------|
| POST | `/questionnaires/:id/evaluate` | Ejecutar evaluación difusa | 🔒 Auditor, Supervisor |
| GET | `/questionnaires/:id/diagnosis` | Obtener diagnóstico | 🔒 Todos (asignados) |
| GET | `/expert/membership-functions/:factorId` | Obtener funciones de membresía | 🔒 Admin |
| PUT | `/expert/membership-functions/:factorId` | Configurar funciones | 🔒 Admin |
| GET | `/expert/rules/:componentId` | Obtener reglas de inferencia | 🔒 Admin |
| PUT | `/expert/rules/:componentId` | Configurar reglas | 🔒 Admin |

### Dashboard

| Método | Ruta | Descripción | Roles |
|--------|------|-------------|-------|
| GET | `/projects/:pid/dashboard/summary` | Resumen KRI + alertas | 🔒 Gerente, Supervisor |
| GET | `/projects/:pid/dashboard/radar` | Datos gráfico radar COSO | 🔒 Gerente, Supervisor |
| GET | `/projects/:pid/dashboard/heatmap` | Datos mapa de calor | 🔒 Gerente, Supervisor |
| GET | `/projects/:pid/dashboard/activity` | Feed de actividad reciente | 🔒 Gerente, Supervisor |
| GET | `/projects/:pid/dashboard/alerts` | Alertas activas | 🔒 Gerente, Supervisor |

### Reportes

| Método | Ruta | Descripción | Roles |
|--------|------|-------------|-------|
| POST | `/projects/:pid/reports/pdf` | Generar reporte PDF | 🔒 Gerente, Supervisor |
| POST | `/projects/:pid/reports/excel` | Generar reporte Excel | 🔒 Gerente, Supervisor |
| POST | `/clients/:cid/reports/comparative` | Reporte comparativo | 🔒 Gerente |

### Notificaciones

| Método | Ruta | Descripción | Roles |
|--------|------|-------------|-------|
| GET | `/notifications` | Listar notificaciones del usuario | 🔒 Todos |
| PATCH | `/notifications/:id/read` | Marcar como leída | 🔒 Todos |
| PATCH | `/notifications/read-all` | Marcar todas como leídas | 🔒 Todos |
| GET | `/notifications/preferences` | Obtener preferencias | 🔒 Todos |
| PUT | `/notifications/preferences` | Actualizar preferencias | 🔒 Todos |

### Archivos / Evidencias

| Método | Ruta | Descripción | Roles |
|--------|------|-------------|-------|
| POST | `/files/upload` | Cargar archivos (max 5) | 🔒 Auditor, Supervisor |
| GET | `/files/:id/download` | Descargar archivo | 🔒 Todos (asignados) |
| GET | `/files/:id/preview` | Previsualizar (PDF/imágenes) | 🔒 Todos (asignados) |
| DELETE | `/files/:id` | Eliminar (soft delete) | 🔒 Auditor, Supervisor |
| GET | `/files/entity/:type/:entityId` | Listar archivos de entidad | 🔒 Todos (asignados) |

### Pista de Auditoría

| Método | Ruta | Descripción | Roles |
|--------|------|-------------|-------|
| GET | `/audit-trail` | Consultar registros (paginado) | 🔒 Admin |

### Respaldo

| Método | Ruta | Descripción | Roles |
|--------|------|-------------|-------|
| GET | `/backups` | Listar respaldos | 🔒 Admin |
| POST | `/backups` | Crear respaldo manual | 🔒 Admin |
| GET | `/backups/:id/download` | Descargar respaldo | 🔒 Admin |
| POST | `/backups/:id/restore` | Restaurar respaldo | 🔒 Admin |
| PUT | `/backups/schedule` | Configurar respaldo automático | 🔒 Admin |


## Modelos de Datos

### Diagrama Entidad-Relación (Simplificado)

```mermaid
erDiagram
    User ||--o{ Session : "tiene"
    User ||--o{ OAuthAccount : "vincula"
    User ||--o{ ProjectMember : "participa"
    User ||--o{ Notification : "recibe"
    User ||--o{ NotificationPreference : "configura"

    Client ||--o{ AuditProject : "es auditada en"
    AuditProject ||--o{ ProjectMember : "tiene"
    AuditProject ||--o{ QuestionnaireInstance : "contiene"
    AuditProject ||--o{ Risk : "registra"
    AuditProject ||--o{ KRI : "monitorea"

    QuestionnaireTemplate ||--o{ COSOComponent : "define"
    COSOComponent ||--o{ Factor : "contiene"
    Factor ||--o{ MainQuestion : "tiene"
    MainQuestion ||--o{ SubQuestion : "verifica"
    Factor ||--o{ MembershipFunctionConfig : "configura"

    QuestionnaireInstance ||--o{ QuestionResponse : "almacena"
    QuestionnaireInstance ||--o{ WorkflowTransition : "registra"
    QuestionnaireInstance ||--o{ ExpertDiagnosis : "genera"

    Risk ||--o{ MitigationPlan : "mitiga"
    KRI ||--o{ KRIHistory : "historial"

    FileRecord }o--|| User : "cargado por"
```

### Esquema de Base de Datos (PostgreSQL 17 — 3NF)

Todas las tablas usan UUID como PK, timestamps `created_at`/`updated_at`, y soft delete donde aplica (`deleted_at`).


#### Tabla: `users`

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK, DEFAULT gen_random_uuid() | Identificador único |
| email | VARCHAR(255) | UNIQUE, NOT NULL | Correo institucional |
| password_hash | VARCHAR(255) | NULLABLE | Hash bcrypt (null si solo OAuth) |
| full_name | VARCHAR(100) | NOT NULL | Nombre completo |
| avatar_url | VARCHAR(500) | NULLABLE | URL de foto de perfil |
| role | ENUM('ADMIN','GERENTE','SUPERVISOR','AUDITOR','CONSULTOR') | NOT NULL | Rol del usuario |
| status | ENUM('ACTIVE','INACTIVE','LOCKED') | NOT NULL, DEFAULT 'ACTIVE' | Estado de la cuenta |
| failed_login_attempts | INTEGER | DEFAULT 0 | Intentos fallidos consecutivos |
| locked_until | TIMESTAMPTZ | NULLABLE | Fecha hasta la que está bloqueado |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Fecha de creación |
| updated_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Última actualización |
| deleted_at | TIMESTAMPTZ | NULLABLE | Soft delete |

#### Tabla: `oauth_accounts`

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador único |
| user_id | UUID | FK → users.id, NOT NULL | Usuario vinculado |
| provider | ENUM('GOOGLE','MICROSOFT','LINKEDIN') | NOT NULL | Proveedor OAuth |
| provider_account_id | VARCHAR(255) | NOT NULL | ID en el proveedor |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de vinculación |
| **UNIQUE** | | (provider, provider_account_id) | |

#### Tabla: `sessions`

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador de sesión |
| user_id | UUID | FK → users.id, NOT NULL | Usuario |
| refresh_token_hash | VARCHAR(255) | NOT NULL | Hash del refresh token |
| device_info | VARCHAR(255) | NULLABLE | Dispositivo/navegador |
| ip_address | VARCHAR(45) | NULLABLE | IP de origen |
| last_active_at | TIMESTAMPTZ | NOT NULL | Último acceso |
| expires_at | TIMESTAMPTZ | NOT NULL | Expiración del refresh token |
| revoked_at | TIMESTAMPTZ | NULLABLE | Fecha de revocación |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |


#### Tabla: `password_reset_tokens`

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| user_id | UUID | FK → users.id, NOT NULL | Usuario |
| token_hash | VARCHAR(255) | NOT NULL | Hash del token |
| expires_at | TIMESTAMPTZ | NOT NULL | Expiración (1 hora) |
| used_at | TIMESTAMPTZ | NULLABLE | Fecha de uso |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |

#### Tabla: `clients` (Empresas Cliente)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| business_name | VARCHAR(100) | NOT NULL | Razón social |
| nit | VARCHAR(15) | UNIQUE, NOT NULL | NIT boliviano |
| address | VARCHAR(250) | NOT NULL | Dirección |
| sector | VARCHAR(100) | NOT NULL | Sector económico |
| contact_name | VARCHAR(100) | NOT NULL | Persona de contacto |
| phone | VARCHAR(20) | NOT NULL | Teléfono |
| email | VARCHAR(255) | NOT NULL | Correo electrónico |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |
| updated_at | TIMESTAMPTZ | NOT NULL | Última actualización |
| deleted_at | TIMESTAMPTZ | NULLABLE | Soft delete |

#### Tabla: `audit_projects` (Proyectos de Auditoría)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| client_id | UUID | FK → clients.id, NOT NULL | Empresa auditada |
| name | VARCHAR(100) | NOT NULL | Nombre del proyecto |
| scope | VARCHAR(500) | NOT NULL | Alcance |
| start_date | DATE | NOT NULL | Fecha inicio del período |
| end_date | DATE | NOT NULL | Fecha fin del período |
| status | ENUM('PLANIFICACION','EN_PROGRESO','EN_REVISION','APROBADO','CERRADO') | NOT NULL, DEFAULT 'PLANIFICACION' | Estado |
| created_by | UUID | FK → users.id, NOT NULL | Gerente que creó |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |
| updated_at | TIMESTAMPTZ | NOT NULL | Última actualización |
| deleted_at | TIMESTAMPTZ | NULLABLE | Soft delete |

#### Tabla: `project_members`

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| project_id | UUID | FK → audit_projects.id, NOT NULL | Proyecto |
| user_id | UUID | FK → users.id, NOT NULL | Usuario asignado |
| role_in_project | ENUM('GERENTE','SUPERVISOR','AUDITOR') | NOT NULL | Rol en el proyecto |
| assigned_at | TIMESTAMPTZ | NOT NULL | Fecha de asignación |
| **UNIQUE** | | (project_id, user_id) | |


#### Tabla: `questionnaire_templates` (Plantillas de Formulario)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| code | VARCHAR(20) | UNIQUE, NOT NULL | Código oficial (F-6209, F-6210, F-6211) |
| name | VARCHAR(100) | NOT NULL | Nombre del formulario |
| description | VARCHAR(500) | NULLABLE | Descripción |
| version | INTEGER | NOT NULL, DEFAULT 1 | Versión de la plantilla |
| is_active | BOOLEAN | NOT NULL, DEFAULT true | Si está activa |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |
| updated_at | TIMESTAMPTZ | NOT NULL | Última actualización |

#### Tabla: `coso_components` (Componentes COSO)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| template_id | UUID | FK → questionnaire_templates.id, NOT NULL | Plantilla padre |
| name | VARCHAR(100) | NOT NULL | Nombre del componente |
| code | VARCHAR(20) | NOT NULL | Código interno |
| sort_order | INTEGER | NOT NULL | Orden de presentación |
| optimal_score | DECIMAL(10,2) | NOT NULL | Calificación óptima del componente |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |
| updated_at | TIMESTAMPTZ | NOT NULL | Última actualización |

#### Tabla: `factors`

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| component_id | UUID | FK → coso_components.id, NOT NULL | Componente padre |
| name | VARCHAR(100) | NOT NULL | Nombre del factor |
| optimal_score | DECIMAL(10,2) | NOT NULL | Calificación óptima |
| influence | DECIMAL(10,4) | NOT NULL | Factor de influencia |
| sort_order | INTEGER | NOT NULL | Orden de presentación |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |
| updated_at | TIMESTAMPTZ | NOT NULL | Última actualización |

#### Tabla: `main_questions` (Preguntas Principales)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| factor_id | UUID | FK → factors.id, NOT NULL | Factor padre |
| number | INTEGER | NOT NULL | Número de pregunta |
| text | TEXT | NOT NULL | Texto de la pregunta |
| sort_order | INTEGER | NOT NULL | Orden |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |
| updated_at | TIMESTAMPTZ | NOT NULL | Última actualización |

#### Tabla: `sub_questions` (Sub-Preguntas de Verificación)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| main_question_id | UUID | FK → main_questions.id, NOT NULL | Pregunta padre |
| text | TEXT | NOT NULL | Texto de la sub-pregunta |
| sort_order | INTEGER | NOT NULL | Orden |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |
| updated_at | TIMESTAMPTZ | NOT NULL | Última actualización |


#### Tabla: `questionnaire_instances` (Instancias de Cuestionario)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| project_id | UUID | FK → audit_projects.id, NOT NULL | Proyecto de auditoría |
| template_id | UUID | FK → questionnaire_templates.id, NOT NULL | Plantilla base |
| auditor_id | UUID | FK → users.id, NOT NULL | Auditor asignado |
| status | ENUM('EN_PROGRESO','PENDIENTE_REVISION','OBSERVADO','PENDIENTE_APROBACION','APROBADO') | NOT NULL, DEFAULT 'EN_PROGRESO' | Estado del flujo |
| completed_at | TIMESTAMPTZ | NULLABLE | Fecha de completado |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |
| updated_at | TIMESTAMPTZ | NOT NULL | Última actualización |
| deleted_at | TIMESTAMPTZ | NULLABLE | Soft delete |

#### Tabla: `question_responses` (Respuestas a Preguntas)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| instance_id | UUID | FK → questionnaire_instances.id, NOT NULL | Instancia |
| main_question_id | UUID | FK → main_questions.id, NOT NULL | Pregunta respondida |
| design_answer | ENUM('SI','NO','NA') | NULLABLE | Respuesta de Diseño |
| compliance_score | INTEGER | NULLABLE, CHECK (0-5) | Calificación de Cumplimiento |
| work_paper_ref | VARCHAR(100) | NULLABLE | Referencia a Papel de Trabajo |
| completed_by | UUID | FK → users.id, NULLABLE | Hecho por |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |
| updated_at | TIMESTAMPTZ | NOT NULL | Última actualización |
| **UNIQUE** | | (instance_id, main_question_id) | |

#### Tabla: `sub_question_checks` (Verificaciones de Sub-Preguntas)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| response_id | UUID | FK → question_responses.id, NOT NULL | Respuesta padre |
| sub_question_id | UUID | FK → sub_questions.id, NOT NULL | Sub-pregunta |
| is_checked | BOOLEAN | NOT NULL, DEFAULT false | Verificada |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |
| updated_at | TIMESTAMPTZ | NOT NULL | Última actualización |
| **UNIQUE** | | (response_id, sub_question_id) | |

#### Tabla: `factor_scores` (Calificaciones por Factor — calculadas)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| instance_id | UUID | FK → questionnaire_instances.id, NOT NULL | Instancia |
| factor_id | UUID | FK → factors.id, NOT NULL | Factor evaluado |
| obtained_score | DECIMAL(10,2) | NOT NULL | Calificación obtenida |
| proportional_score | DECIMAL(10,4) | NOT NULL | Calificación proporcional |
| calculated_at | TIMESTAMPTZ | NOT NULL | Fecha de cálculo |
| **UNIQUE** | | (instance_id, factor_id) | |


#### Tabla: `workflow_transitions` (Transiciones del Flujo de Aprobación)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| instance_id | UUID | FK → questionnaire_instances.id, NOT NULL | Instancia |
| from_status | VARCHAR(30) | NOT NULL | Estado anterior |
| to_status | VARCHAR(30) | NOT NULL | Estado nuevo |
| action | ENUM('SUBMIT','APPROVE','REJECT','OBSERVE','RETURN') | NOT NULL | Acción realizada |
| comment | TEXT | NULLABLE | Comentario/observación |
| performed_by | UUID | FK → users.id, NOT NULL | Usuario que realizó la acción |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de la transición |

#### Tabla: `risks` (Registro de Riesgos)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| project_id | UUID | FK → audit_projects.id, NOT NULL | Proyecto |
| component_id | UUID | FK → coso_components.id, NOT NULL | Componente COSO asociado |
| description | VARCHAR(500) | NOT NULL | Descripción del riesgo |
| probability | INTEGER | NOT NULL, CHECK (1-5) | Probabilidad |
| impact | INTEGER | NOT NULL, CHECK (1-5) | Impacto |
| risk_level | INTEGER | NOT NULL | Probabilidad × Impacto |
| classification | ENUM('BAJO','MEDIO','ALTO','CRITICO') | NOT NULL | Clasificación |
| category | VARCHAR(100) | NOT NULL | Categoría del riesgo |
| responsible_id | UUID | FK → users.id, NOT NULL | Responsable |
| status | ENUM('IDENTIFICADO','EN_EVALUACION','MITIGADO','ACEPTADO','CERRADO') | NOT NULL | Estado |
| created_by | UUID | FK → users.id, NOT NULL | Auditor que registró |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |
| updated_at | TIMESTAMPTZ | NOT NULL | Última actualización |
| deleted_at | TIMESTAMPTZ | NULLABLE | Soft delete |

#### Tabla: `mitigation_plans` (Planes de Mitigación)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| risk_id | UUID | FK → risks.id, NOT NULL | Riesgo asociado |
| proposed_actions | TEXT | NOT NULL | Acciones propuestas |
| responsible_id | UUID | FK → users.id, NOT NULL | Responsable |
| deadline | DATE | NOT NULL | Fecha límite |
| residual_risk | INTEGER | NOT NULL, CHECK (1-25) | Riesgo residual esperado |
| status | ENUM('PENDIENTE','EN_PROGRESO','COMPLETADO','CANCELADO') | NOT NULL | Estado |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |
| updated_at | TIMESTAMPTZ | NOT NULL | Última actualización |
| deleted_at | TIMESTAMPTZ | NULLABLE | Soft delete |

#### Tabla: `kris` (Indicadores Clave de Riesgo)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| project_id | UUID | FK → audit_projects.id, NOT NULL | Proyecto |
| component_id | UUID | FK → coso_components.id, NULLABLE | Componente COSO asociado |
| name | VARCHAR(100) | NOT NULL | Nombre del KRI |
| description | VARCHAR(500) | NOT NULL | Descripción |
| formula | TEXT | NOT NULL | Fórmula de cálculo |
| unit | VARCHAR(50) | NOT NULL | Unidad de medida |
| frequency | ENUM('DIARIO','SEMANAL','MENSUAL','TRIMESTRAL') | NOT NULL | Frecuencia de medición |
| green_max | DECIMAL(10,2) | NOT NULL | Umbral máximo verde |
| yellow_max | DECIMAL(10,2) | NOT NULL | Umbral máximo amarillo |
| current_value | DECIMAL(10,2) | NULLABLE | Valor actual calculado |
| current_status | ENUM('GREEN','YELLOW','RED') | NULLABLE | Estado actual |
| is_active | BOOLEAN | NOT NULL, DEFAULT true | Si está activo |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |
| updated_at | TIMESTAMPTZ | NOT NULL | Última actualización |
| deleted_at | TIMESTAMPTZ | NULLABLE | Soft delete |


#### Tabla: `kri_history` (Historial de Valores KRI)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| kri_id | UUID | FK → kris.id, NOT NULL | KRI |
| value | DECIMAL(10,2) | NOT NULL | Valor calculado |
| status | ENUM('GREEN','YELLOW','RED') | NOT NULL | Estado en ese momento |
| calculated_at | TIMESTAMPTZ | NOT NULL | Marca de tiempo |

#### Tabla: `membership_function_configs` (Funciones de Membresía Difusa)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| factor_id | UUID | FK → factors.id, NOT NULL | Factor asociado |
| fuzzy_set_name | VARCHAR(50) | NOT NULL | 'DEFICIENTE', 'ACEPTABLE', 'SATISFACTORIO' |
| function_type | ENUM('TRIANGULAR','TRAPEZOIDAL') | NOT NULL | Tipo de función |
| parameters | JSONB | NOT NULL | Puntos de inflexión [a,b,c] o [a,b,c,d] |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |
| updated_at | TIMESTAMPTZ | NOT NULL | Última actualización |
| **UNIQUE** | | (factor_id, fuzzy_set_name) | |

#### Tabla: `fuzzy_rules` (Reglas de Inferencia Difusa)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| component_id | UUID | FK → coso_components.id, NOT NULL | Componente COSO |
| antecedents | JSONB | NOT NULL | Array de {factorId, fuzzySet} |
| consequent_set | VARCHAR(50) | NOT NULL | Conjunto difuso resultado |
| weight | DECIMAL(3,2) | NOT NULL, DEFAULT 1.0 | Peso de la regla |
| is_active | BOOLEAN | NOT NULL, DEFAULT true | Si está activa |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |
| updated_at | TIMESTAMPTZ | NOT NULL | Última actualización |

#### Tabla: `expert_diagnoses` (Diagnósticos del Motor Experto)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| instance_id | UUID | FK → questionnaire_instances.id, NOT NULL | Instancia evaluada |
| factor_results | JSONB | NOT NULL | Resultados difusos por factor |
| component_results | JSONB | NOT NULL | Resultados difusos por componente |
| overall_assessment | TEXT | NOT NULL | Evaluación general |
| input_parameters | JSONB | NOT NULL | Parámetros de entrada |
| rules_applied | JSONB | NOT NULL | Reglas aplicadas |
| created_by | UUID | FK → users.id, NOT NULL | Usuario que ejecutó |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de generación |

#### Tabla: `recommendations` (Recomendaciones del Motor Experto)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| diagnosis_id | UUID | FK → expert_diagnoses.id, NOT NULL | Diagnóstico asociado |
| factor_id | UUID | FK → factors.id, NOT NULL | Factor relacionado |
| text | TEXT | NOT NULL | Texto de la recomendación |
| priority | ENUM('ALTA','MEDIA','BAJA') | NOT NULL | Prioridad |
| sort_order | INTEGER | NOT NULL | Orden |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |


#### Tabla: `notifications`

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| user_id | UUID | FK → users.id, NOT NULL | Destinatario |
| type | VARCHAR(50) | NOT NULL | Tipo de evento |
| title | VARCHAR(200) | NOT NULL | Título |
| message | TEXT | NOT NULL | Mensaje |
| entity_type | VARCHAR(50) | NULLABLE | Entidad relacionada |
| entity_id | UUID | NULLABLE | ID de la entidad |
| is_read | BOOLEAN | NOT NULL, DEFAULT false | Leída |
| read_at | TIMESTAMPTZ | NULLABLE | Fecha de lectura |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |

#### Tabla: `notification_preferences`

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| user_id | UUID | FK → users.id, NOT NULL | Usuario |
| event_type | VARCHAR(50) | NOT NULL | Tipo de evento |
| in_app_enabled | BOOLEAN | NOT NULL, DEFAULT true | Notificación en-app |
| email_enabled | BOOLEAN | NOT NULL, DEFAULT true | Notificación por correo |
| **UNIQUE** | | (user_id, event_type) | |

#### Tabla: `file_records` (Archivos de Evidencia)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| original_name | VARCHAR(255) | NOT NULL | Nombre original del archivo |
| stored_name | VARCHAR(255) | NOT NULL | Nombre UUID almacenado |
| mime_type | VARCHAR(100) | NOT NULL | Tipo MIME real (validado por magic bytes) |
| size_bytes | BIGINT | NOT NULL | Tamaño en bytes |
| entity_type | VARCHAR(50) | NOT NULL | Tipo de entidad asociada |
| entity_id | UUID | NOT NULL | ID de la entidad asociada |
| storage_path | VARCHAR(500) | NOT NULL | Ruta en el sistema de archivos |
| uploaded_by | UUID | FK → users.id, NOT NULL | Usuario que cargó |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de carga |
| deleted_at | TIMESTAMPTZ | NULLABLE | Soft delete |

#### Tabla: `audit_logs` (Pista de Auditoría — Append-Only)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| user_id | UUID | FK → users.id, NULLABLE | Usuario que realizó la acción |
| action | VARCHAR(50) | NOT NULL | Tipo de acción (CREATE, UPDATE, DELETE, LOGIN, etc.) |
| entity_type | VARCHAR(50) | NOT NULL | Tipo de entidad afectada |
| entity_id | UUID | NULLABLE | ID de la entidad afectada |
| previous_values | JSONB | NULLABLE | Valores anteriores |
| new_values | JSONB | NULLABLE | Valores nuevos |
| ip_address | VARCHAR(45) | NOT NULL | Dirección IP de origen |
| metadata | JSONB | NULLABLE | Datos adicionales |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Marca de tiempo |

**Nota**: Esta tabla NO tiene `updated_at` ni `deleted_at`. Es append-only e inmutable.

#### Tabla: `backup_records` (Registros de Respaldo)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| type | ENUM('MANUAL','AUTOMATIC') | NOT NULL | Tipo de respaldo |
| file_path | VARCHAR(500) | NOT NULL | Ruta del archivo de respaldo |
| size_bytes | BIGINT | NOT NULL | Tamaño del respaldo |
| status | ENUM('SUCCESS','FAILED','IN_PROGRESS') | NOT NULL | Estado |
| error_message | TEXT | NULLABLE | Mensaje de error si falló |
| created_by | UUID | FK → users.id, NULLABLE | Admin que lo ejecutó (null si automático) |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de creación |

#### Tabla: `backup_schedule` (Configuración de Respaldo Automático)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| frequency | ENUM('DAILY','WEEKLY','MONTHLY') | NOT NULL | Frecuencia |
| execution_time | TIME | NOT NULL | Hora de ejecución |
| max_backups | INTEGER | NOT NULL, DEFAULT 10 | Máximo de respaldos a mantener |
| is_active | BOOLEAN | NOT NULL, DEFAULT true | Si está activo |
| updated_by | UUID | FK → users.id, NOT NULL | Admin que configuró |
| updated_at | TIMESTAMPTZ | NOT NULL | Última actualización |

### Índices de Base de Datos

```sql
-- Búsquedas frecuentes
CREATE INDEX idx_users_email ON users(email) WHERE deleted_at IS NULL;
CREATE INDEX idx_users_role ON users(role) WHERE deleted_at IS NULL;
CREATE INDEX idx_clients_nit ON clients(nit) WHERE deleted_at IS NULL;
CREATE INDEX idx_projects_client ON audit_projects(client_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_projects_status ON audit_projects(status) WHERE deleted_at IS NULL;
CREATE INDEX idx_project_members_project ON project_members(project_id);
CREATE INDEX idx_project_members_user ON project_members(user_id);
CREATE INDEX idx_instances_project ON questionnaire_instances(project_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_instances_status ON questionnaire_instances(status) WHERE deleted_at IS NULL;
CREATE INDEX idx_responses_instance ON question_responses(instance_id);
CREATE INDEX idx_risks_project ON risks(project_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_risks_classification ON risks(classification) WHERE deleted_at IS NULL;
CREATE INDEX idx_kris_project ON kris(project_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_kri_history_kri ON kri_history(kri_id);
CREATE INDEX idx_kri_history_date ON kri_history(calculated_at);
CREATE INDEX idx_notifications_user ON notifications(user_id, is_read);
CREATE INDEX idx_audit_logs_user ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX idx_audit_logs_date ON audit_logs(created_at);
CREATE INDEX idx_files_entity ON file_records(entity_type, entity_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_sessions_user ON sessions(user_id) WHERE revoked_at IS NULL;
```


## Propiedades de Correctitud

### Propiedad 1: Integridad de Calificaciones COSO
**Requisitos**: 5, 6
**Propiedad**: Para toda instancia de cuestionario completada, la Calificación_Proporcional de cada Factor debe ser igual a (Calificación_Obtenida × Influencia / Calificación_Óptima), y la suma de las calificaciones proporcionales de todos los Factores de un Componente debe ser igual a la calificación total del Componente.

### Propiedad 2: Consistencia de Serialización Round-Trip
**Requisitos**: 6
**Propiedad**: Para todo cuestionario válido Q, deserializar(serializar(Q)) debe producir un cuestionario Q' tal que Q y Q' sean estructuralmente equivalentes en todos sus campos (formulario, factores, preguntas, sub-preguntas, respuestas y calificaciones).

### Propiedad 3: Clasificación Correcta de Riesgos
**Requisitos**: 7
**Propiedad**: Para todo riesgo con probabilidad P (1-5) e impacto I (1-5), el nivel de riesgo debe ser P×I, y la clasificación debe ser: BAJO si P×I ∈ [1,4], MEDIO si P×I ∈ [5,9], ALTO si P×I ∈ [10,16], CRITICO si P×I ∈ [17,25].

### Propiedad 4: Coherencia de Funciones de Membresía Difusa
**Requisitos**: 8
**Propiedad**: Para todo valor de entrada x ∈ [0, 1], la suma de los grados de membresía en todos los conjuntos difusos (Deficiente, Aceptable, Satisfactorio) debe estar en el rango [0.5, 1.5], garantizando cobertura razonable del espacio de entrada sin vacíos significativos.

### Propiedad 5: Monotonía de Umbrales KRI
**Requisitos**: 9
**Propiedad**: Para todo KRI configurado, debe cumplirse que green_max < yellow_max, garantizando que las zonas de semáforo no se solapen y que la clasificación sea determinista.

### Propiedad 6: Inmutabilidad del Flujo de Aprobación
**Requisitos**: 11
**Propiedad**: Para toda instancia de cuestionario en estado APROBADO, no debe ser posible modificar ninguna respuesta ni calificación. Cualquier intento de modificación debe ser rechazado por el sistema.

### Propiedad 7: Validación de Archivos por Magic Bytes
**Requisitos**: 19
**Propiedad**: Para todo archivo cargado al sistema, el tipo MIME detectado por inspección de magic bytes debe coincidir con la extensión declarada del archivo. Si no coinciden, el archivo debe ser rechazado.riginal_name | VARCHAR(255) | NOT NULL | Nombre original |
| stored_name | VARCHAR(255) | NOT NULL | Nombre UUID en disco |
| mime_type | VARCHAR(100) | NOT NULL | Tipo MIME real |
| size_bytes | BIGINT | NOT NULL | Tamaño en bytes |
| storage_path | VARCHAR(500) | NOT NULL | Ruta relativa en disco |
| entity_type | VARCHAR(50) | NOT NULL | Tipo de entidad asociada |
| entity_id | UUID | NOT NULL | ID de la entidad |
| uploaded_by | UUID | FK → users.id, NOT NULL | Usuario que cargó |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de carga |
| deleted_at | TIMESTAMPTZ | NULLABLE | Soft delete |

#### Tabla: `audit_logs` (Pista de Auditoría — INMUTABLE)

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| user_id | UUID | NOT NULL | Usuario que realizó la acción |
| action | VARCHAR(50) | NOT NULL | Tipo de acción |
| entity_type | VARCHAR(50) | NOT NULL | Entidad afectada |
| entity_id | UUID | NULLABLE | ID de la entidad |
| previous_values | JSONB | NULLABLE | Valores anteriores |
| new_values | JSONB | NULLABLE | Valores nuevos |
| ip_address | VARCHAR(45) | NOT NULL | IP de origen |
| metadata | JSONB | NULLABLE | Datos adicionales |
| created_at | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Marca de tiempo UTC |

> **Nota**: Esta tabla NO tiene `updated_at` ni `deleted_at`. Se implementa como append-only. Se revoca el permiso UPDATE y DELETE a nivel de base de datos mediante una regla PostgreSQL.

#### Tabla: `backup_records`

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| type | ENUM('MANUAL','AUTOMATIC') | NOT NULL | Tipo de respaldo |
| file_path | VARCHAR(500) | NOT NULL | Ruta del archivo .tar.gz |
| size_bytes | BIGINT | NOT NULL | Tamaño |
| status | ENUM('SUCCESS','FAILED','IN_PROGRESS') | NOT NULL | Resultado |
| error_message | TEXT | NULLABLE | Mensaje de error si falló |
| created_by | UUID | FK → users.id, NULLABLE | Admin que lo ejecutó (null si automático) |
| created_at | TIMESTAMPTZ | NOT NULL | Fecha de ejecución |

#### Tabla: `backup_schedule`

| Columna | Tipo | Restricciones | Descripción |
|---------|------|---------------|-------------|
| id | UUID | PK | Identificador |
| frequency | ENUM('DAILY','WEEKLY','MONTHLY') | NOT NULL | Frecuencia |
| execution_time | TIME | NOT NULL | Hora de ejecución |
| max_backups | INTEGER | NOT NULL, DEFAULT 10 | Máximo de respaldos a mantener |
| is_active | BOOLEAN | NOT NULL, DEFAULT true | Si está activo |
| updated_by | UUID | FK → users.id, NOT NULL | Admin que configuró |
| updated_at | TIMESTAMPTZ | NOT NULL | Última actualización |

### Índices Principales

```sql
-- Búsquedas frecuentes
CREATE INDEX idx_users_email ON users(email) WHERE deleted_at IS NULL;
CREATE INDEX idx_users_role ON users(role) WHERE deleted_at IS NULL;
CREATE INDEX idx_audit_projects_client ON audit_projects(client_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_audit_projects_status ON audit_projects(status) WHERE deleted_at IS NULL;
CREATE INDEX idx_project_members_project ON project_members(project_id);
CREATE INDEX idx_project_members_user ON project_members(user_id);
CREATE INDEX idx_questionnaire_instances_project ON questionnaire_instances(project_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_questionnaire_instances_status ON questionnaire_instances(status) WHERE deleted_at IS NULL;
CREATE INDEX idx_question_responses_instance ON question_responses(instance_id);
CREATE INDEX idx_risks_project ON risks(project_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_risks_classification ON risks(classification) WHERE deleted_at IS NULL;
CREATE INDEX idx_kris_project ON kris(project_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_kri_history_kri ON kri_history(kri_id);
CREATE INDEX idx_kri_history_calculated ON kri_history(calculated_at);
CREATE INDEX idx_notifications_user_unread ON notifications(user_id) WHERE is_read = false;
CREATE INDEX idx_file_records_entity ON file_records(entity_type, entity_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_audit_logs_user ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX idx_audit_logs_created ON audit_logs(created_at);
CREATE INDEX idx_audit_logs_action ON audit_logs(action);
```

