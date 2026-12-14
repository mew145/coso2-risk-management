import fs from 'fs';
import path from 'path';
import { createReadStream } from 'fs';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import { UPLOADS_DIR } from '../../config/storage.js';
import { validateMagicBytes } from '../../shared/utils/magicBytes.js';
import { assertProjectAccess } from '../../shared/utils/access.js';
import { FILE_ENTITY_TYPES, type FileEntityType } from './file.dto.js';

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
  /** Resuelve el proyecto dueño de la entidad (null si la entidad no existe). */
  async resolveProjectId(entityType: string, entityId: string): Promise<string | null> {
    if (!(FILE_ENTITY_TYPES as readonly string[]).includes(entityType)) {
      throw AppError.badRequest('Tipo de entidad no válido');
    }
    switch (entityType as FileEntityType) {
      case 'AuditProject': {
        const p = await prisma.auditProject.findFirst({ where: { id: entityId, deletedAt: null }, select: { id: true } });
        return p?.id ?? null;
      }
      case 'QuestionnaireInstance': {
        const i = await prisma.questionnaireInstance.findFirst({ where: { id: entityId, deletedAt: null }, select: { projectId: true } });
        return i?.projectId ?? null;
      }
      case 'QuestionResponse': {
        const r = await prisma.questionResponse.findFirst({
          where: { id: entityId, instance: { deletedAt: null } },
          select: { instance: { select: { projectId: true } } },
        });
        return r?.instance.projectId ?? null;
      }
      case 'Risk': {
        const r = await prisma.risk.findFirst({ where: { id: entityId, deletedAt: null }, select: { projectId: true } });
        return r?.projectId ?? null;
      }
      case 'KRI': {
        const k = await prisma.kRI.findFirst({ where: { id: entityId, deletedAt: null }, select: { projectId: true } });
        return k?.projectId ?? null;
      }
      case 'ControlDeficiency': {
        const d = await prisma.controlDeficiency.findFirst({
          where: { id: entityId, deletedAt: null, instance: { deletedAt: null } },
          select: { instance: { select: { projectId: true } } },
        });
        return d?.instance.projectId ?? null;
      }
      case 'SamplingProcedure': {
        const sp = await prisma.samplingProcedure.findFirst({
          where: { id: entityId, deletedAt: null, instance: { deletedAt: null } },
          select: { instance: { select: { projectId: true } } },
        });
        return sp?.instance.projectId ?? null;
      }
      default:
        return null;
    }
  }

  /** Verifica que el usuario tenga acceso al proyecto dueño de la entidad. */
  async assertEntityAccess(entityType: string, entityId: string, userId: string, role: string): Promise<void> {
    const projectId = await this.resolveProjectId(entityType, entityId);
    if (!projectId) throw AppError.notFound('Entidad asociada no encontrada');
    await assertProjectAccess(projectId, userId, role);
  }

  async uploadFile(
    entityType: string,
    entityId: string,
    file: Express.Multer.File,
    userId: string,
    role: string,
    ipAddress?: string,
  ) {
    // Tenancy: el archivo ya está en disco (multer) → si no hay acceso, borrarlo
    try {
      await this.assertEntityAccess(entityType, entityId, userId, role);
    } catch (err) {
      try { fs.unlinkSync(file.path); } catch { /* ignore */ }
      throw err;
    }

    // Defensa anti-spoof: validar firma binaria contra MIME declarado
    const validMagic = await validateMagicBytes(file.path, file.mimetype);
    if (!validMagic) {
      try { fs.unlinkSync(file.path); } catch { /* ignore */ }
      throw AppError.badRequest('El contenido del archivo no coincide con el tipo declarado');
    }

    // Registro + AuditLog atómicos; si fallan, el archivo subido queda huérfano → se elimina
    let record;
    try {
      record = await prisma.$transaction(async (tx) => {
        const created = await tx.fileRecord.create({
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
        await writeAuditLog(
          {
            userId,
            action: 'CREATE',
            entityType: 'FileRecord',
            entityId: created.id,
            newValues: { entityType, entityId, originalName: file.originalname, mimeType: file.mimetype, sizeBytes: file.size },
            ipAddress: ipAddress ?? null,
          },
          { tx },
        );
        return created;
      });
    } catch (err) {
      try { fs.unlinkSync(file.path); } catch { /* ignore */ }
      throw err;
    }

    return record;
  }

  async listFiles(entityType: string, entityId: string, userId: string, role: string) {
    await this.assertEntityAccess(entityType, entityId, userId, role);
    return prisma.fileRecord.findMany({
      where: { entityType, entityId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      select: fileSelect,
    });
  }

  async getFileForDownload(id: string, userId: string, role: string) {
    const record = await prisma.fileRecord.findUnique({
      where: { id },
      select: {
        id: true,
        originalName: true,
        storedName: true,
        mimeType: true,
        storagePath: true,
        deletedAt: true,
        entityType: true,
        entityId: true,
      },
    });

    if (!record || record.deletedAt) throw AppError.notFound('Archivo no encontrado');

    // Tenancy: acceso al proyecto dueño de la entidad
    await this.assertEntityAccess(record.entityType, record.entityId, userId, role);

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
    await this.assertEntityAccess(record.entityType, record.entityId, userId, userRole);

    const isOwner = record.uploadedById === userId;
    const isPrivileged = userRole === 'ADMIN' || userRole === 'GERENTE';
    if (!isOwner && !isPrivileged) throw AppError.forbidden('No tiene permisos para eliminar este archivo');

    // Soft delete SOLO lógico: el archivo físico se CONSERVA (evidencia de auditoría
    // recuperable; COSO exige trazabilidad). Purga física = proceso de retención aparte.
    const deletedAt = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.fileRecord.update({ where: { id }, data: { deletedAt } });
      await writeAuditLog(
        {
          userId,
          action: 'DELETE',
          entityType: 'FileRecord',
          entityId: id,
          previousValues: { entityType: record.entityType, entityId: record.entityId, originalName: record.originalName },
          newValues: { deletedAt: deletedAt.toISOString(), physicalFileRetained: true },
          ipAddress: ipAddress ?? null,
        },
        { tx },
      );
    });
  }
}

export const fileService = new FileService();
