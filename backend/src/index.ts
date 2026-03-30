import 'dotenv/config';
import { createServer } from 'http';
import { app } from './app.js';
import { env } from './config/env.js';
import { initSocketIO } from './websocket/socket.js';

const httpServer = createServer(app);

initSocketIO(httpServer);

httpServer.listen(env.PORT, () => {
  console.log(`✅ Backend corriendo en http://localhost:${env.PORT}`);
});
