export const WS_EVENTS = {
  // KRI
  KRI_ALERT: 'kri:alert',
  // Risks
  RISK_CRITICAL: 'risk:critical',
  // Workflow
  WORKFLOW_TRANSITION: 'workflow:transition',
  // Notifications
  NOTIFICATION_NEW: 'notification:new',
  // Dashboard
  DASHBOARD_UPDATE: 'dashboard:update',
} as const;

export type WsEvent = (typeof WS_EVENTS)[keyof typeof WS_EVENTS];
