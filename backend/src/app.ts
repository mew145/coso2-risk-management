import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import passport from 'passport';
import { corsOptions } from './config/cors.js';
import { globalErrorHandler } from './shared/errors/appError.js';
import { successResponse } from './shared/dto/response.dto.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { userRouter } from './modules/users/user.routes.js';

export const app = express();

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

// Global error handler (must be last)
app.use(globalErrorHandler);
