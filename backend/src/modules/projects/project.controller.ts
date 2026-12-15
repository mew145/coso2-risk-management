import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { projectService } from './project.service.js';
import type {
  CreateProjectInput,
  UpdateProjectInput,
  ChangeStatusInput,
  ChangeReportStageInput,
  AssignTeamInput,
  ProjectQueryInput,
} from './project.dto.js';
import type { ProjectStatus, ReportStage } from '../../generated/prisma/client.js';

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}

export class ProjectController {
  async findAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = req.query as unknown as ProjectQueryInput;
      const filters = {
        ...(query.search && { search: query.search }),
        ...(query.status && { status: query.status }),
        ...(query.clientId && { clientId: query.clientId }),
      };
      const { userId, role } = getUser(req);
      const result = await projectService.findProjects(filters, query.cursor, query.limit, userId, role);
      res.json(successResponse(result, 'Proyectos obtenidos exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as CreateProjectInput;
      const { userId } = getUser(req);
      const ipAddress = Array.isArray(req.ip) ? req.ip[0] : req.ip;
      const project = await projectService.createProject(dto, userId, ipAddress);
      res.status(201).json(successResponse(project, 'Proyecto creado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async findById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { userId, role } = getUser(req);
      const project = await projectService.findById(id, userId, role);
      res.json(successResponse(project, 'Proyecto obtenido exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as UpdateProjectInput;
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const ipAddress = Array.isArray(req.ip) ? req.ip[0] : req.ip;
      const project = await projectService.updateProject(id, dto, userId, ipAddress);
      res.json(successResponse(project, 'Proyecto actualizado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async changeStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { status } = req.body as ChangeStatusInput;
      const { userId, role } = getUser(req);
      const id = req.params.id as string;
      const ipAddress = Array.isArray(req.ip) ? req.ip[0] : req.ip;
      const project = await projectService.changeProjectStatus(id, status as ProjectStatus, userId, ipAddress, role);
      res.json(successResponse(project, 'Estado del proyecto actualizado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async changeReportStage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { stage, comment } = req.body as ChangeReportStageInput;
      const { userId, role } = getUser(req);
      const id = req.params.id as string;
      const ipAddress = Array.isArray(req.ip) ? req.ip[0] : req.ip;
      const project = await projectService.changeReportStage(id, stage as ReportStage, userId, ipAddress, comment, role);
      res.json(successResponse(project, 'Etapa del informe actualizada exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async assignTeam(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as AssignTeamInput;
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const ipAddress = Array.isArray(req.ip) ? req.ip[0] : req.ip;
      const project = await projectService.assignTeam(id, dto, userId, ipAddress);
      res.json(successResponse(project, 'Equipo asignado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async getTeam(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { userId, role } = getUser(req);
      const team = await projectService.getProjectTeam(id, userId, role);
      res.json(successResponse(team, 'Equipo del proyecto obtenido exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const ipAddress = Array.isArray(req.ip) ? req.ip[0] : req.ip;
      await projectService.deleteProject(id, userId, ipAddress);
      res.json(successResponse(null, 'Proyecto eliminado exitosamente'));
    } catch (err) {
      next(err);
    }
  }
}

export const projectController = new ProjectController();
