import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';

process.env.VERCEL = '1';
process.env.META_ACCESS_TOKEN = 'auth-test-token-never-return-this';
process.env.REPLYFLOW_ADMIN_PASSWORD = 'test-only-private-password';
process.env.REPLYFLOW_SESSION_SECRET = 'test-only-random-session-secret';
process.env.DEMO_MODE = 'true';
const { default: app } = await import('./index.js');

let server;
let base;
test.before(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => {
  if (!server) return;
  server.close();
  await once(server, 'close');
});

test('private Instagram endpoints require sign-in when a server token is configured', async () => {
  const sessionResponse = await fetch(`${base}/api/session`);
  assert.deepEqual(await sessionResponse.json(), { required: true, authenticated: false, demo: true });
  const protectedResponse = await fetch(`${base}/api/automations`);
  assert.equal(protectedResponse.status, 401);
  assert.equal((await protectedResponse.json()).error.includes('auth-test-token'), false);
});

test('server login creates an HttpOnly signed session cookie', async () => {
  const wrong = await fetch(`${base}/api/session/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'wrong-password' })
  });
  assert.equal(wrong.status, 401);

  const response = await fetch(`${base}/api/session/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'test-only-private-password' })
  });
  assert.equal(response.status, 200);
  const cookieHeader = response.headers.get('set-cookie');
  assert.match(cookieHeader, /HttpOnly/);
  assert.match(cookieHeader, /replyflow_session=/);
  const cookie = cookieHeader.split(';')[0];

  const session = await fetch(`${base}/api/session`, { headers: { Cookie: cookie } }).then((r) => r.json());
  assert.equal(session.authenticated, true);
  const protectedResponse = await fetch(`${base}/api/automations`, { headers: { Cookie: cookie } });
  assert.equal(protectedResponse.status, 200);
});
