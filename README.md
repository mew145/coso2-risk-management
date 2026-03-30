# Sistema Experto de Auditoría COSO II con KRI

Sistema experto de auditoría basado en el marco COSO II con lógica difusa e indicadores clave de riesgo (KRI) para **Delta Consult Ltda.** — La Paz, Bolivia.

## Descripción

Aplicación web que centraliza información de auditoría, garantiza la trazabilidad de procesos y fortalece la capacidad de respuesta ante riesgos mediante KRI. Diseñado para uso interno de ~65 consultores.

## Stack Tecnológico

- **Frontend:** React 19 + Vite 6 + TypeScript + Tailwind CSS 4 + shadcn/ui v2
- **Backend:** Node.js 22 LTS + Express 5 + TypeScript + Prisma 6
- **Base de Datos:** PostgreSQL 17 + Redis 7
- **Real-time:** Socket.IO
- **DevOps:** Docker + Docker Compose + GitHub Actions

## Requisitos Previos

- Node.js 22 LTS (usar `nvm use 22`)
- Docker Desktop
- Git
- pnpm (`npm install -g pnpm`)

## Instalación

```bash
# Clonar repositorio
git clone https://github.com/mew145/coso2-risk-management.git
cd coso2-risk-management

# Levantar con Docker
docker compose up -d

# O instalar manualmente
cd backend && pnpm install
cd ../frontend && pnpm install
```

## Estructura del Proyecto

```
coso2-risk-management/
├── backend/          # API REST + WebSocket (Express 5)
├── frontend/         # Interfaz web (React 19)
├── docker-compose.yml
└── README.md
```

## Estrategia de Ramas (GitFlow)

- `main` — Código en producción
- `develop` — Rama de integración
- `feature/*` — Funcionalidades nuevas
- `release/*` — Preparación de versiones
- `hotfix/*` — Correcciones urgentes

## Conventional Commits

```
feat: nueva funcionalidad
fix: corrección de bug
chore: mantenimiento
docs: documentación
refactor: refactorización
test: pruebas
```

## Licencia

Proyecto privado — Delta Consult Ltda. © 2026
