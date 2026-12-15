import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { templateAdminService as svc } from './template-admin.service.js';

function uid(req: Request): string {
  return (req.user as unknown as JwtPayload).userId;
}
function ip(req: Request): string | undefined {
  return Array.isArray(req.ip) ? req.ip[0] : req.ip;
}
function pid(req: Request): string {
  const p = req.params['id'];
  return Array.isArray(p) ? p[0]! : (p as string);
}

export class TemplateAdminController {
  // Template
  async createTemplate(req: Request, res: Response, next: NextFunction) {
    try {
      const r = await svc.createTemplate(req.body, uid(req), ip(req));
      res.status(201).json(successResponse(r, 'Cuestionario creado exitosamente'));
    } catch (e) { next(e); }
  }
  async updateTemplate(req: Request, res: Response, next: NextFunction) {
    try {
      const r = await svc.updateTemplate(pid(req), req.body, uid(req), ip(req));
      res.json(successResponse(r, 'Cuestionario actualizado exitosamente'));
    } catch (e) { next(e); }
  }
  async deleteTemplate(req: Request, res: Response, next: NextFunction) {
    try {
      const r = await svc.deleteTemplate(pid(req), uid(req), ip(req));
      res.json(successResponse(r, 'Cuestionario eliminado exitosamente'));
    } catch (e) { next(e); }
  }

  // Component
  async createComponent(req: Request, res: Response, next: NextFunction) {
    try {
      const r = await svc.createComponent(pid(req), req.body, uid(req), ip(req));
      res.status(201).json(successResponse(r, 'Componente creado exitosamente'));
    } catch (e) { next(e); }
  }
  async updateComponent(req: Request, res: Response, next: NextFunction) {
    try {
      const r = await svc.updateComponent(pid(req), req.body, uid(req), ip(req));
      res.json(successResponse(r, 'Componente actualizado exitosamente'));
    } catch (e) { next(e); }
  }
  async deleteComponent(req: Request, res: Response, next: NextFunction) {
    try {
      const r = await svc.deleteComponent(pid(req), uid(req), ip(req));
      res.json(successResponse(r, 'Componente eliminado exitosamente'));
    } catch (e) { next(e); }
  }

  // Factor
  async createFactor(req: Request, res: Response, next: NextFunction) {
    try {
      const r = await svc.createFactor(pid(req), req.body, uid(req), ip(req));
      res.status(201).json(successResponse(r, 'Factor creado exitosamente'));
    } catch (e) { next(e); }
  }
  async updateFactor(req: Request, res: Response, next: NextFunction) {
    try {
      const r = await svc.updateFactor(pid(req), req.body, uid(req), ip(req));
      res.json(successResponse(r, 'Factor actualizado exitosamente'));
    } catch (e) { next(e); }
  }
  async deleteFactor(req: Request, res: Response, next: NextFunction) {
    try {
      const r = await svc.deleteFactor(pid(req), uid(req), ip(req));
      res.json(successResponse(r, 'Factor eliminado exitosamente'));
    } catch (e) { next(e); }
  }

  // MainQuestion
  async createQuestion(req: Request, res: Response, next: NextFunction) {
    try {
      const r = await svc.createQuestion(pid(req), req.body, uid(req), ip(req));
      res.status(201).json(successResponse(r, 'Pregunta creada exitosamente'));
    } catch (e) { next(e); }
  }
  async updateQuestion(req: Request, res: Response, next: NextFunction) {
    try {
      const r = await svc.updateQuestion(pid(req), req.body, uid(req), ip(req));
      res.json(successResponse(r, 'Pregunta actualizada exitosamente'));
    } catch (e) { next(e); }
  }
  async deleteQuestion(req: Request, res: Response, next: NextFunction) {
    try {
      const r = await svc.deleteQuestion(pid(req), uid(req), ip(req));
      res.json(successResponse(r, 'Pregunta eliminada exitosamente'));
    } catch (e) { next(e); }
  }

  // SubQuestion
  async createSubQuestion(req: Request, res: Response, next: NextFunction) {
    try {
      const r = await svc.createSubQuestion(pid(req), req.body, uid(req), ip(req));
      res.status(201).json(successResponse(r, 'Sub-pregunta creada exitosamente'));
    } catch (e) { next(e); }
  }
  async updateSubQuestion(req: Request, res: Response, next: NextFunction) {
    try {
      const r = await svc.updateSubQuestion(pid(req), req.body, uid(req), ip(req));
      res.json(successResponse(r, 'Sub-pregunta actualizada exitosamente'));
    } catch (e) { next(e); }
  }
  async deleteSubQuestion(req: Request, res: Response, next: NextFunction) {
    try {
      const r = await svc.deleteSubQuestion(pid(req), uid(req), ip(req));
      res.json(successResponse(r, 'Sub-pregunta eliminada exitosamente'));
    } catch (e) { next(e); }
  }
}

export const templateAdminController = new TemplateAdminController();
