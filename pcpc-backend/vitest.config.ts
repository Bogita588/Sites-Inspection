import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    clearMocks: true,
    restoreMocks: true,
    env: {
      NODE_ENV: 'test',
      PORT: '5001',
      DATABASE_URL: 'postgresql://pcpc:pcpc_dev_password@localhost:5433/pcpc_test',
      CORS_ORIGINS: 'http://localhost:3000',
      LOG_LEVEL: 'silent',
      COOKIE_SECURE: 'false',
    },
  },
});
