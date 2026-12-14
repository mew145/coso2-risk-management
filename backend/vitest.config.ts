import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    // Excluir dist/ — npm run build emite duplicados que causan race conditions con tests que escriben TMP files
    exclude: ['**/node_modules/**', '**/dist/**', '**/.{idea,git,cache,output,temp}/**'],
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
      JWT_SECRET: 'test_secret_at_least_16_chars',
      JWT_REFRESH_SECRET: 'test_refresh_secret_16_chars',
      FRONTEND_URL: 'http://localhost:5173',
    },
  },
});
