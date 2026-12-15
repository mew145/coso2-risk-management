import bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import { sendEmail } from '../../shared/utils/email.js';
import { invalidateUserSessionsCache } from '../../shared/utils/session-cache.js';
import { userRepository, type UserFilters } from './user.repository.js';
import type { CreateUserInput, UpdateUserInput, UpdateProfileInput } from './user.dto.js';
import type { Role } from '../../generated/prisma/client.js';

const BCRYPT_COST_FACTOR = 12;
const ACTIVATION_TOKEN_EXPIRY_MS = 24 * 60 * 60 * 1000; // 24 hours

export class UserService {
  /**
   * Create a new user (Admin only).
   * - If password provided: hash it and send welcome email with activation link (24h expiry).
   * - If useOAuth: pre-register email for automatic OAuth linking.
   */
  async create(dto: CreateUserInput, adminId: string, ipAddress?: string): Promise<unknown> {
    const existing = await userRepository.findByEmail(dto.email);
    if (existing) {
      throw AppError.conflict('Ya existe un usuario con este correo electrónico');
    }

    let passwordHash: string | undefined;

    if (dto.password) {
      passwordHash = await bcrypt.hash(dto.password, BCRYPT_COST_FACTOR);
    }

    // Mutación + AuditLog atómicos (si la auditoría falla, el usuario no se crea)
    const user = await prisma.$transaction(async (tx) => {
      const created = await userRepository.create(
        {
          email: dto.email,
          fullName: dto.fullName,
          role: dto.role as Role,
          isActive: dto.isActive,
          passwordHash,
        },
        tx,
      );

      await writeAuditLog(
        {
          userId: adminId,
          action: 'CREATE',
          entityType: 'User',
          entityId: created.id,
          newValues: { email: dto.email, fullName: dto.fullName, role: dto.role, isActive: dto.isActive },
          ipAddress: ipAddress ?? null,
        },
        { tx },
      );

      return created;
    });

    // Email de bienvenida con link de activación (post-commit: no debe revertir el alta)
    if (dto.password) {
      await this.sendWelcomeEmail(user.id, dto.email, dto.fullName);
    }

    return user;
  }

  /**
   * Update user details (Admin only).
   */
  async update(id: string, dto: UpdateUserInput, adminId: string, ipAddress?: string): Promise<unknown> {
    const existing = await userRepository.findById(id);
    if (!existing) {
      throw AppError.notFound('Usuario no encontrado');
    }

    if (dto.email && dto.email !== existing.email) {
      const emailTaken = await userRepository.findByEmail(dto.email);
      if (emailTaken) {
        throw AppError.conflict('Ya existe un usuario con este correo electrónico');
      }
    }

    // Un ADMIN no puede cambiar su propio rol ni desactivarse por esta vía
    // (evita auto-bloqueo y escalamiento/degradación sin un segundo administrador).
    if (id === adminId) {
      if (dto.role !== undefined && dto.role !== existing.role) {
        throw AppError.forbidden('No puedes cambiar tu propio rol');
      }
      if (dto.isActive !== undefined && dto.isActive !== existing.isActive) {
        throw AppError.forbidden('No puedes activar/desactivar tu propia cuenta');
      }
    }

    const previousValues: Record<string, string | boolean | null> = {};
    const newValues: Record<string, string | boolean | null> = {};

    for (const key of ['fullName', 'email', 'role', 'isActive'] as const) {
      if (dto[key] !== undefined && dto[key] !== existing[key]) {
        previousValues[key] = existing[key] as string | boolean | null;
        newValues[key] = dto[key] as string | boolean | null;
      }
    }

    // Cambio de rol o de estado → revocar sesiones (los refresh tokens viejos
    // dejan de servir y el usuario re-inicia con el rol/estado vigente).
    const privilegeChanged = 'role' in newValues || 'isActive' in newValues;

    // Update + revocación de sesiones + AuditLog atómicos
    const updated = await prisma.$transaction(async (tx) => {
      const user = await userRepository.update(
        id,
        {
          ...(dto.fullName !== undefined && { fullName: dto.fullName }),
          ...(dto.email !== undefined && { email: dto.email }),
          ...(dto.role !== undefined && { role: dto.role as Role }),
          ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        },
        tx,
      );

      let sessionsRevoked = 0;
      if (privilegeChanged) {
        sessionsRevoked = (await userRepository.revokeAllSessions(id, tx)).count;
      }

      if (Object.keys(newValues).length > 0) {
        await writeAuditLog(
          {
            userId: adminId,
            action: 'UPDATE',
            entityType: 'User',
            entityId: id,
            previousValues,
            newValues,
            ipAddress: ipAddress ?? null,
            ...(privilegeChanged && { metadata: { sessionsRevoked } }),
          },
          { tx },
        );
      }

      return user;
    });

    // Post-commit: los access tokens vigentes del usuario dejan de valer de inmediato
    if (privilegeChanged) await invalidateUserSessionsCache(id);

    return updated;
  }

