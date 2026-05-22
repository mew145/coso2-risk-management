# Plan de Implementación: Sistema Experto de Auditoría COSO II con KRI

## Visión General

Plan de implementación incremental para el Sistema Experto de Auditoría COSO II de Delta Consult Ltda. Cada grupo de tareas debe estar 100% funcional antes de avanzar al siguiente. El stack tecnológico es: Node.js 22, Express 5, TypeScript, Prisma 6, PostgreSQL 17, Redis 7, React 19, Vite 6, Tailwind CSS 4, shadcn/ui v2, Socket.IO, Docker.

## ⚠️ Advertencias y Lecciones Aprendidas

> Leer antes de ejecutar cualquier tarea.

### Prisma 7
- **Prisma 7 NO lee `DATABASE_URL` automáticamente.** Requiere un adapter explícito: `new PrismaPg({ connectionString: process.env['DATABASE_URL']! })`. Nunca usar `new PrismaClient()` sin adapter.
- **El cliente generado está en `src/generated/prisma/client.ts`**, no en `index.js`. El import correcto es `from '../src/generated/prisma/client.js'`.
- **Siempre correr `prisma generate` localmente** antes de ejecutar el seed, para que el volumen Docker lleve el cliente generado al contenedor.
- **Para migraciones y seed en Docker**, usar un `entrypoint.sh` que ejecute `prisma generate → prisma migrate deploy → tsx prisma/seed.ts → pnpm dev` en secuencia. No intentar correr el seed con `docker compose exec` de forma aislada.

### Docker y volúmenes
- **Los volúmenes montados (`./backend/src:/app/src`) sobreescriben lo que se genera dentro del contenedor.** Si Prisma genera archivos en `/app/src/generated/` dentro del contenedor, el volumen del host los borra si esa carpeta no existe en el host. Generar siempre en el host primero.
- **Después de instalar nuevas dependencias localmente**, reconstruir la imagen con `docker compose up -d --build` para que el contenedor las tenga. No asumir que el volumen de `node_modules` se actualiza solo.
- **`docker compose restart` NO actualiza archivos copiados en la imagen** (los del `COPY . .` del Dockerfile). Para eso se necesita `--build`.

### Procesos de background (herramienta controlPwshProcess)
- **Los procesos se reutilizan por comando+directorio.** Si se relanza el mismo comando, la herramienta devuelve el terminal anterior con output viejo. Siempre hacer `stop` al terminal anterior antes de relanzar, o usar `isReused: false` verificando el output con cuidado.
- **No confiar en el output de un proceso reutilizado** para determinar si el último intento tuvo éxito o falló.

### Scripts de shell (.sh) en Windows
- **Los archivos `.sh` editados en Windows pueden tener finales de línea CRLF**, que Alpine Linux no entiende y causan bucles o errores silenciosos en el `entrypoint.sh`. El `Dockerfile` ya incluye `sed -i 's/\r$//' entrypoint.sh` para corregirlo automáticamente, y `.gitattributes` fuerza LF. No editar archivos `.sh` con editores que no respeten LF.

### Zod v4 — validación de errores
- **En Zod v4 el array de errores se llama `.issues`, NO `.errors`.** El `validation.middleware.ts` ya maneja ambos para compatibilidad. Al agregar nuevos middlewares o handlers de validación, usar siempre `.issues` (o verificar ambos). Nunca asumir que `.errors` existe en Zod v4.
- **Sincronizar schemas entre frontend y backend**: si el backend valida con Zod y el frontend también, asegurarse de que las reglas sean idénticas para evitar que el backend rechace datos que el frontend ya aprobó.

### Autenticación — token en headers
- **Al hacer llamadas a `/users/me` u otros endpoints protegidos justo después del login**, pasar el token explícitamente en el header de esa llamada. No asumir que el interceptor de Axios ya tiene el token disponible en ese instante exacto (puede haber una condición de carrera si el store de Zustand aún no actualizó el estado).

### Estrategia de releases (GitFlow adaptado)
- **En cada tarea de checkpoint**, crear una rama `release/vX.X` desde `develop`, mergearla a `main` con un tag de versión, y luego mergear también de vuelta a `develop`.
- Flujo por checkpoint:
  ```
  develop → release/vX.X → main (tag vX.X) → merge back to develop
  ```
- Ejemplo para el checkpoint de tareas 8-9:
  ```bash
  git checkout develop && git pull origin develop
  git checkout -b release/v0.2
  git push -u origin release/v0.2
  # PR: release/v0.2 → main, mergear y crear tag v0.2
  # PR: release/v0.2 → develop, mergear
  ```
- `main` siempre debe tener un tag que identifique qué checkpoint representa.

### Archivos nuevos en volúmenes Docker (Windows)
- **`fsWrite` puede fallar silenciosamente al crear archivos nuevos** en directorios montados como volúmenes Docker en Windows. El archivo se crea pero queda con 0 bytes en disco. Siempre verificar con `powershell -Command "(Get-Item 'ruta').Length"` después de crear un archivo nuevo.
- **Si `fsWrite` no persiste**, la solución es: 1) Crear un script `.sh` con un heredoc que escriba el contenido, 2) Ejecutar el script dentro del contenedor con `docker compose exec <servicio> sh /app/ruta/_fix.sh`, 3) Eliminar el script temporal.
- **Alternativa**: usar `docker compose up -d --build` para reconstruir la imagen, que copia los archivos con `COPY . .` del Dockerfile. Pero esto es más lento.
- **Los archivos que ya existían antes de levantar Docker se sincronizan bien.** El problema es solo con archivos nuevos creados después de que el contenedor está corriendo.

### General
- **Ante un error que se repite 2 veces seguidas**, detenerse y replantear el enfoque en lugar de reintentar lo mismo.
- **El shell de `executePwsh` queda atascado en el directorio del último comando.** Usar siempre el parámetro `cwd` explícitamente, nunca `cd`.
- **Para comandos git y otros comandos rápidos** (git status, git add, git commit, git push, git log), usar SIEMPRE `executePwsh`, NO `controlPwshProcess`. Este último es solo para procesos de larga duración (servidores, watchers). Usar `controlPwshProcess` para comandos rápidos deja terminales abiertas innecesariamente.

## Tareas

- [x] 1. Configuración del entorno de desarrollo y herramientas
  - [x] 1.1 Instalar prerequisitos del sistema
    - Verificar e instalar Node.js 22 LTS (usar `nvm install 22 && nvm use 22`)
    - Verificar e instalar Docker Desktop (incluye Docker Compose)
    - Verificar e instalar Git
    - Instalar extensiones de VS Code recomendadas: Biome, Prisma, Tailwind CSS IntelliSense, ESLint, Docker, GitLens
    - Crear archivo `.nvmrc` con contenido `22` en la raíz del proyecto
    - _Requisitos: 15.7, 15.8, 15.10_

  - [x] 1.2 Configurar herramientas globales de desarrollo
    - Instalar pnpm globalmente: `npm install -g pnpm`
    - Instalar Lefthook globalmente: `pnpm add -g lefthook`
    - Verificar versiones: `node -v`, `docker --version`, `git --version`, `pnpm -v`
    - _Requisitos: 15.8_


- [x] 2. Configuración del repositorio GitHub y estrategia GitFlow
  - [x] 2.1 Crear repositorio en GitHub e inicializar Git local
    - Crear un repositorio nuevo en GitHub llamado `coso2-risk-management` (privado)
    - Inicializar el repositorio local:
      ```bash
      mkdir coso2-risk-management && cd coso2-risk-management
      git init
      git remote add origin https://github.com/TU_USUARIO/coso2-risk-management.git
      ```
    - Crear archivo `.gitignore` con exclusiones para Node.js, Docker, variables de entorno (.env), node_modules, dist, .prisma, uploads/
    - Crear archivo `README.md` con descripción del proyecto
    - Hacer el primer commit y push:
      ```bash
      git add .
      git commit -m "chore: inicializar repositorio del proyecto COSO II"
      git branch -M main
      git push -u origin main
      ```
    - _Requisitos: 15.10_

  - [x] 2.2 Configurar estrategia de ramificación GitFlow
    - Crear la rama `develop` a partir de `main`:
      ```bash
      git checkout -b develop
      git push -u origin develop
      ```
    - Documentar en README.md la estrategia de ramas:
      - `main` — código en producción, solo se fusiona desde `release/*`
      - `develop` — rama de integración, aquí se fusionan las features
      - `feature/*` — ramas para cada funcionalidad nueva (ej: `feature/auth-module`)
      - `release/*` — preparación de versiones para producción
      - `hotfix/*` — correcciones urgentes en producción
    - Flujo de trabajo para crear una feature:
      ```bash
      git checkout develop
      git pull origin develop
      git checkout -b feature/nombre-de-la-feature
      # ... trabajar y hacer commits ...
      git add .
      git commit -m "feat: descripción del cambio"
      git push -u origin feature/nombre-de-la-feature
      # Crear Pull Request en GitHub: feature/nombre → develop
      # Después de aprobar el PR, fusionar en GitHub
      # Volver a develop local:
      git checkout develop
      git pull origin develop
      ```
    - Configurar Conventional Commits: los mensajes deben seguir el formato `tipo: descripción` donde tipo es feat, fix, chore, docs, refactor, test, style
    - _Requisitos: 15.10_

  - [x] 2.3 Configurar Lefthook para hooks de pre-commit
    - Crear archivo `lefthook.yml` en la raíz del proyecto con hooks para:
      - Pre-commit: ejecutar Biome check en archivos staged del backend y frontend
      - Commit-msg: validar formato de Conventional Commits
    - Instalar Lefthook en el repositorio: `lefthook install`
    - _Requisitos: 15.8, 15.10_


