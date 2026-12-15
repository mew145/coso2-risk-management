import { prisma } from '../../config/prisma.js';
import type { Prisma } from '../../generated/prisma/client.js';

/** Cliente Prisma o transacción del llamador (atomicidad mutación+AuditLog). */
type Db = Prisma.TransactionClient;

export class AuthRepository {
  async findUserByEmail(email: string) {
    return prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
  }

  async findUserById(id: string) {
    return prisma.user.findUnique({ where: { id } });
  }

  async findSessionsByUserId(userId: string) {
    return prisma.session.findMany({
      where: { userId },
      orderBy: { lastAccessAt: 'desc' },
      select: {
        id: true,
        deviceInfo: true,
        browserInfo: true,
        ipAddress: true,
        lastAccessAt: true,
        createdAt: true,
        expiresAt: true,
      },
    });
  }

  async findSessionById(id: string) {
    return prisma.session.findUnique({ where: { id } });
  }

  async deleteSession(id: string) {
    return prisma.session.delete({ where: { id } });
  }

  async deleteAllSessionsExcept(userId: string, exceptSessionId: string) {
    return prisma.session.deleteMany({
      where: { userId, id: { not: exceptSessionId } },
    });
  }

  async createPasswordResetToken(data: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }, db: Db = prisma) {
    return db.passwordResetToken.create({ data });
  }

  async findPasswordResetTokenByHash(tokenHash: string) {
    return prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
  }

  async markPasswordResetTokenUsed(id: string) {
    return prisma.passwordResetToken.update({
      where: { id },
      data: { usedAt: new Date() },
    });
  }

  async updateUserPassword(userId: string, passwordHash: string) {
    return prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });
  }
}

export const authRepository = new AuthRepository();
