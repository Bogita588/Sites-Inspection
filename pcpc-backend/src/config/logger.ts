import pino from 'pino';
import { env } from './env.js';

export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization', 'req.headers.cookie', 'req.headers["set-cookie"]',
      'res.headers["set-cookie"]', 'password', '*.password', 'req.body.password', 'token', '*.token', 'req.body.token',
      'accessToken', '*.accessToken', 'refreshToken', '*.refreshToken', 'req.body.accessToken', 'req.body.refreshToken',
    ],
    censor: '[REDACTED]',
  },
  ...(env.NODE_ENV === 'development'
    ? { transport: { target: 'pino-pretty', options: { colorize: true, translateTime: 'SYS:standard' } } }
    : {}),
});
