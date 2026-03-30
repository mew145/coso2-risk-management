import type { NextFunction, Request, Response } from 'express';

// Placeholder — full implementation in audit-trail module (task 7.5)
export function auditTrail(_req: Request, _res: Response, next: NextFunction): void {
  next();
}
