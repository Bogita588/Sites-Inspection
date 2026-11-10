/* global process, console */
// Shared by the storage scripts. Builds the S3 client EXACTLY the way the app does
// (src/infrastructure/storage/s3-storage.ts), so what these scripts prove is what the app will do.
import 'dotenv/config';
import { S3Client } from '@aws-sdk/client-s3';

export function required(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`Missing ${name}. Set it in deploy/.env (see deploy/.env.example).`);
    process.exit(2);
  }
  return value;
}

export function makeClient() {
  const endpoint = process.env.S3_ENDPOINT?.trim();
  return new S3Client({
    region: process.env.S3_REGION?.trim() || 'us-east-1',
    ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
    credentials: { accessKeyId: required('S3_ACCESS_KEY_ID'), secretAccessKey: required('S3_SECRET_ACCESS_KEY') },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
}

/** The addresses the browser will call from, for example https://pcpc.vercel.app (comma separated). */
export function appOrigins() {
  return required('APP_ORIGINS').split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean);
}
