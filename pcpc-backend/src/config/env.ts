import 'dotenv/config';
import { z } from 'zod';

const DEV_JWT_SECRET = 'dev-only-jwt-secret-change-me-0123456789';

const booleanFromEnv = z.preprocess((value: unknown) => {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return value;
  if (value.toLowerCase() === 'true') return true;
  if (value.toLowerCase() === 'false') return false;
  return value;
}, z.boolean());

const optionalText = z.string().optional().transform((value) => value?.trim() || undefined);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required').url().refine((value) => value.startsWith('postgres://') || value.startsWith('postgresql://'), 'DATABASE_URL must use postgres:// or postgresql://'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  COOKIE_DOMAIN: optionalText,
  COOKIE_SECURE: booleanFromEnv.default(false),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters').default(DEV_JWT_SECRET),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(14),
  // File storage: any S3-compatible service. Leave S3_ENDPOINT empty for AWS S3.
  S3_ENDPOINT: optionalText,
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('pcpc-files'),
  S3_ACCESS_KEY_ID: optionalText,
  S3_SECRET_ACCESS_KEY: optionalText,
  UPLOAD_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(600),
  DOWNLOAD_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(200).default(25),
  // Videos are larger than photos and documents, so they have their own limit.
  MAX_VIDEO_MB: z.coerce.number().int().min(1).max(500).default(100),
  // Email through Mailgun. Leave all three of key, domain and from empty and emails are only written to the log (development and tests).
  MAILGUN_API_KEY: optionalText,
  MAILGUN_DOMAIN: optionalText,
  MAILGUN_FROM: optionalText,
  // https://api.mailgun.net for a US domain, https://api.eu.mailgun.net for an EU one.
  MAILGUN_API_URL: z.string().url().default('https://api.mailgun.net'),
  // Email through Google Workspace (SMTP with an app password of a real mailbox, for example the ICT team's). Leave user and password empty to not use it.
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(465),
  SMTP_USER: optionalText,
  SMTP_PASSWORD: optionalText,
  // The address shown as the sender. Defaults to SMTP_USER.
  SMTP_FROM: optionalText,
  // PLENG's own Mailgun account for account emails (invitations and password resets). Separate from the project-workflow email above and NOT
  // affected by the administrator's email switch. Leave all three empty and the administrator passes the link on by hand, as before.
  ACCOUNT_MAILGUN_API_KEY: optionalText,
  ACCOUNT_MAILGUN_DOMAIN: optionalText,
  ACCOUNT_MAILGUN_FROM: optionalText,
  ACCOUNT_MAILGUN_API_URL: z.string().url().default('https://api.mailgun.net'),
  // Where links in emails point. When empty, the first of CORS_ORIGINS is used (the web app's own address).
  APP_BASE_URL: optionalText,
}).superRefine((value, context) => {
  // All or nothing: a half-set mail configuration would silently send nothing.
  const set = [value.MAILGUN_API_KEY, value.MAILGUN_DOMAIN, value.MAILGUN_FROM].filter(Boolean).length;
  if (set > 0 && set < 3) context.addIssue({ code: 'custom', path: ['MAILGUN_API_KEY'], message: 'MAILGUN_API_KEY, MAILGUN_DOMAIN and MAILGUN_FROM must be set together' });
  if (Boolean(value.SMTP_USER) !== Boolean(value.SMTP_PASSWORD)) context.addIssue({ code: 'custom', path: ['SMTP_USER'], message: 'SMTP_USER and SMTP_PASSWORD must be set together' });
  const account = [value.ACCOUNT_MAILGUN_API_KEY, value.ACCOUNT_MAILGUN_DOMAIN, value.ACCOUNT_MAILGUN_FROM].filter(Boolean).length;
  if (account > 0 && account < 3) context.addIssue({ code: 'custom', path: ['ACCOUNT_MAILGUN_API_KEY'], message: 'ACCOUNT_MAILGUN_API_KEY, ACCOUNT_MAILGUN_DOMAIN and ACCOUNT_MAILGUN_FROM must be set together' });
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
  if (result.data.NODE_ENV === 'production' && result.data.JWT_ACCESS_SECRET === DEV_JWT_SECRET) {
    throw new Error('Invalid environment configuration:\n- JWT_ACCESS_SECRET must be set to a real secret in production');
  }
  return Object.freeze({
    ...result.data,
    CORS_ORIGINS: result.data.CORS_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean),
  });
}

export const env = parseEnv(process.env);
