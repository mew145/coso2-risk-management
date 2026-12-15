import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { reportTemplateService as svc } from './report-template.service.js';
import type { RenderInlineInput, MetricCtx } from './report-template.dto.js';

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}
function ip(req: Request): string | undefined {
  return Array.isArray(req.ip) ? req.ip[0] : req.ip;
}
function sendPdf(res: Response, out: { buffer: Buffer; filename: string; contentType: string }): void {
  res.setHeader('Content-Type', out.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
  res.setHeader('Content-Length', out.buffer.length.toString());
  res.send(out.buffer);
}

export class ReportTemplateController {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = getUser(req);
      const q = req.query as { cursor?: string; limit?: number };
      const result = await svc.list(userId, q.cursor, q.limit ? Number(q.limit) : undefined);
      res.json(successResponse(result, 'Plantillas obtenidas'));
    } catch (e) { next(e); }
  }

  async getById(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId, role } = getUser(req);
      const t = await svc.getById(req.params.id as string, userId, role);
      res.json(successResponse(t, 'Plantilla obtenida'));
    } catch (e) { next(e); }
  }

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = getUser(req);
      const t = await svc.create(req.body, userId, ip(req));
      res.status(201).json(successResponse(t, 'Plantilla creada'));
    } catch (e) { next(e); }
  }

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId, role } = getUser(req);
      const t = await svc.update(req.params.id as string, req.body, userId, role, ip(req));
      res.json(successResponse(t, 'Plantilla actualizada'));
    } catch (e) { next(e); }
  }

  async remove(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId, role } = getUser(req);
      const t = await svc.remove(req.params.id as string, userId, role, ip(req));
      res.json(successResponse(t, 'Plantilla eliminada'));
    } catch (e) { next(e); }
  }

  async catalog(_req: Request, res: Response, next: NextFunction) {
    try {
      res.json(successResponse(svc.catalog(), 'Catálogo de métricas'));
    } catch (e) { next(e); }
  }

  async metricData(req: Request, res: Response, next: NextFunction) {
    try {
      const key = req.query.key as string;
      const ctx: MetricCtx = {
        projectId: typeof req.query.projectId === 'string' ? req.query.projectId : undefined,
        clientId: typeof req.query.clientId === 'string' ? req.query.clientId : undefined,
        projectIds: typeof req.query.projectIds === 'string' ? (req.query.projectIds as string).split(',').filter(Boolean) : undefined,
      };
      const { userId, role } = getUser(req);
      await svc.assertCtxAccess(ctx, userId, role);
      const data = await svc.metricData(key, ctx);
      res.json(successResponse(data, 'Datos de la métrica'));
    } catch (e) { next(e); }
  }

  async renderSaved(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId, role } = getUser(req);
      const t = await svc.getById(req.params.id as string, userId, role);
      const ctx = (req.body as { ctx: MetricCtx }).ctx;
      await svc.assertCtxAccess(ctx, userId, role);
      const out = await svc.renderDefinitionPdf(
        { name: t.name, scope: t.scope as 'PROJECT' | 'PORTFOLIO', layout: t.layout as never },
        ctx, userId, ip(req),
      );
      sendPdf(res, out);
    } catch (e) { next(e); }
  }

  async renderInline(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId, role } = getUser(req);
      const body = req.body as RenderInlineInput;
      await svc.assertCtxAccess(body.ctx, userId, role);
      const out = await svc.renderDefinitionPdf(body.definition, body.ctx, userId, ip(req));
      sendPdf(res, out);
    } catch (e) { next(e); }
  }
}

export const reportTemplateController = new ReportTemplateController();
