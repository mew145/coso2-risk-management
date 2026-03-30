import { rateLimit } from 'express-rate-limit';
import { errorResponse } from '../shared/dto/response.dto.js';

export const authRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json(
      errorResponse('Demasiadas solicitudes. Intenta nuevamente en un minuto.', [
        { code: 'RATE_LIMIT_EXCEEDED', message: 'Límite de solicitudes excedido' },
      ]),
    );
  },
});
