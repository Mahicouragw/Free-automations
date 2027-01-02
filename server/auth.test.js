import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';

process.env.VERCEL = '1';
process.env.META_APP_ID = '1234567890';
process.env.META_APP_SECRET = 'test-only-app-secret';
process.env.META_INSTAGRAM_CONFIG_ID = '9988776655';
process.env.META_OAUTH_REDIRECT_URI = 'https://replyflow.example/api/auth/instagram/callback';
process.env.META_GRAPH_API_VERSION = 'v27.0';
process.env.REPLYFLOW_SESSION_SECRET = 'test-only-random-session-secret-with-32-characters';
process.env.DEMO_MODE = 'true';
delete process.env.META_ACCESS_TOKEN;
delete process.env.IG_ACCESS_TOKEN;
delete process.env.REPLYFLOW_ADMIN_PASSWORD;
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

const cookieFrom = (setCookie, name) => {
  const header = Array.isArray(setCookie) ? setCookie : [setCookie];
  const entry = header.find((value) => value.startsWith(`${name}=`));
  return entry?.split(';')[0] || '';
};

test('OAuth-enabled workspace requires an Instagram session, not a ReplyFlow password', async () => {
  const sessionResponse = await fetch(`${base}/api/session`);
  assert.deepEqual(await sessionResponse.json(), {
    required: true, authenticated: false, connected: false, account: null, demo: true
  });
  const protectedResponse = await fetch(`${base}/api/automations`);
  assert.equal(protectedResponse.status, 401);
  const obsoletePasswordResponse = await fetch(`${base}/api/session/login`, { method: 'POST' });
  assert.equal(obsoletePasswordResponse.status, 410);
});

test('Instagram connect redirects to Meta Unified Login with CSRF state and no client secret', async () => {
  const response = await fetch(`${base}/api/auth/instagram`, { redirect: 'manual' });
  assert.equal(response.status, 302);
  const target = new URL(response.headers.get('location'));
  assert.equal(target.origin, 'https://www.facebook.com');
  assert.equal(target.pathname, '/v27.0/dialog/oauth');
  assert.equal(target.searchParams.get('client_id'), process.env.META_APP_ID);
  assert.equal(target.searchParams.get('config_id'), process.env.META_INSTAGRAM_CONFIG_ID);
  assert.equal(target.searchParams.get('redirect_uri'), process.env.META_OAUTH_REDIRECT_URI);
  assert.equal(target.searchParams.get('response_type'), 'code');
  assert.ok(target.searchParams.get('state'));
  assert.equal(target.searchParams.has('scope'), false);
  assert.equal(target.href.includes(process.env.META_APP_SECRET), false);
  const stateCookie = cookieFrom(response.headers.getSetCookie(), 'replyflow_oauth_state');
  assert.ok(stateCookie);
});

test('OAuth callback validates state, exchanges code server-side, encrypts the token, and opens session', async () => {
  const start = await fetch(`${base}/api/auth/instagram`, { redirect: 'manual' });
  const stateCookie = cookieFrom(start.headers.getSetCookie(), 'replyflow_oauth_state');
  const state = new URL(start.headers.get('location')).searchParams.get('state');
  const originalFetch = globalThis.fetch;
  const requestedUrls = [];
  globalThis.fetch = async (input) => {
    const url = new URL(input);
    requestedUrls.push(url);
    if (url.pathname.endsWith('/oauth/access_token')) {
      assert.equal(url.searchParams.get('client_secret'), process.env.META_APP_SECRET);
      assert.equal(url.searchParams.get('code'), 'one-time-code');
      return new Response(JSON.stringify({ access_token: 'private-test-token-not-in-cookie', expires_in: 3600 }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (url.pathname.endsWith('/me/assigned_instagram_accounts')) {
      assert.ok(url.searchParams.get('appsecret_proof'));
      return new Response(JSON.stringify({ data: [{ id: '1789001', username: 'replyflow.test', account_type: 'BUSINESS' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (url.pathname.endsWith('/1789001')) {
      return new Response(JSON.stringify({ id: '1789001', username: 'replyflow.test', account_type: 'BUSINESS' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (url.pathname.endsWith('/1789001/media')) {
      return new Response(JSON.stringify({ data: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error(`Unexpected Meta URL: ${url.origin}${url.pathname}`);
  };

  try {
    const callback = await originalFetch(`${base}/api/auth/instagram/callback?code=one-time-code&state=${encodeURIComponent(state)}`, {
      headers: { Cookie: stateCookie }, redirect: 'manual'
    });
    assert.equal(callback.status, 302);
    assert.match(callback.headers.get('location'), /instagram_auth=connected/);
    const setCookies = callback.headers.getSetCookie();
    const sessionCookie = cookieFrom(setCookies, 'replyflow_session');
    assert.ok(sessionCookie);
    assert.equal(decodeURIComponent(sessionCookie).includes('private-test-token-not-in-cookie'), false);
    assert.ok(setCookies.some((value) => value.startsWith('replyflow_oauth_state=;')));

    const sessionResponse = await originalFetch(`${base}/api/session`, { headers: { Cookie: sessionCookie } });
    assert.deepEqual(await sessionResponse.json(), {
      required: true, authenticated: true, connected: true,
      account: { id: '1789001', username: 'replyflow.test' }, demo: true
    });
    const accountResponse = await originalFetch(`${base}/api/instagram/account`, { headers: { Cookie: sessionCookie } });
    const accountData = await accountResponse.json();
    assert.equal(accountResponse.status, 200);
    assert.equal(accountData.accounts[0].username, 'replyflow.test');
    const reelsResponse = await originalFetch(`${base}/api/reels`, { headers: { Cookie: sessionCookie } });
    assert.equal(reelsResponse.status, 200);
    assert.deepEqual((await reelsResponse.json()).reels, []);
    assert.equal(requestedUrls.length, 5);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('OAuth callback rejects a mismatched state without exchanging the code', async () => {
  let called = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { called = true; throw new Error('unexpected fetch'); };
  try {
    const response = await originalFetch(`${base}/api/auth/instagram/callback?code=one-time-code&state=wrong`, { redirect: 'manual' });
    assert.equal(response.status, 302);
    assert.match(response.headers.get('location'), /instagram_auth=state_invalid/);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
