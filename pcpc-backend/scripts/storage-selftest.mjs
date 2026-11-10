/* global process, console, fetch, URL, Buffer */
// Proves, against the REAL bucket, everything the app needs from file storage.
//   docker compose run --rm api node scripts/storage-selftest.mjs
// Exits 0 only if every check passes.
import { DeleteObjectCommand, HeadBucketCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { appOrigins, makeClient, required } from './lib/s3.mjs';

const bucket = required('S3_BUCKET');
const client = makeClient();
const origin = appOrigins()[0];
const key = `selftest/${Date.now()}.txt`;
const body = `PCPC storage self-test ${new Date().toISOString()}`;
let failed = 0;
const check = (ok, message, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${message}${!ok && detail ? `\n      ${detail}` : ''}`);
  if (!ok) failed += 1;
  return ok;
};
const header = (response, name) => response.headers.get(name) ?? '';

try {
  console.log(`Bucket "${bucket}" at ${process.env.S3_ENDPOINT ?? 'AWS'}, region ${process.env.S3_REGION ?? 'us-east-1'}; browser origin ${origin}\n`);

  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
    check(true, 'the keys are valid and the bucket exists');
  } catch (error) {
    check(false, 'the keys are valid and the bucket exists', `${error.name}: ${error.message}. Check S3_ENDPOINT, S3_REGION, S3_BUCKET and the keys.`);
    throw new Error('cannot continue without the bucket', { cause: error });
  }

  const uploadUrl = await getSignedUrl(client, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: 'text/plain' }), { expiresIn: 300 });
  const downloadUrl = await getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key, ResponseContentDisposition: 'attachment; filename="selftest.txt"' }), { expiresIn: 300 });
  const extras = [...new URL(uploadUrl).searchParams.keys()].filter((k) => /checksum/i.test(k));
  check(extras.length === 0, 'upload links carry no checksum parameters (some providers reject them)', extras.join(', '));

  // Like the browser: a plain PUT of the file with a content type, from the app's origin.
  const put = await fetch(uploadUrl, { method: 'PUT', headers: { 'content-type': 'text/plain', origin }, body });
  check(put.ok, 'a file can be uploaded through a signed upload link', `HTTP ${put.status} ${(await put.text()).slice(0, 200)}`);
  const acao = header(put, 'access-control-allow-origin');
  check(acao === origin || acao === '*', 'the upload response lets the browser read it (CORS) from your app address', `access-control-allow-origin was "${acao}", expected "${origin}". Run scripts/storage-cors.mjs.`);

  try {
    const head = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    check(head.ContentLength === Buffer.byteLength(body), 'the stored file has the size that was sent', `stored ${head.ContentLength} bytes`);
  } catch (error) {
    check(false, 'the stored file can be checked', `${error.name}: ${error.message}`);
  }

  const get = await fetch(downloadUrl, { headers: { origin } });
  const text = get.ok ? await get.text() : '';
  check(get.ok && text === body, 'the file comes back unchanged through a signed download link', `HTTP ${get.status}`);
  check(/attachment/i.test(header(get, 'content-disposition')), 'downloads are delivered as attachments with their file name', `content-disposition was "${header(get, 'content-disposition')}"`);

  const bare = new URL(downloadUrl);
  const unsigned = await fetch(`${bare.origin}${bare.pathname}`);
  check(unsigned.status === 403 || unsigned.status === 401, 'the same file is NOT readable without a signed link (the bucket is private)', `an unsigned request returned HTTP ${unsigned.status}`);

  // Every address the app will be served from must be allowed, not just the first.
  for (const each of appOrigins()) {
    const preflight = await fetch(uploadUrl, { method: 'OPTIONS', headers: { origin: each, 'access-control-request-method': 'PUT', 'access-control-request-headers': 'content-type' } });
    const allowedMethods = header(preflight, 'access-control-allow-methods');
    const allowedOrigin = header(preflight, 'access-control-allow-origin');
    check(preflight.ok && /PUT/i.test(allowedMethods) && (allowedOrigin === each || allowedOrigin === '*'),
      `the browser\u2019s permission check (CORS preflight) for uploads is answered for ${each}`,
      `HTTP ${preflight.status}, allow-origin "${allowedOrigin}", allow-methods "${allowedMethods}". Run scripts/storage-cors.mjs.`);
  }
} catch (error) {
  console.error(`\nStopped: ${error.message}`);
  failed += 1;
} finally {
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })).catch(() => undefined);
}
console.log(failed === 0 ? '\nAll storage checks passed.' : `\n${failed} check(s) failed. Fix them before using photo and document uploads.`);
process.exit(failed === 0 ? 0 : 1);
