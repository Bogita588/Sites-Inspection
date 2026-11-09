// Vitest globalSetup for the `database` project. It starts a throwaway
// PostgreSQL container (same major version as docker-compose), applies every
// committed migration, and hands the URL to test workers via provide/inject.
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { TestProject } from 'vitest/node';
import { runMigrations } from '../../src/database/migrate.js';

const POSTGRES_IMAGE = 'postgres:18-alpine';
const STARTUP_TIMEOUT_MS = 60_000;

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  let container: StartedPostgreSqlContainer;
  try {
    container = await new PostgreSqlContainer(POSTGRES_IMAGE)
      .withStartupTimeout(STARTUP_TIMEOUT_MS)
      .start();
  } catch (error) {
    throw new Error(
      'Database tests need Docker, but no PostgreSQL test container could be started. ' +
        'Start Docker Desktop (or another Docker runtime) and re-run, or run `pnpm test:unit` ' +
        `to skip database tests. Cause: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }

  const databaseUrl = container.getConnectionUri();
  await runMigrations(databaseUrl);
  project.provide('databaseUrl', databaseUrl);

  return async () => {
    await container.stop();
  };
}
