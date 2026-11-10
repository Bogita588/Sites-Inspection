/* global process, console */
// Copies a database backup to the bucket (a second, off-server copy) and removes old copies.
//   node scripts/backup-upload.mjs /backups/pcpc-2026-11-10_0300.sql.gz
import { createReadStream, statSync } from 'node:fs';
import { basename } from 'node:path';
import { DeleteObjectsCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3';
import { makeClient, required } from './lib/s3.mjs';

const file = process.argv[2];
if (!file) { console.error('Usage: node scripts/backup-upload.mjs <file>'); process.exit(2); }
const bucket = process.env.S3_BACKUP_BUCKET?.trim() || required('S3_BUCKET');
const prefix = (process.env.BACKUP_PREFIX?.trim() || 'db-backups').replace(/\/+$/, '') + '/';
const keepDays = Number(process.env.BACKUP_KEEP_DAYS ?? 30);
const client = makeClient();
const key = `${prefix}${basename(file)}`;
const size = statSync(file).size;
if (size < 1000) { console.error(`Refusing to upload ${file}: only ${size} bytes, this is not a real backup.`); process.exit(1); }

await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: createReadStream(file), ContentLength: size, ContentType: 'application/gzip' }));
const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
if (head.ContentLength !== size) { console.error(`Upload check failed: sent ${size} bytes, bucket holds ${head.ContentLength}.`); process.exit(1); }
console.log(`uploaded ${key} (${size} bytes)`);

const cutoff = Date.now() - keepDays * 86_400_000;
const old = [];
let token;
do {
  const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }));
  for (const item of page.Contents ?? []) if (item.Key !== key && item.LastModified && item.LastModified.getTime() < cutoff) old.push({ Key: item.Key });
  token = page.NextContinuationToken;
} while (token);
if (old.length > 0) {
  await client.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: old } }));
  console.log(`removed ${old.length} backup(s) older than ${keepDays} days`);
}
