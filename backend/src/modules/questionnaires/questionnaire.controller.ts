import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import { questionnaireService } from './questionnaire.service.js';

export class QuestionnaireController {
  async list(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const templates = await questionnaireService.listTemplates();
      res.json(successResponse(templates, 'Cuestionarios obtenidos exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async detail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const formCode = req.params.formCode as string;
      const template = await questionnaireService.getTemplateDetail(formCode);
      res.json(successResponse(template, 'Cuestionario obtenido exitosamente'));
    } catch (err) {
      next(err);
    }
  }
}

export const questionnaireController = new QuestionnaireController();