  /**
   * Deactivate user: soft delete + revoke all active refresh tokens.
   */
  async deactivate(id: string, adminId: string, ipAddress?: string): Promise<void> {
    const existing = await userRepository.findById(id);
    if (!existing) {
      throw AppError.notFound('Usuario no encontrado');
    }

    if (id === adminId) {
      throw AppError.badRequest('No puedes desactivar tu propia cuenta');
    }

    // Soft delete + revocación de sesiones + AuditLog atómicos
    await prisma.$transaction(async (tx) => {
      await userRepository.softDelete(id, tx);
      const { count: sessionsRevoked } = await userRepository.revokeAllSessions(id, tx);

      await writeAuditLog(
        {
          userId: adminId,
          action: 'DELETE',
          entityType: 'User',
          entityId: id,
          previousValues: { isActive: existing.isActive, deletedAt: existing.deletedAt },
          newValues: { isActive: false, deletedAt: new Date().toISOString() },
          ipAddress: ipAddress ?? null,
          metadata: { sessionsRevoked },
        },
        { tx },
      );
    });

    // Post-commit: invalidar cache de sesiones del usuario desactivado
    await invalidateUserSessionsCache(id);
  }

  /**
   * Find user by ID.
   */
  async findById(id: string): Promise<unknown> {
    const user = await userRepository.findById(id);
    if (!user) {
      throw AppError.notFound('Usuario no encontrado');
    }
    // hasPassword + proveedores OAuth (sin exponer el hash) — para Configuración
    const cred = await prisma.user.findUnique({
      where: { id },
      select: { passwordHash: true, oauthAccounts: { select: { provider: true } } },
    });
    return {
      ...user,
      hasPassword: !!cred?.passwordHash,
      oauthProviders: cred?.oauthAccounts.map((o) => o.provider) ?? [],
    };
  }

  /**
   * Find all users with cursor-based pagination and filters.
   */
  async findAll(filters: UserFilters, cursor?: string, limit = 25) {
    return userRepository.findAll(filters, cursor, limit);
  }

  /**
   * Usuarios asignables (selectores de equipo/auditor). Solo activos y no
   * eliminados, campos mínimos, ordenados por nombre, tope 200. Lectura: sin AuditLog.
   */
  async findAssignable(roles?: Role[]) {
    return userRepository.findAssignable(roles);
  }

  /**
   * Update user role (Admin only). Logs role change in audit trail.
   */
  async updateRole(
    id: string,
    newRole: string,
    adminId: string,
    ipAddress?: string,
  ): Promise<unknown> {
    const existing = await userRepository.findById(id);
    if (!existing) {
      throw AppError.notFound('Usuario no encontrado');
    }

    if (id === adminId) {
      throw AppError.badRequest('No puedes cambiar tu propio rol');
    }

    const previousRole = existing.role;

    if (previousRole === newRole) {
      throw AppError.badRequest('El usuario ya tiene este rol asignado');
    }

    // Cambio de rol + revocación de sesiones + AuditLog atómicos
    const updated = await prisma.$transaction(async (tx) => {
      const user = await userRepository.update(id, { role: newRole as Role }, tx);
      // Rol nuevo → revocar sesiones para que no sigan operando con el rol anterior
      const { count: sessionsRevoked } = await userRepository.revokeAllSessions(id, tx);

      await writeAuditLog(
        {
          userId: adminId,
          action: 'UPDATE',
          entityType: 'User',
          entityId: id,
          previousValues: { role: previousRole },
          newValues: { role: newRole },
          ipAddress: ipAddress ?? null,
          metadata: { type: 'role_change', adminId, sessionsRevoked },
        },
        { tx },
      );

      return user;
    });

    // Post-commit: el rol anterior deja de valer de inmediato
    await invalidateUserSessionsCache(id);

    return updated;
  }

  /**
   * Update own profile (any authenticated user).
   */
  async updateProfile(id: string, dto: UpdateProfileInput, ipAddress?: string): Promise<unknown> {
    const existing = await userRepository.findById(id);
    if (!existing) {
      throw AppError.notFound('Usuario no encontrado');
    }

    const previousValues: Record<string, string | null> = {};
    const newValues: Record<string, string | null> = {};
    for (const key of ['fullName', 'avatarUrl'] as const) {
      if (dto[key] !== undefined && dto[key] !== existing[key]) {
        previousValues[key] = (existing[key] as string | null) ?? null;
        newValues[key] = (dto[key] as string | null) ?? null;
      }
    }

    // Update de perfil + AuditLog atómicos
    return prisma.$transaction(async (tx) => {
      const user = await userRepository.update(
        id,
        {
          ...(dto.fullName !== undefined && { fullName: dto.fullName }),
          ...(dto.avatarUrl !== undefined && { avatarUrl: dto.avatarUrl }),
        },
        tx,
      );

      if (Object.keys(newValues).length > 0) {
        await writeAuditLog(
          {
            userId: id,
            action: 'UPDATE',
            entityType: 'User',
            entityId: id,
            previousValues,
            newValues,
            ...(ipAddress !== undefined && { ipAddress }),
            metadata: { type: 'profile_update' },
          },
          { tx },
        );
      }

      return user;
    });
  }