- [x] 3. Configuración de Docker y Docker Compose
  - [x] 3.1 Crear archivo `docker-compose.yml` con los 4 servicios
    - Servicio `postgres`: imagen `postgres:17-alpine`, puerto 5432, volumen persistente, variables de entorno para usuario, contraseña y base de datos
    - Servicio `redis`: imagen `redis:7-alpine`, puerto 6379, volumen persistente
    - Servicio `backend`: build desde `./backend/Dockerfile`, puerto 3000, depende de postgres y redis, monta volumen para hot-reload, variables de entorno para DATABASE_URL, REDIS_URL, JWT_SECRET, etc.
    - Servicio `frontend`: build desde `./frontend/Dockerfile`, puerto 5173, depende de backend, monta volumen para hot-reload
    - Crear red interna `coso2-network` para comunicación entre contenedores
    - Crear archivo `.env.example` con todas las variables de entorno necesarias (sin valores sensibles reales)
    - _Requisitos: 15.7_

  - [x] 3.2 Crear Dockerfiles para backend y frontend
    - `backend/Dockerfile`: basado en `node:22-alpine`, instalar dependencias con pnpm, copiar código fuente, exponer puerto 3000, comando de inicio con hot-reload (`pnpm dev`)
    - `frontend/Dockerfile`: basado en `node:22-alpine`, instalar dependencias con pnpm, copiar código fuente, exponer puerto 5173, comando de inicio con Vite dev server
    - Crear archivos `.dockerignore` en backend/ y frontend/ para excluir node_modules, dist, .git
    - _Requisitos: 15.7_

  - [x] 3.3 Verificar que el entorno Docker levanta correctamente
    - Ejecutar `docker compose up -d` y verificar que los 4 contenedores están corriendo
    - Verificar conectividad: backend puede conectar a PostgreSQL y Redis
    - Verificar que frontend es accesible en http://localhost:5173
    - Verificar que backend responde en http://localhost:3000
    - Hacer commit:
      ```bash
      git checkout -b feature/docker-setup
      git add .
      git commit -m "chore: configurar Docker Compose con PostgreSQL, Redis, backend y frontend"
      git push -u origin feature/docker-setup
      ```
    - Crear Pull Request en GitHub: `feature/docker-setup` → `develop`, fusionar después de verificar
    - _Requisitos: 15.7_


