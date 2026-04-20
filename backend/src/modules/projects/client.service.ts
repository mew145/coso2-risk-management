import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { clientRepository } from './client.repository.js';
import type { CreateClientInput, UpdateClientInput } from './client.dto.js';

export class ClientService {
  async createClient(dto: CreateClientInput, userId: string, ipAddress?: string) {
    const existing = await clientRepository.findByNit(dto.nit);
    if (existing) {
      throw AppError.conflict('Ya existe una empresa con este NIT');
    }

    const client = await clientRepository.create(dto);

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'CREATE',
        entityType: 'Client',
        entityId: client.id,
        newValues: { businessName: dto.businessName, nit: dto.nit },
        ipAddress: ipAddress ?? null,
      },
    });

    return client;
  }

  async updateClient(id: string, dto: UpdateClientInput, userId: string, ipAddress?: string) {
    const existing = await clientRepository.findById(id);
    if (!existing) {
      throw AppError.notFound('Empresa no encontrada');
    }

    if (dto.nit && dto.nit !== existing.nit) {
      const nitTaken = await clientRepository.findByNit(dto.nit);
      if (nitTaken) {
        throw AppError.conflict('Ya existe una empresa con este NIT');
      }
    }

    const previousValues: Record<string, string | null> = {};
    const newValues: Record<string, string | null> = {};

    for (const key of ['businessName', 'nit', 'address', 'sector', 'contactPerson', 'phone', 'email'] as const) {
      if (dto[key] !== undefined && dto[key] !== existing[key]) {
        previousValues[key] = (existing[key] as string | null) ?? null;
        newValues[key] = (dto[key] as string | null) ?? null;
      }
    }

    const client = await clientRepository.update(id, dto);

    if (Object.keys(newValues).length > 0) {
      await prisma.auditLog.create({
        data: {
          userId,
          action: 'UPDATE',
          entityType: 'Client',
          entityId: id,
          previousValues,
          newValues,
          ipAddress: ipAddress ?? null,
        },
      });
    }

    return client;
  }

  async deleteClient(id: string, userId: string, ipAddress?: string) {
    const existing = await clientRepository.findById(id);
    if (!existing) {
      throw AppError.notFound('Empresa no encontrada');
    }

    const hasProjects = await clientRepository.hasProjects(id);
    if (hasProjects) {
      throw AppError.badRequest('No se puede eliminar una empresa con proyectos asociados');
    }

    await clientRepository.softDelete(id);

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'DELETE',
        entityType: 'Client',
        entityId: id,
        previousValues: { businessName: existing.businessName, nit: existing.nit },
        newValues: { deletedAt: new Date().toISOString() },
        ipAddress: ipAddress ?? null,
      },
    });
  }

  async findClients(search?: string, cursor?: string, limit = 25) {
    return clientRepository.findAll(search, cursor, limit);
  }

  async findById(id: string) {
    const client = await clientRepository.findByIdWithProjects(id);
    if (!client) {
      throw AppError.notFound('Empresa no encontrada');
    }
    return client;
  }
}

export const clientService = new ClientService();
