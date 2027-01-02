import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';

process.env.VERCEL = '1';
process.env.VERCEL_ENV = 'production';
process.env.DEMO_MODE = 'true';
delete process.env.META_APP_ID;
delete process.env.META_APP_SECRET;
delete process.env.META_INSTAGRAM_CONFIG_ID;
delete process.env.INSTAGRAM_CONFIG_ID;
delete process.env.META_OAUTH_REDIRECT_URI;
delete process.env.META_ACCESS_TOKEN;
delete process.env.IG_ACCESS_TOKEN;
const { default: handler } = await import('../api/[...all].js');
const { default: storageCheckHandler } = await import('../api/storage/check.js');

let server;
let base;
test.before(async () => {
  server = createServer(handler).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => {
  if (!server) return;
  server.close();
  await once(server, 'close');
});

test('Vercel catch-all handler normalizes a stripped route to the Express /api route', async () => {
  const response = await fetch(`${base}/session`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { required: false, authenticated: true, connected: false, account: null, demo: true });
});

test('Vercel catch-all routes OAuth login endpoints instead of treating them as missing paths', async () => {
  const response = await fetch(`${base}/session/login`, { method: 'POST' });
  assert.equal(response.status, 410);
  assert.match((await response.json()).error, /Connect Instagram/);
});

test('database diagnostic endpoint is disabled outside Preview deployments', async () => {
  const response = await fetch(`${base}/storage/check`);
  assert.equal(response.status, 404);
  assert.equal((await response.json()).ok, false);

  let statusCode;
  let result;
  const fakeRes = {
    status(code) { statusCode = code; return this; },
    json(body) { result = body; return this; }
  };
  await storageCheckHandler({ method: 'GET' }, fakeRes);
  assert.equal(statusCode, 404);
  assert.equal(result.ok, false);
});
