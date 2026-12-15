import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { prisma } from '../../config/prisma.js';
import { successResponse } from '../../shared/dto/response.dto.js';

export const statsRouter: Router = Router();

statsRouter.use(authenticate);

statsRouter.get(
  '/dashboard',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  async (_req, res, next) => {
    try {
      const [
        clientsActive,
        usersActive,
        projectsByStatus,
        recentProjects,
      ] = await Promise.all([
        prisma.client.count({ where: { deletedAt: null } }),
        prisma.user.count({ where: { deletedAt: null, isActive: true } }),
        prisma.auditProject.groupBy({
          by: ['status'],
          where: { deletedAt: null },
          _count: { _all: true },
        }),
        prisma.auditProject.findMany({
          where: { deletedAt: null },
          orderBy: { updatedAt: 'desc' },
          take: 5,
          select: {
            id: true,
            name: true,
            status: true,
            updatedAt: true,
            client: { select: { id: true, businessName: true } },
          },
        }),
      ]);

      const statusCounts: Record<string, number> = {
        PLANIFICACION: 0,
        EN_PROGRESO: 0,
        EN_REVISION: 0,
        APROBADO: 0,
        CERRADO: 0,
      };
      for (const row of projectsByStatus) {
        statusCounts[row.status] = row._count._all;
      }

      const projectsTotal = Object.values(statusCounts).reduce((a, b) => a + b, 0);

      res.json(
        successResponse(
          {
            clientsActive,
            usersActive,
            projectsTotal,
            projectsByStatus: statusCounts,
            recentProjects,
          },
          'Estadísticas obtenidas',
        ),
      );
    } catch (err) {
      next(err);
    }
  },
);
