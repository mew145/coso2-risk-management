import type { AuditAction } from '../../types/index.js';

export const ACTION_LABELS: Record<AuditAction, string> = {
  CREATE: 'Creación',
  UPDATE: 'Actualización',
  DELETE: 'Eliminación',
  LOGIN: 'Inicio sesión',
  LOGOUT: 'Cierre sesión',
  LOGIN_FAILED: 'Login fallido',
  ACCOUNT_LOCKED: 'Cuenta bloqueada',
  EXPORT: 'Exportación',
  APPROVE: 'Aprobación',
  REJECT: 'Observación/Rechazo',
  RESTORE: 'Restauración',
  VERIFY: 'Verificación',
};

export const ACTION_BADGE: Record<AuditAction, string> = {
  CREATE: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
  UPDATE: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
  DELETE: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  LOGIN: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  LOGOUT: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  LOGIN_FAILED: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
  ACCOUNT_LOCKED: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  EXPORT: 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400',
  APPROVE: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
  REJECT: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
  RESTORE: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-400',
  VERIFY: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400',
};

export const ACTION_DOT: Record<AuditAction, string> = {
  CREATE: '#10B981',
  UPDATE: '#3B82F6',
  DELETE: '#EF4444',
  LOGIN: '#64748B',
  LOGOUT: '#64748B',
  LOGIN_FAILED: '#F97316',
  ACCOUNT_LOCKED: '#EF4444',
  EXPORT: '#7C3AED',
  APPROVE: '#10B981',
  REJECT: '#F59E0B',
  RESTORE: '#06B6D4',
  VERIFY: '#6366F1',
};

export const ALL_ACTIONS: AuditAction[] = [
  'CREATE',
  'UPDATE',
  'DELETE',
  'APPROVE',
  'REJECT',
  'RESTORE',
  'EXPORT',
  'LOGIN',
  'LOGOUT',
  'LOGIN_FAILED',
  'ACCOUNT_LOCKED',
  'VERIFY',
];

export const ENTITY_TYPES = [
  'AuditProject',
  'Client',
  'QuestionnaireInstance',
  'QuestionnaireTemplate',
  'CosoComponent',
  'Factor',
  'MainQuestion',
  'SubQuestion',
  'Risk',
  'KRI',
  'ControlDeficiency',
  'SamplingProcedure',
  'User',
  'Report',
  'FileRecord',
  'BackupRecord',
  'AuditLog',
  'ReportTemplate',
];
