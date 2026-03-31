import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { userService } from './user.service.js';
import type {
  CreateUserInput,
  UpdateUserInput,
  UpdateProfileInput,
  UpdateRoleInput,
  UserQueryInput,
} from './user.dto.js';

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}

export class UserController {
  /**
   * GET /users — List users with pagination and filters (Admin only)
   */
  async findAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = req.query as unknown as UserQueryInput;
      const filters = {
        ...(query.role && { role: query.role }),
        ...(query.isActive !== undefined && { isActive: query.isActive }),
        ...(query.search && { search: query.search }),
      };

      const result = await userService.findAll(filters, query.cursor, query.limit);
      res.json(successResponse(result, 'Usuarios obtenidos exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /users — Create a new user (Admin only)
   */
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as CreateUserInput;
      const { userId: adminId } = getUser(req);
      const ipAddress = Array.isArray(req.ip) ? req.ip[0] : req.ip;
      const user = await userService.create(dto, adminId, ipAddress);
      res.status(201).json(successResponse(user, 'Usuario creado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /users/me — Get own profile (any authenticated user)
   */
  async getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const user = await userService.findById(userId);
      res.json(successResponse(user, 'Perfil obtenido exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  /**
   * PUT /users/me — Update own profile (any authenticated user)
   */
  async updateMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as UpdateProfileInput;
      const { userId } = getUser(req);
      const user = await userService.updateProfile(userId, dto);
      res.json(successResponse(user, 'Perfil actualizado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /users/:id — Get user by ID (Admin only)
   */
  async findById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const user = await userService.findById(id);
      res.json(successResponse(user, 'Usuario obtenido exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  /**
   * PUT /users/:id — Update user (Admin only)
   */
  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as UpdateUserInput;
      const { userId: adminId } = getUser(req);
      const id = req.params.id as string;
      const ipAddress = Array.isArray(req.ip) ? req.ip[0] : req.ip;
      const user = await userService.update(id, dto, adminId, ipAddress);
      res.json(successResponse(user, 'Usuario actualizado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  /**
   * PATCH /users/:id/role — Change user role (Admin only)
   */
  async updateRole(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { role } = req.body as UpdateRoleInput;
      const { userId: adminId } = getUser(req);
      const id = req.params.id as string;
      const ipAddress = Array.isArray(req.ip) ? req.ip[0] : req.ip;
      const user = await userService.updateRole(id, role, adminId, ipAddress);
      res.json(successResponse(user, 'Rol actualizado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  /**
   * DELETE /users/:id — Deactivate user (soft delete) (Admin only)
   */
  async deactivate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId: adminId } = getUser(req);
      const id = req.params.id as string;
      const ipAddress = Array.isArray(req.ip) ? req.ip[0] : req.ip;
      await userService.deactivate(id, adminId, ipAddress);
      res.json(successResponse(null, 'Usuario desactivado exitosamente'));
    } catch (err) {
      next(err);
    }
  }
}

export const userController = new UserController();
