import express from 'express';
import { createServer } from 'http';

const app = express();
const httpServer = createServer(app);
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Health check
app.get('/api/v1/health', (_req, res) => {
  res.json({
    success: true,
    data: { status: 'ok' },
    message: 'Sistema COSO II funcionando correctamente',
    errors: [],
  });
});

httpServer.listen(PORT, () => {
  console.log(`Backend corriendo en http://localhost:${PORT}`);
});
