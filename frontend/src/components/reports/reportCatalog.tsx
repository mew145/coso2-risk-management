/**
 * Catálogo central de reportes: metadata + miniatura SVG por tipo.
 * Single source of truth para la galería del Centro de Reportes.
 */

import type { Role } from '../../types/index.js';

export type ReportGroup = 'stat' | 'cgr' | 'export';
export type MiniatureKind =
  | 'radar'
  | 'heatmap'
  | 'gauge'
  | 'pareto'
  | 'donut'
  | 'funnel'
  | 'line'
  | 'doc'
  | 'sheet';

export interface ReportDef {
  key: string;
  group: ReportGroup;
  title: string;
  desc: string;
  format: 'PDF' | 'XLSX';
  official?: boolean;
  miniature: MiniatureKind;
  /** Tipo en el historial de informes emitidos (report-archive), si se archiva. */
  historyType?: string;
  /** URL del endpoint. clientId solo para evolución del cliente. */
  url: (projectId: string, clientId?: string) => string;
  filename: (projectName: string) => string;
  /** Requiere clientId (evolución). */
  needsClient?: boolean;
  /** Roles autorizados — espejo de requireRole en backend report.routes.ts. */
  roles: Role[];
}

// Espejo de los requireRole de backend/src/modules/reports/report.routes.ts.
// Mantener sincronizado: el backend sigue siendo la autoridad (403 si difieren).
const R_STAT: Role[] = ['ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'];
const R_CGR_INFORME: Role[] = ['ADMIN', 'GERENTE', 'SUPERVISOR', 'CONSULTOR'];
const R_EXEC_SUMMARY: Role[] = ['ADMIN', 'GERENTE', 'SUPERVISOR'];

/** GET /reports/instances/:id/diagnosis.pdf */
export const DIAGNOSIS_ROLES: Role[] = ['ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'];
/** GET /reports/instances/:id/responses.xlsx */
export const RESPONSES_ROLES: Role[] = R_STAT;
/** GET /reports/history (+ download) */
export const HISTORY_ROLES: Role[] = R_STAT;
/** POST /reports/consolidated.pdf y /reports/comparativo-portafolio.pdf */
export const PORTFOLIO_ROLES: Role[] = ['ADMIN', 'GERENTE'];

export function canUse(roles: Role[], role: Role | undefined): boolean {
  return !!role && roles.includes(role);
}

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .slice(0, 40);

