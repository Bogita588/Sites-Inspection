/* global process, console */
// Allows your app's address to upload to and download from the bucket straight from the browser.
//   APP_ORIGINS=https://your-app.vercel.app docker compose run --rm api node scripts/storage-cors.mjs
import { GetBucketCorsCommand, PutBucketCorsCommand } from '@aws-sdk/client-s3';
import { appOrigins, makeClient, required } from './lib/s3.mjs';

const bucket = required('S3_BUCKET');
const client = makeClient();
const origins = appOrigins();
try {
  await client.send(new PutBucketCorsCommand({
    Bucket: bucket,
    CORSConfiguration: { CORSRules: [{ AllowedOrigins: origins, AllowedMethods: ['PUT', 'GET', 'HEAD'], AllowedHeaders: ['*'], ExposeHeaders: ['ETag'], MaxAgeSeconds: 3000 }] },
  }));
  const back = await client.send(new GetBucketCorsCommand({ Bucket: bucket }));
  console.log('CORS rules now on the bucket:');
  console.log(JSON.stringify(back.CORSRules, null, 2));
  console.log('\nNow run: node scripts/storage-selftest.mjs');
} catch (error) {
  console.error(`Could not set CORS: ${error.name}: ${error.message}`);
  console.error('If the provider does not support this call, set CORS in its control panel if it offers one, and tell me: file uploads can then be routed through the API instead.');
  process.exit(1);
}
