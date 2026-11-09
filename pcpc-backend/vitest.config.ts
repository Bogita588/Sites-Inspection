import { configDefaults, defineConfig } from 'vitest/config';

const sharedEnv = {
  NODE_ENV: 'test',
  PORT: '5001',
  CORS_ORIGINS: 'http://localhost:3000',
  LOG_LEVEL: 'silent',
  COOKIE_SECURE: 'false',
};

export default defineConfig({
  test: {
    environment: 'node',
    clearMocks: true,
    restoreMocks: true,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['tests/**/*.test.ts'],
          exclude: [...configDefaults.exclude, 'tests/**/*.db.test.ts'],
          env: {
            ...sharedEnv,
            // Satisfies env validation only. Unit tests never open a
            // connection; nothing listens on port 1.
            DATABASE_URL: 'postgresql://unit:unit@127.0.0.1:1/unit_tests_have_no_database',
          },
        },
      },
      {
        extends: true,
        test: {
          name: 'database',
          include: ['tests/**/*.db.test.ts'],
          // Starts a real PostgreSQL container (Testcontainers) and applies all migrations.
          globalSetup: ['tests/setup/global-db.ts'],
          // Points DATABASE_URL at that container before any src/ module loads.
          setupFiles: ['tests/setup/db-env.ts'],
          // One shared database: run files one at a time so resets don't collide.
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 60_000,
          env: sharedEnv,
        },
      },
    ],
  },
});
