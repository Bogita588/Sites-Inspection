import 'dotenv/config';
import { z } from 'zod';

const booleanFromEnv = z.preprocess((value: unknown) => {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return value;
  if (value.toLowerCase() === 'true') return true;
  if (value.toLowerCase() === 'false') return false;
  return value;
}, z.boolean());

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required').url().refine((value) => value.startsWith('postgres://') || value.startsWith('postgresql://'), 'DATABASE_URL must use postgres:// or postgresql://'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  COOKIE_DOMAIN: z.string().optional().transform((value) => value?.trim() || undefined),
  COOKIE_SECURE: booleanFromEnv.default(false),
});

export type Env = Omit<z.infer<typeof envSchema>, 'CORS_ORIGINS'> & { CORS_ORIGINS: string[] };

export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const invalid = result.error.issues.map((issue) => {
      const key = issue.path.join('.') || 'environment';
      return `${key}: ${issue.message}`;
    });
    throw new Error(['Invalid environment configuration:', ...invalid.map((item) => `- ${item}`)].join('\n'));
  }
  return Object.freeze({
    ...result.data,
    CORS_ORIGINS: result.data.CORS_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean),
  });
}

export const env = parseEnv(process.env);
