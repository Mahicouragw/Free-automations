import test from 'node:test';
import assert from 'node:assert/strict';
import { createStorageCheckHandler } from './storage-check-handler.js';

function responseCapture() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

const request = (method = 'GET') => ({ method });

test('Production diagnostic succeeds only in Production and reports no secret values', async () => {
  const env = { VERCEL_ENV: 'production' };
  let checks = 0;
  const handler = createStorageCheckHandler({
    environment: 'production',
    env,
    hasConfig: () => true,
    checkConnection: async () => { checks += 1; },
    minIntervalMs: 0
  });
  const res = responseCapture();

  await handler(request(), res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { ok: true, storage: 'connected', database: 'test', tables: 'ready', environment: 'production' });
  assert.equal(checks, 1);
  assert.doesNotMatch(JSON.stringify(res.body), /mysql:|password|secret/i);
});

test('Production diagnostic is unavailable outside Production', async () => {
  let checks = 0;
  const handler = createStorageCheckHandler({
    environment: 'production',
    env: { VERCEL_ENV: 'preview' },
    hasConfig: () => true,
    checkConnection: async () => { checks += 1; }
  });
  const res = responseCapture();

  await handler(request(), res);

  assert.equal(res.statusCode, 404);
  assert.equal(checks, 0);
});

test('Storage diagnostic rejects unsupported methods and missing configuration', async () => {
  const env = { VERCEL_ENV: 'production' };
  const handler = createStorageCheckHandler({
    environment: 'production', env,
    hasConfig: () => false,
    checkConnection: async () => assert.fail('must not connect without configuration'),
    minIntervalMs: 0
  });

  const methodResponse = responseCapture();
  await handler(request('POST'), methodResponse);
  assert.equal(methodResponse.statusCode, 405);

  const configResponse = responseCapture();
  await handler(request(), configResponse);
  assert.equal(configResponse.statusCode, 503);
  assert.match(configResponse.body.error, /not configured for this Production/);
});

test('Storage diagnostic returns only sanitized store errors', async () => {
  const handler = createStorageCheckHandler({
    environment: 'production',
    env: { VERCEL_ENV: 'production' },
    hasConfig: () => true,
    checkConnection: async () => { throw Object.assign(new Error('TiDB permission check failed'), { status: 503 }); },
    minIntervalMs: 0
  });
  const res = responseCapture();

  await handler(request(), res);

  assert.equal(res.statusCode, 503);
  assert.deepEqual(res.body, { ok: false, error: 'TiDB permission check failed' });
});