export const REPORT_CATALOG: ReportDef[] = [
  // ── Estadísticos (gráficas) ──
  {
    key: 'madurez',
    group: 'stat',
    title: 'Madurez COSO',
    desc: 'Radar por componente, gauge del CPO y deficiencias asociadas.',
    format: 'PDF',
    miniature: 'radar',
    roles: R_STAT,
    url: (p) => `/reports/projects/${p}/madurez-coso.pdf`,
    filename: (n) => `madurez-coso-${slug(n)}.pdf`,
  },
  {
    key: 'riesgos',
    group: 'stat',
    title: 'Mapa de Riesgos',
    desc: 'Heatmap probabilidad × impacto y distribución por nivel.',
    format: 'PDF',
    miniature: 'heatmap',
    roles: R_STAT,
    url: (p) => `/reports/projects/${p}/mapa-riesgos.pdf`,
    filename: (n) => `mapa-riesgos-${slug(n)}.pdf`,
  },
  {
    key: 'kri',
    group: 'stat',
    title: 'Tablero KRI',
    desc: 'Semáforo de indicadores clave y evolución de mediciones.',
    format: 'PDF',
    miniature: 'gauge',
    roles: R_STAT,
    url: (p) => `/reports/projects/${p}/tablero-kri.pdf`,
    filename: (n) => `tablero-kri-${slug(n)}.pdf`,
  },
  {
    key: 'deficiencias',
    group: 'stat',
    title: 'Deficiencias CGR',
    desc: 'Significatividad (Tabla Nº 6), tipo (Tabla Nº 5) y Pareto.',
    format: 'PDF',
    miniature: 'pareto',
    roles: R_STAT,
    url: (p) => `/reports/projects/${p}/deficiencias-cgr.pdf`,
    filename: (n) => `deficiencias-cgr-${slug(n)}.pdf`,
  },
  {
    key: 'ejecutivo-visual',
    group: 'stat',
    title: 'Ejecutivo Visual',
    desc: 'One-pager para la Dirección: gauge, radar y donut.',
    format: 'PDF',
    miniature: 'donut',
    roles: R_STAT,
    url: (p) => `/reports/projects/${p}/ejecutivo-visual.pdf`,
    filename: (n) => `ejecutivo-visual-${slug(n)}.pdf`,
  },
  {
    key: 'cobertura',
    group: 'stat',
    title: 'Cobertura y Avance',
    desc: 'Embudo de cuestionarios y etapa del ciclo de informe.',
    format: 'PDF',
    miniature: 'funnel',
    roles: R_STAT,
    url: (p) => `/reports/projects/${p}/cobertura-avance.pdf`,
    filename: (n) => `cobertura-avance-${slug(n)}.pdf`,
  },
  {
    key: 'evolucion',
    group: 'stat',
    title: 'Evolución del Cliente',
    desc: 'Tendencia histórica del CPO entre auditorías del cliente.',
    format: 'PDF',
    miniature: 'line',
    needsClient: true,
    roles: R_STAT,
    url: (_p, c) => `/reports/clients/${c}/evolucion.pdf`,
    filename: (n) => `evolucion-${slug(n)}.pdf`,
  },
  // ── Oficiales CGR ──
  {
    key: 'cgr-executive',
    group: 'cgr',
    title: 'Informe Ejecutivo',
    desc: 'Estructura CGE (a–i): alcance, resultados con CPO y conclusión.',
    format: 'PDF',
    official: true,
    miniature: 'doc',
    historyType: 'cgr-executive',
    roles: R_CGR_INFORME,
    url: (p) => `/reports/projects/${p}/cgr-executive.pdf`,
    filename: (n) => `informe-ejecutivo-cgr-${slug(n)}.pdf`,
  },
  {
    key: 'cgr-analytical',
    group: 'cgr',
    title: 'Informe Analítico',
    desc: 'Deficiencias con 4 atributos: Condición, Criterio, Causa, Efecto.',
    format: 'PDF',
    official: true,
    miniature: 'doc',
    historyType: 'cgr-analytical',
    roles: R_CGR_INFORME,
    url: (p) => `/reports/projects/${p}/cgr-analytical.pdf`,
    filename: (n) => `informe-analitico-cgr-${slug(n)}.pdf`,
  },
  {
    key: 'planilla-disenio',
    group: 'cgr',
    title: 'Planilla de Diseño',
    desc: 'Controles sin diseño formal (§6.3) en todas las instancias.',
    format: 'XLSX',
    official: true,
    miniature: 'sheet',
    historyType: 'planilla-disenio',
    roles: R_STAT,
    url: (p) => `/reports/projects/${p}/planilla-disenio.xlsx`,
    filename: (n) => `planilla-disenio-${slug(n)}.xlsx`,
  },
  {
    key: 'planilla-funcionamiento',
    group: 'cgr',
    title: 'Planilla de Funcionamiento',
    desc: 'Calificación binaria = 0 con pruebas estructuradas CGR.',
    format: 'XLSX',
    official: true,
    miniature: 'sheet',
    historyType: 'planilla-funcionamiento',
    roles: R_STAT,
    url: (p) => `/reports/projects/${p}/planilla-funcionamiento.xlsx`,
    filename: (n) => `planilla-funcionamiento-${slug(n)}.xlsx`,
  },
  // ── Exportes ──
  {
    key: 'executive-summary',
    group: 'export',
    title: 'Resumen Ejecutivo',
    desc: 'PDF consolidado: componentes, riesgos, KRIs y recomendaciones.',
    format: 'PDF',
    miniature: 'doc',
    historyType: 'executive-summary',
    roles: R_EXEC_SUMMARY,
    url: (p) => `/reports/projects/${p}/executive-summary.pdf`,
    filename: (n) => `resumen-${slug(n)}.pdf`,
  },
  {
    key: 'risks-xlsx',
    group: 'export',
    title: 'Riesgos (Excel)',
    desc: 'Todos los riesgos con nivel, categoría y mitigación.',
    format: 'XLSX',
    miniature: 'sheet',
    historyType: 'risks',
    roles: R_STAT,
    url: (p) => `/reports/projects/${p}/risks.xlsx`,
    filename: (n) => `riesgos-${slug(n)}.xlsx`,
  },
];

const NAVY = '#1B3A5C';
const GOLD = '#E8A838';
const SOFT = '#cbd5e1';

