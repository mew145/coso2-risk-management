import type { OAuthProvider } from '../../../generated/prisma/enums.js';
import { prisma } from '../../../config/prisma.js';
import { authService, type SessionInfo } from '../auth.service.js';
import { AppError } from '../../../shared/errors/appError.js';
import { writeAuditLog } from '../../../shared/utils/audit.js';

export interface OAuthProfile {
  provider: OAuthProvider;
  providerAccountId: string;
  email: string;
  displayName?: string;
  avatarUrl?: string;
}

/**
 * Lógica compartida de vinculación OAuth:
 * 1. Buscar usuario pre-registrado por email.
 * 2. Si no existe o está inactivo → rechazar (no hay auto-registro).
 * 3. Si existe, vincular OAuthAccount si aún no está vinculada.
 * 4. Crear sesión y retornar tokens.
 */
export async function handleOAuthLogin(
  profile: OAuthProfile,
  sessionInfo: SessionInfo,
) {
  const user = await prisma.user.findUnique({
    where: { email: profile.email },
  });

  if (!user) {
    throw AppError.unauthorized(
      'No existe una cuenta pre-registrada con este correo electrónico. Contacte al administrador.',
    );
  }

  if (!user.isActive || user.deletedAt) {
    throw AppError.unauthorized('Cuenta desactivada');
  }

  // Vincular OAuthAccount si no existe aún para este proveedor + providerAccountId
  const existingOAuth = await prisma.oAuthAccount.findUnique({
    where: {
      provider_providerAccountId: {
        provider: profile.provider,
        providerAccountId: profile.providerAccountId,
      },
    },
  });

  if (!existingOAuth) {
    await prisma.oAuthAccount.create({
      data: {
        userId: user.id,
        provider: profile.provider,
        providerAccountId: profile.providerAccountId,
      },
    });
  }

  // Set avatar from OAuth provider if user has none
  if (profile.avatarUrl && !user.avatarUrl) {
    await prisma.user.update({
      where: { id: user.id },
      data: { avatarUrl: profile.avatarUrl },
    });
  }

  // OAuth provider already verified the email, mark it as verified
  if (!user.emailVerified) {
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: new Date() },
    });
  }

  // Crear sesión y generar tokens usando el método público del authService
  const tokenPair = await authService.createSessionForOAuth(user.id, user.role, sessionInfo);

  // Registrar login OAuth en pista de auditoría
  // Ruido de sesión → bestEffort (no bloquea el login si la auditoría falla)
  await writeAuditLog(
    {
      userId: user.id,
      action: 'LOGIN',
      entityType: 'User',
      entityId: user.id,
      ipAddress: sessionInfo.ipAddress ?? null,
      metadata: { provider: profile.provider },
      actor: { name: user.fullName ?? null, email: user.email ?? null, role: user.role ?? null },
    },
    { bestEffort: true },
  );

  return tokenPair;
}
