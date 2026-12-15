import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { AppError } from '../../shared/errors/appError.js';
import { validateMagicBytes } from '../../shared/utils/magicBytes.js';
import { UPLOADS_DIR } from '../../config/storage.js';
import { userService } from './user.service.js';
import type {
  CreateUserInput,
  UpdateUserInput,
  UpdateProfileInput,
  UpdateRoleInput,
  UserQueryInput,
  AssignableUsersQueryInput,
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
   * GET /users/assignable — Usuarios activos asignables (ADMIN, GERENTE, SUPERVISOR)
   */
  async findAssignable(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = req.query as unknown as AssignableUsersQueryInput;
      const users = await userService.findAssignable(query.role);
      res.json(successResponse(users, 'Usuarios asignables obtenidos exitosamente'));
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
   * GET /users/me/export — GDPR data export (right to access).
   * Genera JSON con todos los datos personales del usuario.
   */
  async exportMyData(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const data = await userService.exportUserData(userId);
      const stamp = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="datos-personales-${stamp}.json"`);
      res.send(JSON.stringify(data, null, 2));
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /users/me/avatar — Upload avatar image (any authenticated user)
   */
  async uploadAvatar(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.file) {
        res.status(400).json({ success: false, message: 'No se recibió ninguna imagen', errors: [], data: null });
        return;
      }

      // Defensa anti-spoof: verificar magic bytes coinciden con MIME declarado
      const avatarFullPath = path.resolve(UPLOADS_DIR, 'avatars', req.file.filename);
      const validMagic = await validateMagicBytes(avatarFullPath, req.file.mimetype);
      if (!validMagic) {
        try { fs.unlinkSync(avatarFullPath); } catch { /* ignore */ }
        throw AppError.badRequest('El contenido del archivo no coincide con el tipo declarado');
      }

      const { userId } = getUser(req);
      const avatarPath = `/uploads/avatars/${req.file.filename}`;
      const user = await userService.updateProfile(userId, { avatarUrl: avatarPath });
      res.json(successResponse(user, 'Avatar actualizado exitosamente'));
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