- [x] 4. Scaffolding del proyecto backend (Express 5 + TypeScript + Prisma 6)
  - [x] 4.1 Inicializar proyecto backend con TypeScript y Express 5
    - Crear directorio `backend/` e inicializar con `pnpm init`
    - Instalar dependencias principales: `express@5`, `typescript`, `tsx`, `@types/node`, `@types/express`
    - Instalar dependencias de seguridad: `helmet`, `cors`, `express-rate-limit`, `bcrypt`, `jsonwebtoken`, `@types/bcrypt`, `@types/jsonwebtoken`
    - Instalar Passport.js y estrategias: `passport`, `passport-local`, `passport-google-oauth20`, `passport-microsoft`, `passport-linkedin-oauth2`, `@types/passport`, `@types/passport-local`, `@types/passport-google-oauth20`
    - Instalar utilidades: `zod`, `uuid`, `@types/uuid`, `dotenv`, `socket.io`, `nodemailer`, `@types/nodemailer`, `multer`, `@types/multer`
    - Instalar Prisma: `prisma` (dev), `@prisma/client`
    - Instalar Redis: `ioredis`, `@types/ioredis`
    - Instalar Biome: `@biomejs/biome` (dev)
    - Instalar Vitest: `vitest` (dev)
    - Crear `tsconfig.json` con target ES2022, module NodeNext, strict mode habilitado, paths aliases (@modules/*, @shared/*, @config/*, @middleware/*)
    - Crear `biome.json` con reglas de linting y formateo
    - Crear scripts en package.json: `dev` (tsx watch), `build` (tsc), `start`, `lint`, `test`, `db:migrate`, `db:seed`, `db:studio`
    - _Requisitos: 15.1, 15.2, 15.4, 15.8_

  - [x] 4.2 Crear estructura de directorios y archivos base del backend
    - Crear la estructura de carpetas según el diseño:
      ```
      backend/src/
      ├── index.ts              # Entry point: Express app + Socket.IO
      ├── config/
      │   ├── env.ts            # Variables de entorno validadas con Zod
      │   ├── cors.ts           # Configuración CORS restrictiva
      │   └── redis.ts          # Cliente Redis singleton
      ├── middleware/
      │   ├── auth.middleware.ts
      │   ├── rbac.middleware.ts
      │   ├── rateLimiter.middleware.ts
      │   ├── validation.middleware.ts
      │   └── auditTrail.middleware.ts
      ├── modules/              # Carpetas vacías por ahora, se llenarán en tareas posteriores
      ├── shared/
      │   ├── dto/response.dto.ts    # ApiResponse<T>, PaginatedResult<T>
      │   ├── errors/appError.ts     # Clase AppError personalizada
      │   └── utils/pagination.ts    # Helper de paginación con cursor
      └── websocket/
          ├── socket.ts         # Configuración Socket.IO server
          └── events.ts         # Constantes de eventos WebSocket
      ```
    - Implementar `index.ts` con Express 5, Helmet.js, CORS, JSON parser, y montaje de rutas bajo `/api/v1/`
    - Implementar `config/env.ts` con validación de variables de entorno usando Zod
    - Implementar `shared/dto/response.dto.ts` con las interfaces ApiResponse<T> y PaginatedResult<T>
    - Implementar `shared/errors/appError.ts` con clase de error personalizada y middleware de manejo de errores global
    - Implementar endpoint de health check: `GET /api/v1/health` que retorne `{ success: true, data: { status: "ok" } }`
    - _Requisitos: 15.1, 15.2, 15.3_

  - [x] 4.3 Inicializar Prisma y crear esquema base de la base de datos
    - Ejecutar `npx prisma init` para generar `prisma/schema.prisma`
    - Configurar el datasource para PostgreSQL con la URL desde variables de entorno
    - Configurar el generator para Prisma Client
    - Habilitar UUIDs como identificadores primarios por defecto
    - Agregar campos comunes a todos los modelos: `id` (UUID), `createdAt`, `updatedAt`, `deletedAt` (nullable, para soft delete)
    - _Requisitos: 15.4, 15.5, 15.6_

  - [x]* 4.4 Escribir test unitario para el health check y el formato de respuesta API
    - Verificar que `GET /api/v1/health` retorna status 200 con formato `{ success: true, data: { status: "ok" }, message: "...", errors: [] }`
    - Verificar que la clase AppError genera respuestas de error con el formato estándar
    - _Requisitos: 15.3, 15.9_


- [x] 5. Scaffolding del proyecto frontend (React 19 + Vite 6 + Tailwind 4 + shadcn/ui)
  - [x] 5.1 Inicializar proyecto frontend con Vite, React 19 y TypeScript
    - Crear proyecto con `pnpm create vite frontend --template react-ts`
    - Instalar Tailwind CSS 4: `pnpm add tailwindcss @tailwindcss/vite`
    - Configurar Tailwind en `vite.config.ts` usando el plugin de Vite
    - Configurar `app.css` con `@import "tailwindcss"` y los colores de marca de Delta Consult:
      - Primario Navy Blue: `#1B3A5C`
      - Acento Gold: `#E8A838`
      - Fondo oscuro: `#0F2440`
    - Instalar y configurar shadcn/ui v2: `pnpm dlx shadcn@latest init`
    - Instalar componentes shadcn/ui esenciales: button, input, card, dialog, table, form, toast, dropdown-menu, sidebar, sheet, avatar, badge, tabs, select, checkbox, separator, tooltip
    - Instalar dependencias adicionales: `react-router-dom` (v7), `zustand`, `axios`, `socket.io-client`, `react-hook-form`, `@hookform/resolvers`, `zod`, `recharts`, `lucide-react`
    - Instalar Biome: `@biomejs/biome` (dev)
    - Crear `biome.json` con reglas de linting y formateo
    - Crear `tsconfig.json` con path aliases (@components/*, @hooks/*, @lib/*, @stores/*, @types/*)
    - _Requisitos: 16.1, 16.2_

  - [x] 5.2 Crear estructura de directorios y componentes base del frontend
    - Crear la estructura de carpetas:
      ```
      frontend/src/
      ├── main.tsx
      ├── App.tsx
      ├── app.css                # Tailwind + tema Delta Consult
      ├── routes/
      │   └── index.tsx          # Configuración de React Router
      ├── components/
      │   ├── ui/                # Componentes shadcn/ui (ya generados)
      │   ├── layout/
      │   │   ├── AppLayout.tsx  # Layout principal con sidebar
      │   │   ├── Sidebar.tsx    # Navegación lateral
      │   │   ├── Header.tsx     # Barra superior con usuario y notificaciones
      │   │   └── ThemeToggle.tsx # Toggle modo oscuro/claro
      │   └── shared/
      │       ├── LoadingSpinner.tsx
      │       ├── DataTable.tsx
      │       └── ErrorMessage.tsx
      ├── hooks/
      │   └── useTheme.ts       # Hook para modo oscuro/claro con persistencia
      ├── lib/
      │   ├── api.ts            # Instancia Axios con interceptores JWT
      │   ├── socket.ts         # Cliente Socket.IO singleton
      │   └── validators.ts     # Esquemas Zod compartidos
      ├── stores/
      │   ├── authStore.ts      # Estado de autenticación (Zustand)
      │   └── notificationStore.ts
      └── types/
          └── index.ts          # Tipos TypeScript compartidos
      ```
    - Implementar `lib/api.ts` con instancia Axios configurada para `http://localhost:3000/api/v1/`, interceptor para agregar token JWT en headers, e interceptor para refresh automático cuando el token expira
    - Implementar `hooks/useTheme.ts` con persistencia en localStorage
    - Copiar los logotipos de Delta Consult a `frontend/public/`: ISOLOGO-DELTA-BLANCO.svg e ISOTIPO-DELTA-NEGRO.svg
    - _Requisitos: 16.1, 16.3, 16.5_

  - [x] 5.3 Implementar layout principal con sidebar, header y tema Delta Consult
    - Implementar `AppLayout.tsx` con sidebar colapsable a la izquierda y área de contenido principal
    - Implementar `Sidebar.tsx` con navegación: Dashboard, Proyectos, Cuestionarios, Riesgos, KRI, Reportes, Usuarios (solo Admin), Configuración
    - Implementar `Header.tsx` con logo de Delta Consult, nombre del usuario, icono de notificaciones con badge de conteo, y ThemeToggle
    - Implementar `ThemeToggle.tsx` para alternar entre modo oscuro y claro
    - Configurar React Router con rutas protegidas (requieren autenticación) y rutas públicas (login, reset password)
    - Implementar página placeholder para cada ruta del sidebar
    - Verificar que el layout es responsivo desde 1024px de ancho
    - Indicador de carga global: mostrar spinner cuando una operación tarda más de 500ms
    - _Requisitos: 16.1, 16.2, 16.3, 16.4, 16.5, 16.6_

- [x] 6. Checkpoint — Verificar infraestructura base
  - Asegurar que todos los tests pasan, preguntar al usuario si surgen dudas.
  - Verificar que `docker compose up` levanta los 4 servicios correctamente
  - Verificar que el backend responde en `GET /api/v1/health`
  - Verificar que el frontend muestra el layout con sidebar y tema Delta Consult
  - Hacer commit y PR:
    ```bash
    git checkout develop && git pull origin develop
    git checkout -b feature/project-scaffolding
    git add . && git commit -m "feat: scaffolding completo de backend y frontend"
    git push -u origin feature/project-scaffolding
    ```
  - Crear PR en GitHub: `feature/project-scaffolding` → `develop`, fusionar


- [x] 7. Esquema de base de datos y migraciones (Prisma)
  - [x] 7.1 Definir modelos Prisma para usuarios, sesiones y autenticación
    - Modelo `User`: id (UUID), email (unique), passwordHash (nullable para OAuth), fullName, avatarUrl, role (enum: ADMIN, GERENTE, SUPERVISOR, AUDITOR, CONSULTOR), isActive, failedLoginAttempts, lockedUntil, createdAt, updatedAt, deletedAt
    - Modelo `Session`: id (UUID), userId (FK), refreshToken (hash), deviceInfo, browserInfo, ipAddress, lastAccessAt, expiresAt, createdAt
    - Modelo `OAuthAccount`: id (UUID), userId (FK), provider (enum: GOOGLE, MICROSOFT, LINKEDIN), providerAccountId, createdAt
    - Modelo `PasswordResetToken`: id (UUID), userId (FK), tokenHash, usedAt, expiresAt, createdAt
    - _Requisitos: 1.1, 1.2, 1.3, 1.4, 1.7, 2.1, 2.6, 3.1, 3.3_

  - [x] 7.2 Definir modelos Prisma para empresas cliente y proyectos
    - Modelo `Client`: id (UUID), businessName, nit, address, sector, contactPerson, phone, email, createdAt, updatedAt, deletedAt
    - Modelo `AuditProject`: id (UUID), clientId (FK), name, evaluationPeriodStart, evaluationPeriodEnd, scope, status (enum: PLANIFICACION, EN_PROGRESO, EN_REVISION, APROBADO, CERRADO), managerId (FK), supervisorId (FK), createdAt, updatedAt, deletedAt
    - Modelo `ProjectAuditor`: projectId (FK), auditorId (FK) — tabla de relación muchos a muchos
    - _Requisitos: 4.1, 4.2, 4.3, 4.4_

  - [x] 7.3 Definir modelos Prisma para cuestionarios COSO II
    - Modelo `QuestionnaireTemplate`: id (UUID), name, formCode (F-6209, F-6210, F-6211), description, isActive, createdAt, updatedAt, deletedAt
    - Modelo `CosoComponent`: id (UUID), name, orderIndex, templateId (FK)
    - Modelo `Factor`: id (UUID), name, optimalScore, influence, orderIndex, componentId (FK)
    - Modelo `MainQuestion`: id (UUID), text, orderIndex, factorId (FK)
    - Modelo `SubQuestion`: id (UUID), text, orderIndex, mainQuestionId (FK)
    - Modelo `QuestionnaireInstance`: id (UUID), projectId (FK), templateId (FK), auditorId (FK), status (enum ApprovalStatus), createdAt, updatedAt
    - Modelo `QuestionResponse`: id (UUID), instanceId (FK), mainQuestionId (FK), designAnswer (enum: SI, NO, NA, nullable), complianceScore (Int 0-5, nullable), workPaperRef, doneBy, createdAt, updatedAt
    - Modelo `SubQuestionCheck`: id (UUID), responseId (FK), subQuestionId (FK), isChecked (Boolean)
    - _Requisitos: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.8, 5.9_

  - [x] 7.4 Definir modelos Prisma para riesgos, KRI y motor experto
    - Modelo `Risk`: id (UUID), projectId (FK), description, componentId (FK), probability (1-5), impact (1-5), riskLevel (enum: BAJO, MEDIO, ALTO, CRITICO), category, responsibleUserId (FK), status, createdAt, updatedAt, deletedAt
    - Modelo `MitigationPlan`: id (UUID), riskId (FK), proposedActions, responsibleUserId (FK), deadline, expectedResidualRisk, followUpStatus, createdAt, updatedAt
    - Modelo `KRI`: id (UUID), projectId (FK), name, description, formula, unit, componentId (FK), frequency, greenMax (Float), yellowMax (Float), isActive, createdAt, updatedAt, deletedAt
    - Modelo `KRIHistory`: id (UUID), kriId (FK), value (Float), status (enum: GREEN, YELLOW, RED), calculatedAt
    - Modelo `MembershipFunctionConfig`: id (UUID), factorId (FK), name, type (triangular/trapezoidal), parameters (Json), createdAt, updatedAt
    - Modelo `FuzzyRule`: id (UUID), componentId (FK), antecedents (Json), consequent (Json), weight (Float), isActive, createdAt, updatedAt
    - Modelo `ExpertDiagnosis`: id (UUID), instanceId (FK), factorResults (Json), componentResults (Json), overallAssessment, recommendations (Json), createdAt
    - _Requisitos: 7.1, 7.2, 7.3, 7.5, 7.6, 8.1, 8.2, 8.3, 8.6, 9.1, 9.6_

  - [x] 7.5 Definir modelos Prisma para notificaciones, archivos, pista de auditoría y respaldos
    - Modelo `Notification`: id (UUID), userId (FK), type, title, message, isRead, metadata (Json), createdAt
    - Modelo `NotificationPreference`: id (UUID), userId (FK), eventType, inAppEnabled, emailEnabled
    - Modelo `FileRecord`: id (UUID), entityType, entityId, originalName, storedName, mimeType, sizeBytes, storagePath, uploadedById (FK), createdAt, deletedAt
    - Modelo `AuditLog`: id (UUID), userId, action (enum), entityType, entityId, previousValues (Json), newValues (Json), ipAddress, metadata (Json), createdAt — SIN updatedAt ni deletedAt (inmutable)
    - Modelo `WorkflowTransition`: id (UUID), instanceId (FK), fromStatus, toStatus, userId (FK), comment, createdAt
    - Modelo `BackupRecord`: id (UUID), type (manual/automatic), filePath, sizeBytes, status, createdById (FK), createdAt
    - _Requisitos: 11.1, 11.6, 12.1, 13.1, 13.3, 14.1, 14.2, 14.3, 14.5, 14.6_

  - [x] 7.6 Ejecutar migración inicial y crear datos semilla (seed)
    - Ejecutar `npx prisma migrate dev --name init` para crear la migración inicial
    - Crear `prisma/seed.ts` con datos semilla:
      - Usuario Admin por defecto (email: admin@deltaconsult.bo, contraseña temporal)
      - Los 5 roles del sistema
      - Plantillas de cuestionarios F-6209, F-6210, F-6211 con sus componentes COSO, factores, preguntas principales y sub-preguntas según el Manual de Control Gubernamental
      - Funciones de membresía difusa por defecto (Deficiente, Aceptable, Satisfactorio) con parámetros triangulares iniciales
      - Reglas de inferencia difusa iniciales para cada componente COSO
    - Ejecutar `npx prisma db seed` para poblar la base de datos
    - Verificar datos con `npx prisma studio`
    - Hacer commit:
      ```bash
      git checkout develop && git pull origin develop
      git checkout -b feature/database-schema
      git add . && git commit -m "feat: esquema de base de datos completo con migraciones y seed"
      git push -u origin feature/database-schema
      ```
    - Crear PR en GitHub: `feature/database-schema` → `develop`, fusionar
    - _Requisitos: 5.1, 5.2, 8.2, 8.6, 15.4, 15.5, 15.6_


- [x] 8. Módulo de Autenticación (backend + frontend)
  - [x] 8.1 Implementar servicio de autenticación con JWT y bcrypt
    - Crear `backend/src/modules/auth/auth.service.ts` con los métodos: login, refreshToken, logout, logoutAllSessions
    - Implementar generación de JWT (access token 15 min, refresh token 7 días) usando `jsonwebtoken`
    - Implementar hash de contraseñas con bcrypt (factor de costo 12)
    - Implementar lógica de bloqueo de cuenta: tras 5 intentos fallidos consecutivos, bloquear por 15 minutos
    - Implementar almacenamiento de sesiones en la tabla Session (dispositivo, navegador, IP, fecha de acceso)
    - _Requisitos: 1.1, 1.5, 1.6, 1.7_

  - [x] 8.2 Implementar estrategias Passport.js para OAuth
    - Crear `backend/src/modules/auth/strategies/local.strategy.ts` — autenticación por email/contraseña
    - Crear `backend/src/modules/auth/strategies/google.strategy.ts` — OAuth con Google
    - Crear `backend/src/modules/auth/strategies/microsoft.strategy.ts` — OAuth con Microsoft/Azure AD
    - Crear `backend/src/modules/auth/strategies/linkedin.strategy.ts` — OAuth con LinkedIn
    - Implementar lógica de vinculación: si el email OAuth ya existe como usuario pre-registrado, vincular automáticamente; si no existe, rechazar (no hay auto-registro)
    - _Requisitos: 1.2, 1.3, 1.4, 3.5_

  - [x] 8.3 Implementar middleware de autenticación y autorización
    - Crear `backend/src/middleware/auth.middleware.ts` — verificar JWT en cada request, extraer userId y role
    - Crear `backend/src/middleware/rbac.middleware.ts` — verificar que el rol del usuario tiene permiso para el endpoint solicitado
    - Crear `backend/src/middleware/rateLimiter.middleware.ts` — rate limiting de 100 req/min por IP en endpoints `/api/v1/auth/*`
    - Configurar Helmet.js con cabeceras de seguridad HTTP
    - Configurar CORS restrictivo (solo permitir origen del frontend)
    - _Requisitos: 1.8, 1.9, 3.7_

  - [x] 8.4 Implementar DTOs, rutas y controlador de autenticación
    - Crear `backend/src/modules/auth/auth.dto.ts` con esquemas Zod: LoginDto, RefreshTokenDto, ResetPasswordRequestDto, ResetPasswordDto, ChangePasswordDto
    - Crear `backend/src/modules/auth/auth.controller.ts` con handlers para todos los endpoints de autenticación
    - Crear `backend/src/modules/auth/auth.routes.ts` con las rutas: POST /login, POST /refresh, POST /logout, POST /forgot-password, POST /reset-password, PUT /change-password, GET /sessions, DELETE /sessions/:id, DELETE /sessions, rutas OAuth (Google, Microsoft, LinkedIn con callbacks)
    - Crear `backend/src/modules/auth/auth.repository.ts` con queries Prisma para usuarios, sesiones, tokens de reset
    - Montar las rutas en el router principal bajo `/api/v1/auth`
    - _Requisitos: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 2.6, 2.7, 15.2, 15.3_

  - [x] 8.5 Implementar recuperación de contraseña y gestión de sesiones
    - Implementar `resetPasswordRequest`: generar token seguro, almacenar hash en BD, enviar correo con enlace (expiración 1 hora)
    - Implementar `resetPassword`: validar token (no usado, no expirado), establecer nueva contraseña con validación de complejidad (mín 8 chars, mayúscula, minúscula, número, carácter especial)
    - Implementar `changePassword`: verificar contraseña actual antes de aceptar la nueva
    - Implementar listado de sesiones activas del usuario (dispositivo, navegador, IP, última actividad)
    - Implementar cierre remoto de sesión individual y cierre de todas las sesiones excepto la actual
    - Registrar todos estos eventos en la Pista de Auditoría
    - _Requisitos: 2.1, 2.2, 2.3, 2.4, 2.6, 2.7, 2.8_

  - [ ]* 8.6 Escribir tests unitarios para el servicio de autenticación
    - Test: login exitoso retorna TokenPair con access y refresh token
    - Test: login con credenciales inválidas incrementa failedLoginAttempts
    - Test: cuenta se bloquea después de 5 intentos fallidos
    - Test: refresh token genera nuevo access token válido
    - Test: contraseña se hashea con bcrypt factor 12
    - Test: validación de complejidad de contraseña rechaza contraseñas débiles
    - Test: token de reset expira después de 1 hora
    - Test: token de reset de un solo uso no puede reutilizarse
    - _Requisitos: 1.1, 1.5, 1.6, 1.7, 2.1, 2.2, 2.3, 15.9_

  - [x] 8.7 Implementar página de login en el frontend
    - Crear `frontend/src/pages/auth/LoginPage.tsx` con formulario de email y contraseña usando React Hook Form + Zod
    - Implementar botones de OAuth: "Iniciar sesión con Google", "Iniciar sesión con Microsoft", "Iniciar sesión con LinkedIn"
    - Implementar enlace "¿Olvidaste tu contraseña?" que lleva a la página de recuperación
    - Crear `frontend/src/pages/auth/ForgotPasswordPage.tsx` — formulario para solicitar restablecimiento
    - Crear `frontend/src/pages/auth/ResetPasswordPage.tsx` — formulario para establecer nueva contraseña (con validación de complejidad en tiempo real)
    - Implementar `frontend/src/stores/authStore.ts` con Zustand: estado de autenticación, login, logout, refreshToken, usuario actual
    - Implementar interceptor en `lib/api.ts` para refresh automático del token cuando recibe 401
    - Implementar redirección automática: si no autenticado → login; si autenticado → dashboard
    - Aplicar colores de marca Delta Consult y logo en la página de login
    - Mensajes de error en español (ej: "Credenciales inválidas", "Cuenta bloqueada temporalmente")
    - _Requisitos: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 16.2, 16.5, 16.7_

  - [x] 8.8 Implementar página de perfil y gestión de sesiones en el frontend
    - Crear `frontend/src/pages/profile/ProfilePage.tsx` con formulario para editar nombre, avatar y preferencias de notificación
    - Implementar sección de cambio de contraseña (requiere contraseña actual)
    - Implementar sección de sesiones activas con tabla mostrando dispositivo, navegador, IP, última actividad y botón para cerrar sesión remota
    - Botón "Cerrar todas las demás sesiones"
    - _Requisitos: 2.4, 2.5, 2.6, 2.7, 3.10_


- [x] 9. Módulo de Gestión de Usuarios (backend + frontend)
  - [x] 9.1 Implementar servicio, repositorio y controlador de usuarios
    - Crear `backend/src/modules/users/user.service.ts` con métodos: create, update, deactivate (soft delete + revocar tokens), findById, findAll (paginación cursor), updateRole, updateProfile
    - Crear `backend/src/modules/users/user.repository.ts` con queries Prisma, filtros por rol/estado/nombre, paginación con cursor
    - Crear `backend/src/modules/users/user.dto.ts` con esquemas Zod: CreateUserDto (nombre, email, rol, estado), UpdateUserDto, UpdateProfileDto, UpdateRoleDto
    - Crear `backend/src/modules/users/user.controller.ts` con handlers para todos los endpoints de usuarios
    - Crear `backend/src/modules/users/user.routes.ts`: GET /users, POST /users, GET /users/:id, PUT /users/:id, PATCH /users/:id/role, DELETE /users/:id, GET /users/me, PUT /users/me
    - Al crear usuario con contraseña: enviar correo de bienvenida con enlace de activación (expiración 24h)
    - Al crear usuario OAuth: pre-registrar email autorizado para vinculación automática
    - Al desactivar usuario: soft delete + revocar todos los refresh tokens activos
    - Al cambiar rol: registrar en Pista de Auditoría (rol anterior, rol nuevo, admin que hizo el cambio)
    - Montar rutas bajo `/api/v1/users`
    - _Requisitos: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10_

  - [ ]* 9.2 Escribir tests unitarios para el servicio de usuarios
    - Test: crear usuario genera UUID y envía correo de bienvenida
    - Test: desactivar usuario hace soft delete y revoca tokens
    - Test: cambiar rol registra en pista de auditoría
    - Test: usuario con rol insuficiente recibe HTTP 403
    - Test: paginación con cursor retorna máximo 25 registros
    - _Requisitos: 3.3, 3.6, 3.7, 3.9, 15.9_

  - [x] 9.3 Implementar panel de administración de usuarios en el frontend
    - Crear `frontend/src/pages/admin/UsersPage.tsx` con tabla paginada de usuarios (DataTable con shadcn/ui)
    - Columnas: nombre, email, rol, estado (activo/inactivo), fecha de creación, acciones
    - Implementar diálogo modal para crear nuevo usuario (formulario con nombre, email, rol, tipo de autenticación)
    - Implementar diálogo modal para editar usuario (nombre, email, rol, estado)
    - Implementar botón de desactivar usuario con confirmación
    - Implementar cambio de rol con dropdown y confirmación
    - Implementar búsqueda y filtros por rol y estado
    - Solo visible para usuarios con rol Admin
    - _Requisitos: 3.2, 3.3, 3.4, 3.5, 3.6, 3.9, 3.10, 16.1_

- [ ] 10. Checkpoint — Verificar autenticación y gestión de usuarios
  - Asegurar que todos los tests pasan, preguntar al usuario si surgen dudas.
  - Verificar flujo completo: login → dashboard → gestión de usuarios → logout
  - Verificar que OAuth redirige correctamente (Google, Microsoft, LinkedIn)
  - Verificar que el bloqueo de cuenta funciona tras 5 intentos fallidos
  - Verificar que la recuperación de contraseña envía correo y permite restablecer
  - Hacer commit y PR:
    ```bash
    git checkout develop && git pull origin develop
    git checkout -b feature/auth-users
    git add . && git commit -m "feat: módulos de autenticación y gestión de usuarios completos"
    git push -u origin feature/auth-users
    ```
  - Crear PR en GitHub: `feature/auth-users` → `develop`, fusionar


- [x] 11. Módulo de Empresas Cliente y Proyectos de Auditoría (backend + frontend)
  - [x] 11.1 Implementar servicio, repositorio y controlador de empresas cliente
    - Crear `backend/src/modules/projects/client.service.ts` con métodos: createClient, updateClient, deleteClient (impedir si tiene proyectos asociados), findClients (paginación cursor, máx 25 por página)
    - Crear `backend/src/modules/projects/client.repository.ts` con queries Prisma
    - Crear `backend/src/modules/projects/client.dto.ts` con esquemas Zod: CreateClientDto (razón social, NIT, dirección, sector, contacto, teléfono, email), UpdateClientDto
    - Crear `backend/src/modules/projects/client.controller.ts` y `client.routes.ts`
    - Montar rutas bajo `/api/v1/clients`
    - _Requisitos: 4.1, 4.5, 4.6_

  - [x] 11.2 Implementar servicio, repositorio y controlador de proyectos de auditoría
    - Crear `backend/src/modules/projects/project.service.ts` con métodos: createProject, updateProject, changeProjectStatus, assignTeam, findProjects (paginación cursor)
    - Implementar máquina de estados para transiciones de proyecto: PLANIFICACION → EN_PROGRESO → EN_REVISION → APROBADO → CERRADO
    - Registrar cada transición de estado en la Pista de Auditoría (fecha, hora, usuario)
    - Crear `backend/src/modules/projects/project.dto.ts` con esquemas Zod: CreateProjectDto (clientId, nombre, período, alcance, equipo), UpdateProjectDto, AssignTeamDto, ChangeStatusDto
    - Crear `backend/src/modules/projects/project.controller.ts` y `project.routes.ts`
    - Montar rutas bajo `/api/v1/projects`
    - _Requisitos: 4.2, 4.3, 4.4, 4.5_

  - [ ]* 11.3 Escribir tests unitarios para empresas cliente y proyectos
    - Test: eliminar empresa con proyectos asociados retorna error
    - Test: transición de estado de proyecto se registra en pista de auditoría
    - Test: paginación con cursor retorna máximo 25 registros
    - Test: asignar equipo vincula auditores y supervisor al proyecto
    - _Requisitos: 4.3, 4.4, 4.5, 4.6, 15.9_

  - [x] 11.4 Implementar páginas de empresas cliente y proyectos en el frontend
    - Crear `frontend/src/pages/clients/ClientsPage.tsx` con tabla paginada de empresas cliente
    - Implementar formulario modal para crear/editar empresa (razón social, NIT, dirección, sector, contacto, teléfono, email)
    - Crear `frontend/src/pages/projects/ProjectsPage.tsx` con tabla paginada de proyectos de auditoría
    - Implementar formulario modal para crear/editar proyecto (empresa, nombre, período, alcance)
    - Implementar asignación de equipo: seleccionar gerente, supervisor y auditores desde lista de usuarios
    - Implementar visualización y cambio de estado del proyecto con indicador visual (badge de color)
    - Implementar vista de detalle del proyecto con pestañas: Información General, Equipo, Cuestionarios, Riesgos, KRI
    - Implementar protección de rutas: solo Gerente puede crear/editar empresas y proyectos
    - _Requisitos: 4.1, 4.2, 4.3, 4.4, 16.1, 16.7_


- [ ] 12. Motor de Cuestionarios COSO II (backend + frontend)
  - [ ] 12.1 Implementar servicio de plantillas de cuestionarios (Admin)
    - Crear `backend/src/modules/questionnaires/questionnaire.service.ts` con métodos de configuración: createTemplate, updateTemplate, addFactor, addQuestion, addSubQuestion, reorderQuestions
    - Implementar configuración de Calificación_Óptima e Influencia por Factor
    - Implementar la estructura jerárquica: Formulario → Componente_COSO → Factor → Pregunta_Principal → Sub_Pregunta
    - Crear `backend/src/modules/questionnaires/questionnaire.repository.ts` con queries Prisma incluyendo relaciones anidadas
    - Crear `backend/src/modules/questionnaires/questionnaire.dto.ts` con esquemas Zod para todas las operaciones
    - _Requisitos: 5.1, 5.2, 5.3, 5.9, 5.10_

  - [ ] 12.2 Implementar servicio de instancias de cuestionarios (Auditor)
    - Implementar métodos: createInstance (crea instancia a partir de plantilla para un proyecto), saveResponse, saveDraft, submitForReview
    - Implementar registro de respuestas: Diseño (SI/NO/N/A) y Cumplimiento (calificación 0-5, referencia a papel de trabajo, hecho por)
    - Implementar marcado de sub-preguntas como verificadas (checkbox independiente)
    - Implementar guardado parcial (borrador) con persistencia del estado actual
    - Validar que calificación de cumplimiento sea entero entre 0 y 5
    - _Requisitos: 5.4, 5.5, 5.7, 5.8_

  - [ ] 12.3 Implementar cálculos automáticos de calificaciones
    - Implementar `calculateFactorScore`: sumar calificaciones obtenidas por Factor, calcular Calificación_Proporcional = (Obtenida × Influencia) / Óptima
    - Implementar `calculateComponentScore`: agregar calificaciones proporcionales de todos los Factores del Componente
    - Los cálculos deben ejecutarse automáticamente al guardar respuestas
    - _Requisitos: 5.6_

  - [ ] 12.4 Implementar serialización y deserialización de cuestionarios
    - Crear `backend/src/modules/questionnaires/questionnaire.serializer.ts`
    - Implementar `serialize`: convertir instancia completa (formulario, factores, preguntas, sub-preguntas, respuestas, calificaciones) a JSON
    - Implementar `deserialize`: reconstruir estructura jerárquica desde JSON
    - Implementar `prettyPrint`: formatear JSON para exportación y respaldo
    - Garantizar propiedad round-trip: deserialize(serialize(x)) === x
    - _Requisitos: 6.1, 6.2, 6.3, 6.4_

  - [ ]* 12.5 Escribir test de propiedad para round-trip de serialización de cuestionarios
    - **Propiedad 1: Consistencia de ida y vuelta (round-trip)**
    - Generar cuestionarios válidos aleatorios con estructura jerárquica completa
    - Verificar que deserializar(serializar(cuestionario)) produce un JSON equivalente al original
    - **Valida: Requisitos 6.4**

  - [ ]* 12.6 Escribir tests unitarios para cálculos de calificaciones
    - Test: calificación proporcional = (obtenida × influencia) / óptima
    - Test: calificación de componente agrega correctamente los factores
    - Test: calificación de cumplimiento rechaza valores fuera de rango 0-5
    - Test: guardado parcial preserva respuestas existentes
    - **Valida: Requisitos 5.6, 5.7, 5.8**

  - [ ] 12.5 Crear controlador y rutas de cuestionarios
    - Crear `backend/src/modules/questionnaires/questionnaire.controller.ts` con handlers para todos los endpoints
    - Crear `backend/src/modules/questionnaires/questionnaire.routes.ts`
    - Rutas de plantillas (Admin): GET/POST/PUT /questionnaire-templates, POST /factors, POST /questions
    - Rutas de instancias (Auditor): POST /projects/:pid/questionnaires, GET /questionnaires/:id, PUT /questionnaires/:id/responses, POST /questionnaires/:id/draft
    - Rutas de consulta: GET /questionnaires/:id/scores, GET /questionnaires/:id/export
    - Montar bajo `/api/v1/`
    - _Requisitos: 5.1-5.10, 6.1-6.4, 15.3_

  - [ ] 12.6 Implementar interfaz de cuestionarios en el frontend
    - Crear `frontend/src/pages/questionnaires/QuestionnaireListPage.tsx` — lista de instancias de cuestionarios del proyecto
    - Crear `frontend/src/pages/questionnaires/QuestionnaireFillPage.tsx` — formulario dinámico para llenar cuestionarios
    - Implementar renderizado dinámico de la estructura jerárquica: pestañas por Componente COSO → acordeones por Factor → tabla de preguntas con columnas Diseño y Cumplimiento
    - Implementar columna Diseño: radio buttons SI/NO/N/A por cada Pregunta_Principal
    - Implementar columna Cumplimiento: input numérico (0-5), campo de referencia a papel de trabajo, campo "hecho por"
    - Implementar sub-preguntas como checkboxes colapsables debajo de cada pregunta principal
    - Implementar botón "Guardar borrador" que persiste el estado actual sin validación completa
    - Implementar botón "Enviar para revisión" que valida completitud y cambia estado
    - Mostrar calificaciones calculadas en tiempo real: por Factor (obtenida, óptima, proporcional) y por Componente
    - Implementar barra de progreso indicando porcentaje de preguntas respondidas
    - _Requisitos: 5.1, 5.2, 5.4, 5.5, 5.6, 5.7, 5.8, 16.1, 16.6, 16.7_

  - [ ] 12.7 Implementar interfaz de administración de plantillas de cuestionarios
    - Crear `frontend/src/pages/admin/QuestionnaireTemplatesPage.tsx` — CRUD de plantillas (solo Admin)
    - Implementar editor de estructura jerárquica: agregar/editar/reordenar componentes, factores, preguntas y sub-preguntas
    - Implementar configuración de Calificación_Óptima e Influencia por Factor
    - Implementar drag-and-drop para reordenar preguntas dentro de un factor
    - _Requisitos: 5.3, 5.9, 5.10_

- [ ] 13. Checkpoint — Verificar cuestionarios COSO II
  - Asegurar que todos los tests pasan, preguntar al usuario si surgen dudas.
  - Verificar flujo completo: crear plantilla → crear instancia en proyecto → llenar cuestionario → guardar borrador → enviar para revisión
  - Verificar cálculos automáticos de calificaciones por Factor y Componente
  - Verificar serialización/deserialización round-trip
  - Hacer commit y PR:
    ```bash
    git checkout develop && git pull origin develop
    git checkout -b feature/questionnaire-engine
    git add . && git commit -m "feat: motor de cuestionarios COSO II completo con cálculos y serialización"
    git push -u origin feature/questionnaire-engine
    ```
  - Crear PR en GitHub: `feature/questionnaire-engine` → `develop`, fusionar


- [ ] 14. Módulo de Evaluación de Riesgos (backend + frontend)
  - [ ] 14.1 Implementar servicio, repositorio y controlador de riesgos
    - Crear `backend/src/modules/risks/risk.service.ts` con métodos: create, update, calculateRiskLevel, createMitigationPlan, getHeatmapData, getRiskHistory
    - Implementar cálculo automático: nivel = Probabilidad × Impacto → clasificar en BAJO (1-4), MEDIO (5-9), ALTO (10-16), CRITICO (17-25)
    - Implementar alerta automática cuando un riesgo alcanza nivel CRITICO: notificar a Supervisor y Gerente del proyecto
    - Implementar registro histórico de cambios de estado de riesgos
    - Crear `backend/src/modules/risks/risk.dto.ts` con esquemas Zod: CreateRiskDto (descripción, componenteId, probabilidad 1-5, impacto 1-5, categoría, responsable, estado), UpdateRiskDto, CreateMitigationDto
    - Crear `backend/src/modules/risks/risk.controller.ts` y `risk.routes.ts`
    - Montar rutas bajo `/api/v1/projects/:pid/risks` y `/api/v1/risks/:id`
    - _Requisitos: 7.1, 7.2, 7.3, 7.5, 7.6, 7.7_

  - [ ]* 14.2 Escribir tests unitarios para cálculo de nivel de riesgo
    - Test: probabilidad 1 × impacto 1 = nivel BAJO
    - Test: probabilidad 3 × impacto 3 = 9 → nivel MEDIO
    - Test: probabilidad 4 × impacto 4 = 16 → nivel ALTO
    - Test: probabilidad 5 × impacto 5 = 25 → nivel CRITICO
    - Test: riesgo CRITICO genera alerta a Supervisor y Gerente
    - **Valida: Requisitos 7.3, 7.7**

  - [ ] 14.3 Implementar páginas de riesgos en el frontend
    - Crear `frontend/src/pages/risks/RiskListPage.tsx` — tabla de riesgos del proyecto con filtros por componente COSO y nivel
    - Implementar formulario modal para registrar/editar riesgo (descripción, componente, probabilidad, impacto, categoría, responsable)
    - Mostrar nivel de riesgo calculado con badge de color (verde/amarillo/naranja/rojo)
    - Crear `frontend/src/pages/risks/RiskHeatmapPage.tsx` — Mapa de Calor visual 5×5
    - Implementar Mapa de Calor interactivo con colores: verde (Bajo), amarillo (Medio), naranja (Alto), rojo (Crítico)
    - Implementar filtros por Componente_COSO y nivel de riesgo en el mapa de calor
    - Implementar formulario de plan de mitigación (acciones, responsable, fecha límite, riesgo residual, estado)
    - Implementar vista de historial de cambios del riesgo
    - _Requisitos: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 16.1_


- [ ] 15. Motor Experto con Lógica Difusa (backend + frontend)
  - [ ] 15.1 Implementar funciones de membresía difusa
    - Crear `backend/src/modules/expert-engine/fuzzy/membership.ts`
    - Implementar función de membresía triangular: dados parámetros [a, b, c], calcular grado de pertenencia para un valor x
    - Implementar función de membresía trapezoidal: dados parámetros [a, b, c, d], calcular grado de pertenencia para un valor x
    - Implementar fuzzificación: dado un valor crisp y un conjunto de funciones de membresía, retornar los grados de pertenencia a cada conjunto difuso (Deficiente, Aceptable, Satisfactorio)
    - Los conjuntos difusos por defecto: Deficiente [0, 0.4), Aceptable [0.4, 0.7), Satisfactorio [0.7, 1.0]
    - _Requisitos: 8.1, 8.2_

  - [ ] 15.2 Implementar motor de inferencia difusa
    - Crear `backend/src/modules/expert-engine/fuzzy/inference.ts`
    - Implementar evaluación de reglas tipo Mamdani: "SI Factor_X es Deficiente Y Factor_Y es Aceptable ENTONCES Componente es Medio"
    - Implementar operadores difusos: AND (mínimo), OR (máximo)
    - Implementar agregación de resultados de múltiples reglas
    - Implementar pesos de reglas [0, 1] para ponderar la importancia de cada regla
    - Las reglas se cargan desde la base de datos (tabla FuzzyRule), no están hardcodeadas
    - _Requisitos: 8.3_

  - [ ] 15.3 Implementar defuzzificación y generación de diagnósticos
    - Crear `backend/src/modules/expert-engine/fuzzy/defuzzifier.ts`
    - Implementar método del centroide para defuzzificación
    - Crear `backend/src/modules/expert-engine/expert.service.ts` con método `evaluate`:
      1. Obtener calificaciones proporcionales de cada Factor del cuestionario
      2. Normalizar valores al rango [0, 1]
      3. Fuzzificar cada valor usando las funciones de membresía configuradas
      4. Aplicar reglas de inferencia para obtener resultado difuso por Componente
      5. Defuzzificar para obtener valor crisp por Componente
      6. Clasificar cada Factor y Componente (DEFICIENTE, ACEPTABLE, SATISFACTORIO)
    - Generar objeto ExpertDiagnosis con resultados por Factor y por Componente
    - Registrar diagnóstico en Pista de Auditoría (parámetros de entrada, reglas aplicadas, resultado)
    - _Requisitos: 8.4, 8.8_

  - [ ] 15.4 Implementar generación de recomendaciones y alertas tempranas
    - Crear `backend/src/modules/expert-engine/recommendations.ts`
    - Generar recomendaciones textuales priorizadas por impacto para cada Factor con clasificación Deficiente o Aceptable
    - Las recomendaciones se asocian a cada Factor y se ordenan por severidad
    - Implementar alerta temprana: cuando un Componente_COSO cae en zona Deficiente, notificar a Supervisor y Gerente
    - _Requisitos: 8.5, 8.7_

  - [ ] 15.5 Implementar configuración de funciones de membresía y reglas (Admin)
    - Crear `backend/src/modules/expert-engine/expert.controller.ts` y `expert.routes.ts`
    - Endpoints para configurar funciones de membresía por Factor: GET/PUT `/expert/membership-functions/:factorId`
    - Endpoints para configurar reglas de inferencia por Componente: GET/PUT `/expert/rules/:componentId`
    - Endpoint para ejecutar evaluación: POST `/questionnaires/:id/evaluate`
    - Endpoint para obtener diagnóstico: GET `/questionnaires/:id/diagnosis`
    - Montar rutas bajo `/api/v1/`
    - _Requisitos: 8.6_

  - [ ]* 15.6 Escribir tests unitarios para funciones de membresía difusa
    - Test: función triangular [0, 0.4, 0.7] retorna grado 1.0 para valor 0.4
    - Test: función triangular retorna grado 0.0 para valores fuera del rango
    - Test: función trapezoidal [0, 0.1, 0.3, 0.4] retorna grado 1.0 para valores entre 0.1 y 0.3
    - Test: fuzzificación de valor 0.5 retorna grados correctos en Deficiente, Aceptable, Satisfactorio
    - **Valida: Requisitos 8.1, 8.2**

  - [ ]* 15.7 Escribir tests unitarios para motor de inferencia y defuzzificación
    - Test: regla "SI Deficiente Y Deficiente ENTONCES Deficiente" se evalúa correctamente
    - Test: defuzzificación por centroide produce valor numérico en rango esperado
    - Test: evaluación completa de cuestionario genera diagnóstico con clasificaciones por Factor y Componente
    - Test: Factor Deficiente genera recomendación asociada
    - **Valida: Requisitos 8.3, 8.4, 8.5**

  - [ ] 15.8 Implementar interfaz del motor experto en el frontend
    - Crear `frontend/src/pages/expert/DiagnosisPage.tsx` — visualización del diagnóstico de un cuestionario
    - Mostrar tabla de resultados por Factor: valor crisp, grados de membresía (Deficiente, Aceptable, Satisfactorio), clasificación con color
    - Mostrar tabla de resultados por Componente COSO con clasificación
    - Mostrar lista de recomendaciones priorizadas por impacto
    - Implementar botón "Ejecutar evaluación difusa" que dispara POST `/questionnaires/:id/evaluate`
    - Crear `frontend/src/pages/admin/ExpertConfigPage.tsx` — configuración de funciones de membresía y reglas (solo Admin)
    - Implementar editor visual de funciones de membresía: gráfico interactivo mostrando las curvas triangulares/trapezoidales con sliders para ajustar parámetros
    - Implementar editor de reglas de inferencia: tabla con antecedentes, consecuente y peso
    - _Requisitos: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 16.1_

- [ ] 16. Checkpoint — Verificar riesgos y motor experto
  - Asegurar que todos los tests pasan, preguntar al usuario si surgen dudas.
  - Verificar flujo: registrar riesgo → ver en mapa de calor → riesgo crítico genera alerta
  - Verificar flujo: completar cuestionario → ejecutar evaluación difusa → ver diagnóstico y recomendaciones
  - Verificar que la configuración de funciones de membresía y reglas funciona desde el panel Admin
  - Hacer commit y PR:
    ```bash
    git checkout develop && git pull origin develop
    git checkout -b feature/risks-expert-engine
    git add . && git commit -m "feat: módulos de riesgos y motor experto con lógica difusa"
    git push -u origin feature/risks-expert-engine
    ```
  - Crear PR en GitHub: `feature/risks-expert-engine` → `develop`, fusionar


- [ ] 17. Módulo KRI — Indicadores Clave de Riesgo (backend + frontend)
  - [ ] 17.1 Implementar servicio, repositorio y controlador de KRI
    - Crear `backend/src/modules/kri/kri.service.ts` con métodos: create, update, updateThresholds, calculate, recalculateAll, getHistory, getTrend
    - Crear `backend/src/modules/kri/kri.calculator.ts` — motor de cálculo de KRI según fórmula configurada y datos del sistema
    - Implementar lógica de umbrales: comparar valor calculado con greenMax y yellowMax para determinar estado (GREEN, YELLOW, RED)
    - Implementar detección de cruce de umbral: comparar estado actual con estado anterior
    - Al cruzar a zona amarilla o roja: emitir evento WebSocket `kri:alert` a usuarios suscritos al proyecto
    - Al cruzar a zona roja: enviar correo electrónico a Gerente y Supervisor del proyecto
    - Almacenar cada valor calculado en tabla KRIHistory con marca de tiempo
    - Invalidar caché Redis del KRI cuando se recalcula
    - Implementar modificación de umbrales con registro en Pista de Auditoría
    - Crear `backend/src/modules/kri/kri.dto.ts`, `kri.controller.ts`, `kri.routes.ts`
    - Montar rutas bajo `/api/v1/projects/:pid/kris` y `/api/v1/kris/:id`
    - _Requisitos: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.8, 17.1, 17.2_

  - [ ]* 17.2 Escribir tests unitarios para cálculo y umbrales de KRI
    - Test: valor dentro de greenMax → estado GREEN
    - Test: valor entre greenMax y yellowMax → estado YELLOW
    - Test: valor por encima de yellowMax → estado RED
    - Test: cruce de GREEN a RED genera alerta WebSocket y correo
    - Test: modificación de umbrales se registra en pista de auditoría
    - Test: recálculo invalida caché Redis
    - **Valida: Requisitos 9.2, 9.3, 9.4, 9.5, 9.8**

  - [ ] 17.3 Implementar páginas de KRI en el frontend
    - Crear `frontend/src/pages/kri/KRIListPage.tsx` — lista de KRIs del proyecto con semáforo visual (verde/amarillo/rojo) y valor actual
    - Implementar formulario modal para crear/editar KRI (nombre, descripción, fórmula, unidad, componente COSO, frecuencia, umbrales verde/amarillo/rojo)
    - Crear `frontend/src/pages/kri/KRIDetailPage.tsx` — detalle de un KRI con:
      - Valor actual con semáforo grande
      - Gráfico de tendencia histórica (líneas con Recharts) con líneas de referencia para cada umbral
      - Tabla de historial de valores con marca de tiempo
    - Implementar edición de umbrales con confirmación (solo Admin)
    - Implementar indicación de alerta persistente para KRIs en zona roja
    - Suscribirse a eventos WebSocket `kri:alert` para actualizar en tiempo real
    - _Requisitos: 9.1, 9.3, 9.6, 9.7, 9.9, 16.1_


- [ ] 18. Módulo Dashboard Ejecutivo (backend + frontend)
  - [ ] 18.1 Implementar endpoints del dashboard en el backend
    - Crear `backend/src/modules/dashboard/dashboard.service.ts` con métodos: getSummary, getRadarData, getHeatmapData, getActivityFeed, getAlerts
    - Implementar `getSummary`: tarjetas resumen de KRI con semáforo y valor actual
    - Implementar `getRadarData`: datos para Gráfico_Radar_COSO con calificaciones obtenidas vs. óptimas de los 8 componentes
    - Implementar `getHeatmapData`: datos del mapa de calor de riesgos con filtros por componente y nivel
    - Implementar `getActivityFeed`: últimas 20 acciones relevantes del proyecto (desde Pista de Auditoría)
    - Implementar `getAlerts`: alertas activas ordenadas por severidad (crítica, alta, media)
    - Implementar caché Redis para datos del dashboard con invalidación cuando cambian KRI o riesgos
    - Crear `backend/src/modules/dashboard/dashboard.controller.ts` y `dashboard.routes.ts`
    - Montar rutas bajo `/api/v1/projects/:pid/dashboard/`
    - _Requisitos: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 17.1, 17.3_

  - [ ] 18.2 Implementar página del dashboard en el frontend
    - Crear `frontend/src/pages/dashboard/DashboardPage.tsx` como página principal después del login
    - Implementar selector de proyecto activo en la parte superior
    - Implementar tarjetas resumen de KRI con semáforo (verde/amarillo/rojo), valor actual y nombre del indicador
    - Implementar Gráfico_Radar_COSO con Recharts: gráfico de radar con los 8 componentes, línea de calificaciones obtenidas vs. línea de calificaciones óptimas
    - Implementar Mapa_de_Calor interactivo 5×5 con colores por nivel de riesgo, filtros por componente COSO y nivel
    - Implementar gráficos de tendencia histórica de KRI seleccionados (líneas con Recharts)
    - Implementar listado de alertas activas con badge de severidad y acción rápida
    - Implementar feed de actividad reciente con las últimas 20 acciones (icono, descripción, usuario, tiempo relativo)
    - Suscribirse a eventos WebSocket `dashboard:update` y `kri:alert` para actualización en tiempo real sin recarga
    - Implementar modo oscuro y modo claro con colores de marca Delta Consult
    - Verificar que es responsivo desde 1024px de ancho
    - _Requisitos: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 16.2, 16.3, 16.4_

- [ ] 19. Checkpoint — Verificar KRI y Dashboard
  - Asegurar que todos los tests pasan, preguntar al usuario si surgen dudas.
  - Verificar flujo: crear KRI → configurar umbrales → recalcular → ver semáforo y tendencia
  - Verificar que alertas de KRI se reciben en tiempo real via WebSocket
  - Verificar que el dashboard muestra todos los widgets: tarjetas KRI, radar COSO, mapa de calor, alertas, actividad
  - Verificar modo oscuro/claro en el dashboard
  - Hacer commit y PR:
    ```bash
    git checkout develop && git pull origin develop
    git checkout -b feature/kri-dashboard
    git add . && git commit -m "feat: módulos KRI y dashboard ejecutivo con tiempo real"
    git push -u origin feature/kri-dashboard
    ```
  - Crear PR en GitHub: `feature/kri-dashboard` → `develop`, fusionar


- [ ] 20. Módulo de Flujo de Aprobación (backend + frontend)
  - [ ] 20.1 Implementar servicio de flujo de aprobación en el backend
    - Crear `backend/src/modules/approval-workflow/workflow.service.ts` con métodos: submitForReview, supervisorApprove, supervisorReject, supervisorObserve, managerApprove, managerReturn, getHistory
    - Implementar máquina de estados: EN_PROGRESO → PENDIENTE_REVISION → PENDIENTE_APROBACION → APROBADO (con ramas de rechazo y observación)
    - Validar transiciones: solo el Auditor puede enviar para revisión, solo el Supervisor puede aprobar/rechazar/observar, solo el Gerente puede aprobar definitivamente o devolver
    - Requerir comentario obligatorio al rechazar u observar
    - Impedir modificaciones a respuestas y calificaciones cuando el cuestionario está en estado APROBADO
    - Registrar cada transición en Pista de Auditoría (fecha, hora, usuario, estado anterior, estado nuevo, comentarios)
    - Registrar cada transición en tabla WorkflowTransition para historial
    - Enviar notificación al usuario de la etapa siguiente/anterior en cada transición
    - Crear `backend/src/modules/approval-workflow/workflow.controller.ts` y `workflow.routes.ts`
    - Montar rutas: POST /questionnaires/:id/submit, POST /questionnaires/:id/review, POST /questionnaires/:id/approve, GET /questionnaires/:id/workflow-history
    - _Requisitos: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7_

  - [ ]* 20.2 Escribir tests unitarios para el flujo de aprobación
    - Test: Auditor puede enviar para revisión → estado cambia a PENDIENTE_REVISION
    - Test: Supervisor puede aprobar → estado cambia a PENDIENTE_APROBACION
    - Test: Supervisor puede rechazar con comentario → estado vuelve a EN_PROGRESO
    - Test: Gerente puede aprobar → estado cambia a APROBADO
    - Test: cuestionario APROBADO no permite modificaciones
    - Test: rechazo sin comentario es rechazado por validación
    - Test: cada transición se registra en pista de auditoría
    - **Valida: Requisitos 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7**

  - [ ] 20.3 Implementar interfaz del flujo de aprobación en el frontend
    - Agregar indicador visual de estado del cuestionario en la lista y detalle (badge con color por estado)
    - Implementar panel de revisión para Supervisor: ver cuestionario completo en modo lectura, botones Aprobar/Rechazar/Observar con campo de comentario
    - Implementar panel de aprobación para Gerente: ver cuestionario y revisión del Supervisor, botones Aprobar/Devolver con campo de comentario
    - Implementar historial de transiciones del flujo: timeline visual con fecha, usuario, acción y comentario
    - Deshabilitar edición de respuestas cuando el cuestionario está en estado APROBADO
    - Mostrar notificación toast cuando un cuestionario cambia de estado
    - _Requisitos: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 16.1_


- [ ] 21. Módulo de Reportes (backend + frontend)
  - [ ] 21.1 Implementar generación de reportes PDF en el backend
    - Crear `backend/src/modules/reports/report.service.ts` con métodos: generatePDF, generateExcel, generateComparative
    - Implementar generación de PDF con pdfkit o puppeteer:
      - Encabezado con logotipo Delta Consult, fecha, nombre del proyecto, período
      - Calificaciones por Factor y por Componente_COSO
      - Diagnóstico del Motor Experto con recomendaciones
      - Gráfico Radar COSO (renderizado como imagen SVG/PNG)
      - Mapa de Calor de riesgos
      - Gráficos de tendencia de KRI
    - Implementar patrón Strategy para extensibilidad de formatos futuros
    - _Requisitos: 12.1, 12.3, 12.5, 12.6_

  - [ ] 21.2 Implementar generación de reportes Excel en el backend
    - Implementar generación de Excel con exceljs:
      - Hoja separada para cada formulario (F-6209, F-6210, F-6211)
      - Estructura de columnas según el Manual de Control Gubernamental
      - Calificaciones calculadas por Factor y Componente
    - _Requisitos: 12.2_

  - [ ] 21.3 Implementar reportes comparativos
    - Implementar generación de reporte comparativo que compare calificaciones de dos o más períodos de evaluación para la misma empresa cliente
    - Incluir gráficos de barras comparativas por Componente COSO
    - _Requisitos: 12.4_

  - [ ] 21.4 Implementar interfaz de reportes en el frontend
    - Crear `frontend/src/pages/reports/ReportsPage.tsx` con opciones de generación
    - Implementar selector de tipo de reporte: PDF completo, Excel por formulario, Comparativo
    - Implementar selector de proyecto y período para reportes comparativos
    - Implementar descarga directa del archivo generado (PDF o Excel)
    - Mostrar indicador de carga durante la generación del reporte
    - Solo accesible para roles Gerente y Supervisor
    - Crear `backend/src/modules/reports/report.controller.ts` y `report.routes.ts`
    - Montar rutas: POST /projects/:pid/reports/pdf, POST /projects/:pid/reports/excel, POST /clients/:cid/reports/comparative
    - _Requisitos: 12.1, 12.2, 12.3, 12.4, 12.5, 16.6_


- [ ] 22. Módulo de Notificaciones en Tiempo Real (backend + frontend)
  - [ ] 22.1 Implementar servicio de notificaciones y WebSocket en el backend
    - Crear `backend/src/modules/notifications/notification.service.ts` con métodos: send, sendEmail, getUnread, markAsRead, getPending, updatePreferences
    - Configurar `backend/src/websocket/socket.ts` con Socket.IO:
      - Autenticación de conexiones WebSocket con JWT
      - Salas por proyecto (para alertas de KRI y dashboard)
      - Salas por usuario (para notificaciones personales)
    - Definir eventos WebSocket en `backend/src/websocket/events.ts`: kri:alert, risk:critical, workflow:transition, notification:new, dashboard:update
    - Implementar envío de correo electrónico con Nodemailer para eventos críticos (KRI rojo, riesgo crítico, rechazo de cuestionario)
    - Almacenar todas las notificaciones en BD con estado leído/no leído y marca de tiempo
    - Implementar entrega de notificaciones pendientes al reconectarse
    - Crear `backend/src/modules/notifications/notification.dto.ts`, `notification.controller.ts`, `notification.routes.ts`
    - Montar rutas: GET /notifications, PATCH /notifications/:id/read, PATCH /notifications/read-all, GET/PUT /notifications/preferences
    - _Requisitos: 13.1, 13.2, 13.3, 13.4, 13.5_

  - [ ] 22.2 Implementar interfaz de notificaciones en el frontend
    - Implementar `frontend/src/lib/socket.ts` — cliente Socket.IO singleton con reconexión automática y autenticación JWT
    - Implementar icono de campana en el Header con badge de conteo de notificaciones no leídas
    - Implementar dropdown de notificaciones recientes al hacer clic en la campana
    - Crear `frontend/src/pages/notifications/NotificationsPage.tsx` — lista completa de notificaciones con filtros y marcado como leída
    - Implementar toast de notificación en tiempo real cuando llega un evento WebSocket
    - Crear `frontend/src/pages/profile/NotificationPreferencesPage.tsx` — configuración de preferencias por tipo de evento y canal (in-app, email)
    - Implementar `frontend/src/stores/notificationStore.ts` con Zustand para estado global de notificaciones
    - _Requisitos: 13.1, 13.2, 13.3, 13.4, 13.5, 16.1_

- [ ] 23. Checkpoint — Verificar flujo de aprobación, reportes y notificaciones
  - Asegurar que todos los tests pasan, preguntar al usuario si surgen dudas.
  - Verificar flujo completo: Auditor envía → Supervisor revisa → Gerente aprueba
  - Verificar generación de PDF y Excel con contenido correcto
  - Verificar que notificaciones llegan en tiempo real via WebSocket
  - Verificar que correos se envían para eventos críticos
  - Hacer commit y PR:
    ```bash
    git checkout develop && git pull origin develop
    git checkout -b feature/workflow-reports-notifications
    git add . && git commit -m "feat: flujo de aprobación, reportes PDF/Excel y notificaciones en tiempo real"
    git push -u origin feature/workflow-reports-notifications
    ```
  - Crear PR en GitHub: `feature/workflow-reports-notifications` → `develop`, fusionar


- [ ] 24. Módulo de Gestión de Archivos y Evidencias (backend + frontend)
  - [ ] 24.1 Implementar servicio de archivos en el backend
    - Crear `backend/src/modules/files/file.service.ts` con métodos: upload, download, preview, softDelete, getByEntity, validateFile
    - Implementar carga de archivos con Multer (máximo 5 archivos por request)
    - Implementar validación de archivos: verificar magic bytes + extensión para prevenir archivos maliciosos
    - Implementar estructura de almacenamiento en disco: `uploads/{projectId}/{entityType}/{entityId}/{uuid}.{ext}`
    - Implementar descarga de archivos con streaming
    - Implementar previsualización para tipos soportados (PDF, imágenes)
    - Implementar soft delete de archivos
    - Crear `backend/src/modules/files/file.controller.ts` y `file.routes.ts`
    - Montar rutas: POST /files/upload, GET /files/:id/download, GET /files/:id/preview, DELETE /files/:id, GET /files?entityType=X&entityId=Y
    - _Requisitos: 15.1_

  - [ ] 24.2 Implementar interfaz de archivos en el frontend
    - Crear componente reutilizable `frontend/src/components/shared/FileUpload.tsx` — zona de drag-and-drop para cargar archivos
    - Implementar lista de archivos adjuntos con nombre, tamaño, fecha, botones de descargar/previsualizar/eliminar
    - Integrar FileUpload en las páginas de cuestionarios (evidencias de papel de trabajo), riesgos (evidencias de mitigación) y flujo de aprobación
    - Implementar previsualización inline para imágenes y PDF
    - _Requisitos: 16.1_


- [ ] 25. Módulo de Pista de Auditoría (backend + frontend)
  - [ ] 25.1 Implementar servicio y middleware de pista de auditoría en el backend
    - Crear `backend/src/modules/audit-trail/auditTrail.service.ts` con métodos: log (append-only), query (con filtros y paginación)
    - Crear `backend/src/middleware/auditTrail.middleware.ts` — middleware que intercepta operaciones CREATE, UPDATE, DELETE y registra automáticamente en la pista de auditoría
    - Registrar: userId, acción, entidad afectada, valores anteriores, valores nuevos, IP de origen, marca de tiempo UTC
    - La tabla AuditLog es inmutable: NO permitir UPDATE ni DELETE bajo ninguna circunstancia
    - Registrar eventos de autenticación: login exitoso, login fallido, logout, bloqueo de cuenta
    - Implementar borrado lógico (soft delete) en todas las entidades principales con marca de tiempo y usuario
    - Crear `backend/src/modules/audit-trail/auditTrail.controller.ts` y `auditTrail.routes.ts`
    - Montar rutas: GET /audit-trail (solo Admin, con filtros por fecha, usuario, acción, entidad, paginación cursor)
    - _Requisitos: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6_

  - [ ] 25.2 Implementar interfaz de pista de auditoría en el frontend
    - Crear `frontend/src/pages/admin/AuditTrailPage.tsx` — tabla paginada de registros de auditoría (solo Admin)
    - Implementar filtros: rango de fechas (date picker), usuario (dropdown), tipo de acción (dropdown), entidad afectada (dropdown)
    - Mostrar columnas: fecha/hora, usuario, acción, entidad, resumen del cambio
    - Implementar vista de detalle expandible mostrando valores anteriores vs. nuevos (diff visual)
    - Implementar exportación de registros filtrados a CSV
    - _Requisitos: 14.1, 14.4, 16.1_


- [ ] 26. Módulo de Respaldos (backend + frontend)
  - [ ] 26.1 Implementar servicio de respaldos en el backend
    - Crear `backend/src/modules/backup/backup.service.ts` con métodos: createBackup, restoreBackup, scheduleBackup, listBackups, downloadBackup, pruneOldBackups
    - Implementar respaldo de base de datos PostgreSQL usando `pg_dump`
    - Implementar respaldo de archivos de evidencia (directorio uploads/)
    - Implementar respaldo manual (disparado por Admin) y automático (programado con cron)
    - Implementar restauración de respaldo con verificación de contraseña del Admin
    - Implementar limpieza de respaldos antiguos (mantener los últimos N)
    - Crear `backend/src/modules/backup/backup.controller.ts` y `backup.routes.ts`
    - Montar rutas: POST /backups, GET /backups, GET /backups/:id/download, POST /backups/:id/restore, DELETE /backups/prune
    - _Requisitos: 15.7_

  - [ ] 26.2 Implementar interfaz de respaldos en el frontend
    - Crear `frontend/src/pages/admin/BackupsPage.tsx` — lista de respaldos con fecha, tipo, tamaño, estado (solo Admin)
    - Implementar botón "Crear respaldo manual" con indicador de progreso
    - Implementar descarga de respaldo
    - Implementar restauración con diálogo de confirmación y campo de contraseña
    - Implementar configuración de respaldo automático (frecuencia, retención)
    - _Requisitos: 15.7_

- [ ] 27. Checkpoint — Verificar archivos, pista de auditoría y respaldos
  - Asegurar que todos los tests pasan, preguntar al usuario si surgen dudas.
  - Verificar carga y descarga de archivos de evidencia
  - Verificar que la pista de auditoría registra todas las operaciones CRUD y eventos de autenticación
  - Verificar que los filtros de la pista de auditoría funcionan correctamente
  - Verificar creación y restauración de respaldos
  - Hacer commit y PR:
    ```bash
    git checkout develop && git pull origin develop
    git checkout -b feature/files-audit-backup
    git add . && git commit -m "feat: gestión de archivos, pista de auditoría y respaldos"
    git push -u origin feature/files-audit-backup
    ```
  - Crear PR en GitHub: `feature/files-audit-backup` → `develop`, fusionar


- [ ] 28. Caché Redis y optimización de rendimiento
  - [ ] 28.1 Implementar capa de caché Redis en el backend
    - Configurar `backend/src/config/redis.ts` con cliente ioredis singleton
    - Implementar caché para sesiones de usuario (almacenar datos de sesión en Redis)
    - Implementar caché para resultados de cálculos de KRI (invalidar cuando cambian datos subyacentes)
    - Implementar caché para datos frecuentes del Dashboard (resumen KRI, radar COSO, alertas)
    - Implementar invalidación de caché automática cuando se modifican datos relacionados
    - Implementar paginación basada en cursor en todos los endpoints que retornan listas
    - Verificar que las consultas de lectura del Dashboard responden en menos de 2 segundos
    - _Requisitos: 17.1, 17.2, 17.3, 17.4_

- [ ] 29. Validación de seguridad y hardening
  - [ ] 29.1 Revisar y fortalecer la seguridad del sistema
    - Verificar que todas las contraseñas se hashean con bcrypt factor 12
    - Verificar que Helmet.js está configurado con todas las cabeceras de seguridad
    - Verificar que CORS solo permite el origen del frontend
    - Verificar que rate limiting está activo en endpoints de autenticación (100 req/min por IP)
    - Verificar que todos los inputs se validan con Zod antes de procesarse
    - Verificar que los mensajes de error no exponen detalles técnicos internos al usuario
    - Verificar que la pista de auditoría es inmutable (no UPDATE/DELETE)
    - Verificar que el soft delete funciona en todas las entidades principales
    - Verificar que los archivos se validan por magic bytes + extensión
    - Verificar que los tokens JWT tienen expiración correcta (access: 15 min, refresh: 7 días)
    - Verificar que las variables de entorno sensibles no están en el código fuente
    - _Requisitos: 1.6, 1.7, 1.8, 1.9, 14.2, 14.3, 15.2, 16.7_


- [ ] 30. Suite de pruebas completa
  - [ ] 30.1 Escribir pruebas unitarias para lógica de negocio crítica
    - Pruebas para Motor Experto: fuzzificación, inferencia, defuzzificación, generación de recomendaciones
    - Pruebas para cálculo de KRI: fórmulas, umbrales, detección de cruce
    - Pruebas para calificaciones de cuestionarios: cálculo por Factor, por Componente, proporcional
    - Pruebas para cálculo de nivel de riesgo: clasificación BAJO/MEDIO/ALTO/CRITICO
    - Pruebas para flujo de aprobación: transiciones válidas e inválidas
    - Pruebas para serialización/deserialización de cuestionarios: round-trip
    - Configurar Vitest con cobertura de código
    - _Requisitos: 15.9_

  - [ ]* 30.2 Escribir pruebas de integración para endpoints API
    - Pruebas de integración para flujo de autenticación completo (login, refresh, logout)
    - Pruebas de integración para CRUD de usuarios con verificación de permisos RBAC
    - Pruebas de integración para flujo de cuestionarios (crear instancia, llenar, enviar, aprobar)
    - Pruebas de integración para flujo de KRI (crear, calcular, verificar alertas)
    - Verificar formato de respuesta API estándar en todos los endpoints
    - _Requisitos: 15.3, 15.9_

- [ ] 31. Checkpoint final — Verificar sistema completo
  - Asegurar que todos los tests pasan, preguntar al usuario si surgen dudas.
  - Verificar flujo end-to-end completo:
    1. Admin crea usuarios y configura cuestionarios
    2. Gerente crea empresa cliente y proyecto de auditoría
    3. Auditor llena cuestionarios y registra riesgos
    4. Motor experto genera diagnóstico con lógica difusa
    5. Supervisor revisa y aprueba
    6. Gerente aprueba definitivamente
    7. Dashboard muestra KRI, radar COSO, mapa de calor en tiempo real
    8. Reportes PDF y Excel se generan correctamente
  - Verificar que Docker Compose levanta todo el sistema con un solo comando
  - Verificar modo oscuro/claro en todas las páginas
  - Verificar responsividad desde 1024px
  - Hacer commit y PR final:
    ```bash
    git checkout develop && git pull origin develop
    git checkout -b feature/testing-hardening
    git add . && git commit -m "feat: suite de pruebas completa y hardening de seguridad"
    git push -u origin feature/testing-hardening
    ```
  - Crear PR en GitHub: `feature/testing-hardening` → `develop`, fusionar
  - Crear rama de release:
    ```bash
    git checkout develop && git pull origin develop
    git checkout -b release/1.0.0
    git push -u origin release/1.0.0
    # Después de verificar, fusionar a main:
    # Crear PR en GitHub: release/1.0.0 → main, fusionar
    git checkout main && git pull origin main
    git tag -a v1.0.0 -m "release: versión 1.0.0 del Sistema COSO II"
    git push origin v1.0.0
    ```

## Notas

- Las tareas marcadas con `*` son opcionales y pueden omitirse para un MVP más rápido
- Cada tarea referencia requisitos específicos para trazabilidad
- Los checkpoints aseguran validación incremental del sistema
- Los tests de propiedad validan propiedades universales de corrección
- Los tests unitarios validan ejemplos específicos y casos borde
- Todos los comandos git están detallados para facilitar el flujo de trabajo GitFlow
- El sistema debe ser funcional y verificable en cada checkpoint antes de avanzar