  /**
   * GDPR data export: dump JSON con todos los datos personales del usuario.
   * Incluye: profile, sessions activas, audit logs propios, notifications,
   * OAuth accounts vinculadas, password reset tokens, totp backup codes (hashes).
   * Excluye: passwordHash, totpSecret (secretos no se exportan).
   */
  async exportUserData(userId: string): Promise<Record<string, unknown>> {
    const [user, sessions, oauthAccounts, notifications, auditLogs, invitations, totpBackupCodes, projectsManaged, projectsSupervised, projectsAsAuditor] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true, email: true, fullName: true, avatarUrl: true, role: true,
          isActive: true, emailVerified: true, totpEnabled: true,
          createdAt: true, updatedAt: true,
        },
      }),
      prisma.session.findMany({
        where: { userId },
        select: { id: true, deviceInfo: true, browserInfo: true, ipAddress: true, createdAt: true, lastAccessAt: true, expiresAt: true },
      }),
      prisma.oAuthAccount.findMany({
        where: { userId },
        select: { id: true, provider: true, providerAccountId: true, createdAt: true },
      }),
      prisma.notification.findMany({
        where: { userId },
        select: { id: true, type: true, title: true, message: true, isRead: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 1000,
      }),
      prisma.auditLog.findMany({
        where: { userId },
        select: { id: true, action: true, entityType: true, entityId: true, ipAddress: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 5000,
      }),
      prisma.invitationToken.findMany({
        where: { userId },
        select: { id: true, email: true, expiresAt: true, usedAt: true, createdAt: true },
      }),
      prisma.totpBackupCode.findMany({
        where: { userId },
        select: { id: true, usedAt: true, createdAt: true },
      }),
      prisma.auditProject.findMany({
        where: { managerId: userId, deletedAt: null },
        select: { id: true, name: true, status: true, createdAt: true },
      }),
      prisma.auditProject.findMany({
        where: { supervisorId: userId, deletedAt: null },
        select: { id: true, name: true, status: true, createdAt: true },
      }),
      prisma.projectAuditor.findMany({
        where: { auditorId: userId },
        select: { project: { select: { id: true, name: true, status: true } } },
      }),
    ]);

    return {
      meta: {
        exportedAt: new Date().toISOString(),
        format: 'json',
        version: 1,
        notice: 'Exportación de datos personales según derecho de acceso (GDPR/Ley 1581 Bolivia)',
      },
      profile: user,
      sessions,
      oauthAccounts,
      notifications,
      auditLogs,
      invitations,
      totpBackupCodes,
      projectsManaged,
      projectsSupervised,
      projectsAsAuditor: projectsAsAuditor.map((pa) => pa.project),
    };
  }

  // ── Private helpers ──────────────────────────────────────────────────

  /**
   * Send welcome email with activation link (24h expiry).
   */
  private async sendWelcomeEmail(userId: string, email: string, fullName: string): Promise<void> {
    const rawToken = randomUUID();
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + ACTIVATION_TOKEN_EXPIRY_MS);

    await prisma.passwordResetToken.create({
      data: { userId, tokenHash, expiresAt },
    });

    const activationUrl = `${env.FRONTEND_URL}/auth/activate?token=${rawToken}`;
    const { subject, html } = buildWelcomeEmail(fullName, activationUrl);

    try {
      await sendEmail({ to: email, subject, html });
    } catch {
      // Don't fail user creation if email sending fails
    }
  }
}

function buildWelcomeEmail(fullName: string, activationUrl: string): { subject: string; html: string } {
  return {
    subject: 'Bienvenido al Sistema COSO II — Delta Consult',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #1B3A5C;">¡Bienvenido, ${fullName}!</h2>
        <p>Se ha creado tu cuenta en el Sistema Experto de Auditoría COSO II de Delta Consult.</p>
        <p>Haz clic en el siguiente enlace para activar tu cuenta y establecer tu contraseña:</p>
        <p><a href="${activationUrl}" style="display: inline-block; padding: 12px 24px; background-color: #E8A838; color: #fff; text-decoration: none; border-radius: 4px;">Activar cuenta</a></p>
        <p>Este enlace expira en <strong>24 horas</strong>.</p>
        <hr style="border: none; border-top: 1px solid #ddd; margin: 24px 0;" />
        <p style="color: #888; font-size: 12px;">Delta Consult Ltda.</p>
      </div>
    `,
  };
}

export const userService = new UserService();
