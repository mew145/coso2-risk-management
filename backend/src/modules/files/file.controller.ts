import fs from 'fs';
import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import { AppError } from '../../shared/errors/appError.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { fileService } from './file.service.js';
import { FileUploadBodyDto, type FileQueryInput } from './file.dto.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}

function getIp(req: Request): string | undefined {
  return Array.isArray(req.ip) ? req.ip[0] : req.ip;
}

function fileIdParam(req: Request): string {
  const { id } = req.params as { id: string };
  if (!UUID_RE.test(id ?? '')) throw AppError.notFound('Archivo no encontrado');
  return id;
}

export class FileController {
  async upload(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.file) {
        res.status(400).json({ success: false, message: 'No se recibió ningún archivo', errors: [], data: null });
        return;
      }
      const parsed = FileUploadBodyDto.safeParse(req.body);
      if (!parsed.success) {
        try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
        throw AppError.badRequest('Datos de entidad inválidos: entityType válido y entityId (UUID) son requeridos');
      }
      const { entityType, entityId } = parsed.data;
      const { userId, role } = getUser(req);
      const record = await fileService.uploadFile(entityType, entityId, req.file, userId, role, getIp(req));
      res.status(201).json(successResponse(record, 'Archivo subido exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { entityType, entityId } = req.query as unknown as FileQueryInput;
      const { userId, role } = getUser(req);
      const files = await fileService.listFiles(entityType, entityId, userId, role);
      res.json(successResponse(files, 'Archivos obtenidos exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async download(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = fileIdParam(req);
      const { userId, role } = getUser(req);
      const { stream, originalName, mimeType } = await fileService.getFileForDownload(id, userId, role);
      stream.on('error', (streamErr) => {
        if (res.headersSent) {
          res.destroy(streamErr);
          return;
        }
        next(AppError.notFound('Archivo no encontrado en disco'));
      });
      res.setHeader('Content-Type', mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      // Solo PDF e imágenes se muestran inline; el resto se fuerza como descarga
      const inline = mimeType === 'application/pdf' || mimeType.startsWith('image/');
      const safeName = encodeURIComponent(originalName);
      res.setHeader(
        'Content-Disposition',
        `${inline ? 'inline' : 'attachment'}; filename="${safeName}"; filename*=UTF-8''${safeName}`,
      );
      stream.pipe(res);
    } catch (err) {
      next(err);
    }
  }

  async remove(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = fileIdParam(req);
      const { userId, role } = getUser(req);
      await fileService.deleteFile(id, userId, role, getIp(req));
      res.json(successResponse(null, 'Archivo eliminado exitosamente'));
    } catch (err) {
      next(err);
    }
  }
}

export const fileController = new FileController();
