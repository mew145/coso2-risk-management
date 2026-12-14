import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { clientService } from './client.service.js';
import type { CreateClientInput, UpdateClientInput, ClientQueryInput } from './client.dto.js';

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}

export class ClientController {
  async findAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = req.query as unknown as ClientQueryInput;
      const { userId, role } = getUser(req);
      const result = await clientService.findClients(query.search, query.cursor, query.limit, userId, role);
      res.json(successResponse(result, 'Empresas obtenidas exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as CreateClientInput;
      const { userId } = getUser(req);
      const ipAddress = Array.isArray(req.ip) ? req.ip[0] : req.ip;
      const client = await clientService.createClient(dto, userId, ipAddress);
      res.status(201).json(successResponse(client, 'Empresa creada exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async findById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { userId, role } = getUser(req);
      const client = await clientService.findById(id, userId, role);
      res.json(successResponse(client, 'Empresa obtenida exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async metrics(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { userId, role } = getUser(req);
      const result = await clientService.getMetrics(id, userId, role);
      res.json(successResponse(result, 'Métricas de la empresa obtenidas exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as UpdateClientInput;
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const ipAddress = Array.isArray(req.ip) ? req.ip[0] : req.ip;
      const client = await clientService.updateClient(id, dto, userId, ipAddress);
      res.json(successResponse(client, 'Empresa actualizada exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const ipAddress = Array.isArray(req.ip) ? req.ip[0] : req.ip;
      await clientService.deleteClient(id, userId, ipAddress);
      res.json(successResponse(null, 'Empresa eliminada exitosamente'));
    } catch (err) {
      next(err);
    }
  }
}

export const clientController = new ClientController();
