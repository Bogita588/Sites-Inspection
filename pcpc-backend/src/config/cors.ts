import cors, { type CorsOptions } from 'cors';
import { env } from './env.js';

const allowedOrigins = new Set(env.CORS_ORIGINS);

const options: CorsOptions = {
  credentials: true,
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(new Error('Origin is not allowed by CORS'));
  },
};

export const corsMiddleware = cors(options);