/** Mini-ilustración SVG estática (sin datos reales) del tipo de gráfica. */
export function ReportMiniature({ kind }: { kind: MiniatureKind }) {
  const common = { width: 72, height: 44, viewBox: '0 0 72 44', fill: 'none' } as const;
  switch (kind) {
    case 'radar':
      return (
        <svg {...common} aria-hidden="true">
          <polygon points="36,4 64,18 56,40 16,40 8,18" stroke={SOFT} strokeWidth="1" fill="none" />
          <polygon
            points="36,12 54,21 49,34 23,34 18,21"
            stroke={SOFT}
            strokeWidth="0.6"
            fill="none"
          />
          <polygon
            points="36,9 58,20 47,37 22,32 15,19"
            fill={`${NAVY}22`}
            stroke={NAVY}
            strokeWidth="1.4"
          />
        </svg>
      );
    case 'heatmap':
      return (
        <svg {...common} aria-hidden="true">
          {[0, 1, 2, 3, 4].map((r) =>
            [0, 1, 2, 3, 4].map((c) => {
              const v = (5 - r) * (c + 1);
              const fill =
                v >= 16 ? '#dc2626' : v >= 10 ? '#f97316' : v >= 6 ? '#f59e0b' : '#10b981';
              return (
                <rect
                  key={`${r}${c}`}
                  x={8 + c * 12}
                  y={2 + r * 8.4}
                  width="10"
                  height="6.8"
                  rx="1"
                  fill={fill}
                  opacity="0.85"
                />
              );
            }),
          )}
        </svg>
      );
    case 'gauge':
      return (
        <svg {...common} aria-hidden="true">
          <path
            d="M 12 38 A 24 24 0 0 1 30 15"
            stroke="#dc2626"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            d="M 33 14 A 24 24 0 0 1 47 16"
            stroke={GOLD}
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            d="M 50 18 A 24 24 0 0 1 60 38"
            stroke="#10b981"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <line
            x1="36"
            y1="38"
            x2="48"
            y2="22"
            stroke={NAVY}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <circle cx="36" cy="38" r="3" fill={NAVY} />
        </svg>
      );
    case 'pareto':
      return (
        <svg {...common} aria-hidden="true">
          <rect x="8" y="10" width="10" height="30" rx="1.5" fill={NAVY} />
          <rect x="22" y="18" width="10" height="22" rx="1.5" fill={NAVY} opacity="0.75" />
          <rect x="36" y="26" width="10" height="14" rx="1.5" fill={NAVY} opacity="0.5" />
          <rect x="50" y="32" width="10" height="8" rx="1.5" fill={NAVY} opacity="0.3" />
          <polyline
            points="13,22 27,12 41,7 55,5"
            stroke={GOLD}
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'donut':
      return (
        <svg {...common} aria-hidden="true">
          <circle cx="36" cy="22" r="15" stroke={SOFT} strokeWidth="8" fill="none" />
          <circle
            cx="36"
            cy="22"
            r="15"
            stroke={NAVY}
            strokeWidth="8"
            fill="none"
            strokeDasharray="55 95"
            transform="rotate(-90 36 22)"
            strokeLinecap="butt"
          />
          <circle
            cx="36"
            cy="22"
            r="15"
            stroke={GOLD}
            strokeWidth="8"
            fill="none"
            strokeDasharray="25 125"
            strokeDashoffset="-55"
            transform="rotate(-90 36 22)"
          />
        </svg>
      );
    case 'funnel':
      return (
        <svg {...common} aria-hidden="true">
          <path d="M 14 5 H 58 L 51 14 H 21 Z" fill={NAVY} />
          <path d="M 21 17 H 51 L 45 26 H 27 Z" fill={NAVY} opacity="0.65" />
          <path d="M 27 29 H 45 L 40 38 H 32 Z" fill={GOLD} />
        </svg>
      );
    case 'line':
      return (
        <svg {...common} aria-hidden="true">
          <polyline
            points="8,36 22,28 36,31 50,16 64,10"
            stroke={NAVY}
            strokeWidth="2.2"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {[
            [8, 36],
            [22, 28],
            [36, 31],
            [50, 16],
            [64, 10],
          ].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="2.4" fill={GOLD} />
          ))}
        </svg>
      );
    case 'doc':
      return (
        <svg {...common} aria-hidden="true">
          <rect
            x="22"
            y="3"
            width="28"
            height="38"
            rx="3"
            fill="white"
            stroke={SOFT}
            strokeWidth="1.2"
          />
          <rect x="22" y="3" width="28" height="8" rx="3" fill={NAVY} />
          <rect x="26" y="16" width="20" height="2.4" rx="1.2" fill={SOFT} />
          <rect x="26" y="21" width="20" height="2.4" rx="1.2" fill={SOFT} />
          <rect x="26" y="26" width="14" height="2.4" rx="1.2" fill={SOFT} />
          <rect x="26" y="33" width="9" height="3.5" rx="1.2" fill={GOLD} />
        </svg>
      );
    case 'sheet':
      return (
        <svg {...common} aria-hidden="true">
          <rect
            x="14"
            y="5"
            width="44"
            height="34"
            rx="3"
            fill="white"
            stroke={SOFT}
            strokeWidth="1.2"
          />
          <rect x="14" y="5" width="44" height="8" rx="3" fill="#16a34a" />
          {[18, 26, 33].map((y) => (
            <line key={y} x1="14" y1={y} x2="58" y2={y} stroke={SOFT} strokeWidth="0.8" />
          ))}
          {[28, 42].map((x) => (
            <line x1={x} y1="13" x2={x} y2="39" key={x} stroke={SOFT} strokeWidth="0.8" />
          ))}
        </svg>
      );
  }
}
