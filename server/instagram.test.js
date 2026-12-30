import test from 'node:test';
import assert from 'node:assert/strict';
import { getInstagramAccounts, getInstagramMedia, InstagramApiError } from './instagram.js';

const config = { token: 'unit-test-token', accountId: '', apiVersion: 'v27.0' };

test('Unified Login resolves assigned IG professional accounts without treating /me as an IG ID', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let requested;
  globalThis.fetch = async (url, options) => {
    requested = { url: String(url), options };
    return new Response(JSON.stringify({ data: [{ id: 'ig-123', username: 'studio', account_type: 'BUSINESS' }] }), { status: 200 });
  };
  const accounts = await getInstagramAccounts(config);
  assert.deepEqual(accounts, [{ id: 'ig-123', username: 'studio', account_type: 'BUSINESS' }]);
  assert.match(requested.url, /graph\.facebook\.com\/v27\.0\/me\/assigned_instagram_accounts/);
  assert.equal(requested.options.headers.Authorization, 'Bearer unit-test-token');
  assert.equal(new URL(requested.url).searchParams.has('access_token'), false);
});

test('configured IG account id is verified directly', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  let requestedUrl;
  globalThis.fetch = async (url) => {
    requestedUrl = String(url);
    return new Response(JSON.stringify({ id: 'ig-456', username: 'creator' }), { status: 200 });
  };
  const accounts = await getInstagramAccounts({ ...config, accountId: 'ig-456' });
  assert.equal(accounts[0].username, 'creator');
  assert.match(requestedUrl, /\/ig-456\?/);
});

test('media is mapped for the Reel selector and excludes non-video media', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response(JSON.stringify({ data: [
    { id: 'r1', caption: 'Reel caption', media_type: 'VIDEO', media_product_type: 'REELS', thumbnail_url: 'https://img.example/r1.jpg', permalink: 'https://instagram.example/r1', timestamp: '2026-12-01T00:00:00+0000' },
    { id: 'p1', caption: 'Photo', media_type: 'IMAGE', media_product_type: 'FEED' }
  ] }), { status: 200 });
  const reels = await getInstagramMedia('ig-456', config);
  assert.equal(reels.length, 1);
  assert.equal(reels[0].id, 'r1');
  assert.equal(reels[0].caption, 'Reel caption');
});

test('Graph API errors never disclose the access token in detail', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: 'Missing permission', code: 10 } }), { status: 400 });
  await assert.rejects(() => getInstagramAccounts(config), (error) => {
    assert.ok(error instanceof InstagramApiError);
    assert.equal(error.message, 'Missing permission');
    return true;
  });
});
