import fs from 'fs';
import path from 'path';
import { createReadStream } from 'fs';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { UPLOADS_DIR } from '../../config/storage.js';
import { validateMagicBytes } from '../../shared/utils/magicBytes.js';

const fileSelect = {
  id: true,
  entityType: true,
  entityId: true,
  originalName: true,
  storedName: true,
  mimeType: true,
  sizeBytes: true,
  createdAt: true,
  uploadedBy: { select: { id: true, fullName: true } },
} as const;

export class FileService {
  async uploadFile(
    entityType: string,
    entityId: string,
    file: Express.Multer.File,
    userId: string,
    ipAddress?: string,
  ) {
    // Defensa anti-spoof: validar firma binaria contra MIME declarado
    const validMagic = await validateMagicBytes(file.path, file.mimetype);
    if (!validMagic) {
      try { fs.unlinkSync(file.path); } catch { /* ignore */ }
      throw AppError.badRequest('El contenido del archivo no coincide con el tipo declarado');
    }

    const record = await prisma.fileRecord.create({
      data: {
        entityType,
        entityId,
        originalName: file.originalname,
        storedName: file.filename,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        storagePath: file.path,
        uploadedById: userId,
      },
      select: fileSelect,
    });

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'CREATE',
        entityType: 'FileRecord',
        entityId: record.id,
        newValues: { entityType, entityId, originalName: file.originalname, mimeType: file.mimetype, sizeBytes: file.size },
        ipAddress: ipAddress ?? null,
      },
    });

    return record;
  }

  async listFiles(entityType: string, entityId: string) {
    return prisma.fileRecord.findMany({
      where: { entityType, entityId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      select: fileSelect,
    });
  }

  async getFileForDownload(id: string) {
    const record = await prisma.fileRecord.findUnique({
      where: { id },
      select: { id: true, originalName: true, storedName: true, mimeType: true, storagePath: true, deletedAt: true },
    });

    if (!record || record.deletedAt) throw AppError.notFound('Archivo no encontrado');

    // Path traversal guard: ensure resolved path stays within UPLOADS_DIR
    const resolved = path.resolve(record.storagePath);
    const uploadsRoot = path.resolve(UPLOADS_DIR);
    if (!resolved.startsWith(uploadsRoot + path.sep) && resolved !== uploadsRoot) {
      throw AppError.forbidden('Acceso denegado');
    }

    if (!fs.existsSync(resolved)) {
      throw AppError.notFound('Archivo no encontrado en disco');
    }

    return {
      stream: createReadStream(resolved),
      originalName: record.originalName,
      mimeType: record.mimeType,
    };
  }

  async deleteFile(id: string, userId: string, userRole: string, ipAddress?: string) {
    const record = await prisma.fileRecord.findUnique({
      where: { id },
      select: { id: true, uploadedById: true, storagePath: true, deletedAt: true, entityType: true, entityId: true, originalName: true },
    });

    if (!record || record.deletedAt) throw AppError.notFound('Archivo no encontrado');

    const isOwner = record.uploadedById === userId;
    const isPrivileged = userRole === 'ADMIN' || userRole === 'GERENTE';
    if (!isOwner && !isPrivileged) throw AppError.forbidden('No tiene permisos para eliminar este archivo');

    await prisma.fileRecord.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    // Remove physical file
    try { fs.unlinkSync(record.storagePath); } catch { /* already missing, ok */ }

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'DELETE',
        entityType: 'FileRecord',
        entityId: id,
        previousValues: { entityType: record.entityType, entityId: record.entityId, originalName: record.originalName },
        ipAddress: ipAddress ?? null,
      },
    });
  }
}

export const fileService = new FileService();
