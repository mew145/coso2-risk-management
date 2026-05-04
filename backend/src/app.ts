import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import passport from 'passport';
import { corsOptions } from './config/cors.js';
import { globalErrorHandler } from './shared/errors/appError.js';
import { successResponse } from './shared/dto/response.dto.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { userRouter } from './modules/users/user.routes.js';
import { clientRouter } from './modules/projects/client.routes.js';
import { projectRouter } from './modules/projects/project.routes.js';
import { questionnaireRouter } from './modules/questionnaires/questionnaire.routes.js';
import { statsRouter } from './modules/stats/stats.routes.js';
import { expertRouter } from './modules/expert/expert.routes.js';
import { riskRouter } from './modules/risks/risk.routes.js';
import { kriRouter } from './modules/kri/kri.routes.js';
import { reportRouter } from './modules/reports/report.routes.js';
import { auditRouter } from './modules/audit/audit.routes.js';
import { expertAdminRouter } from './modules/expert-admin/expert-admin.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';

export const app: Express = express();

// Security middleware
app.use(helmet());
app.use(cors(corsOptions));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(passport.initialize());

// Health check
app.get('/api/v1/health', (_req, res) => {
  res.json(successResponse({ status: 'ok' }, 'Sistema COSO II funcionando correctamente'));
});

// API routes
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/users', userRouter);
app.use('/api/v1/clients', clientRouter);
app.use('/api/v1/projects', projectRouter);
app.use('/api/v1/questionnaires', questionnaireRouter);
app.use('/api/v1/stats', statsRouter);
app.use('/api/v1/expert', expertRouter);
app.use('/api/v1/risks', riskRouter);
app.use('/api/v1/kri', kriRouter);
app.use('/api/v1/reports', reportRouter);
app.use('/api/v1/audit', auditRouter);
app.use('/api/v1/expert-admin', expertAdminRouter);
app.use('/api/v1/dashboard', dashboardRouter);

// Global error handler (must be last)
app.use(globalErrorHandler);
