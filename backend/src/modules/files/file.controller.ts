import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { fileService } from './file.service.js';
import type { FileQueryInput } from './file.dto.js';

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}

function getIp(req: Request): string | undefined {
  return Array.isArray(req.ip) ? req.ip[0] : req.ip;
}

export class FileController {
  async upload(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.file) {
        res.status(400).json({ success: false, message: 'No se recibió ningún archivo', errors: [], data: null });
        return;
      }
      const { entityType, entityId } = req.body as { entityType: string; entityId: string };
      const { userId } = getUser(req);
      const record = await fileService.uploadFile(entityType, entityId, req.file, userId, getIp(req));
      res.status(201).json(successResponse(record, 'Archivo subido exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { entityType, entityId } = req.query as unknown as FileQueryInput;
      const files = await fileService.listFiles(entityType, entityId);
      res.json(successResponse(files, 'Archivos obtenidos exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async download(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params as { id: string };
      const { stream, originalName, mimeType } = await fileService.getFileForDownload(id);
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(originalName)}"`);
      stream.pipe(res);
    } catch (err) {
      next(err);
    }
  }

  async remove(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params as { id: string };
      const { userId, role } = getUser(req);
      await fileService.deleteFile(id, userId, role, getIp(req));
      res.json(successResponse(null, 'Archivo eliminado exitosamente'));
    } catch (err) {
      next(err);
    }
  }
}

export const fileController = new FileController();
