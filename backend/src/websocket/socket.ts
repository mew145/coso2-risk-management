import type { Server as HttpServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { env } from '../config/env.js';
import { getRedisClient } from '../config/redis.js';
import { logger } from '../shared/utils/logger.js';
import { verifyAccessToken } from '../middleware/auth.middleware.js';

let io: SocketIOServer | null = null;

export function initSocketIO(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.FRONTEND_URL,
      credentials: true,
    },
  });

  // Redis adapter para soporte multi-instancia (broadcasts cruzan servidores).
  // Si Redis falla, socket.io sigue funcionando single-node (degradación grácil).
  try {
    const pubClient = getRedisClient();
    const subClient = pubClient.duplicate();
    io.adapter(createAdapter(pubClient, subClient));
    logger.info('socket.io: redis adapter activo');
  } catch (err) {
    logger.warn('socket.io: redis adapter no disponible, single-node', {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  io.use((socket, next) => {
    const token = socket.handshake.auth.token as string | undefined;
    if (!token) return next(new Error('No autenticado'));
    // Misma verificación que `authenticate`: firma + sesión activa (no revocada, usuario activo, rol vigente).
    verifyAccessToken(token)
      .then((payload) => {
        socket.data.userId = payload.userId;
        next();
      })
      .catch((err: unknown) => {
        next(new Error(err instanceof Error ? err.message : 'Token inválido'));
      });
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId as string;
    socket.join(`user:${userId}`);

    socket.on('join:project', (projectId: string) => {
      socket.join(`project:${projectId}`);
    });

    socket.on('leave:project', (projectId: string) => {
      socket.leave(`project:${projectId}`);
    });

    socket.on('disconnect', () => {});
  });

  return io;
}

export function getIO(): SocketIOServer {
  if (!io) throw new Error('Socket.IO no inicializado');
  return io;
}
