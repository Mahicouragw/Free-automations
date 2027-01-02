import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, hasStoreConfig, StoreError } from './store.js';

const databaseUrl = 'mysql://unit-test:unit-test@localhost:4000/test';
function fakeStore(results = []) {
  const calls = [];
  const store = createStore({
    databaseUrl,
    autoCreateSchema: false,
    connectImpl: (config) => {
      assert.equal(config.url, databaseUrl);
      assert.equal(config.fullResult, true);
      return { execute: async (sql, args) => { calls.push({ sql, args }); return results.shift() ?? { rows: [], rowsAffected: 0 }; } };
    }
  });
  return { store, calls };
}

test('TiDB storage requires only a server-side connection URL', () => {
  assert.equal(hasStoreConfig({}), false);
  assert.equal(hasStoreConfig({ TIDB_DATABASE_URL: databaseUrl }), true);
  const store = createStore({ databaseUrl: '' });
  return assert.rejects(store.listAutomations('1789001'), (error) => error instanceof StoreError && /TIDB_DATABASE_URL/.test(error.message));
});

test('TiDB connection URL is forced to the existing test database without changing credentials', async () => {
  const sourceUrl = 'mysql://unit-test:unit-test@localhost:4000/wrong?ssl=true';
  let passedUrl;
  const store = createStore({
    databaseUrl: sourceUrl,
    autoCreateSchema: false,
    connectImpl: ({ url }) => { passedUrl = url; return { execute: async () => ({ rows: [] }) }; }
  });
  await store.listAutomations('1789001');
  const parsed = new URL(passedUrl);
  assert.equal(parsed.pathname, '/test');
  assert.equal(parsed.username, 'unit-test');
  assert.equal(parsed.password, 'unit-test');
  assert.equal(parsed.searchParams.get('ssl'), 'true');
});

test('ReplyFlow creates its three prefixed tables automatically on first database use', async () => {
  const statements = [];
  const store = createStore({
    databaseUrl,
    connectImpl: () => ({ execute: async (sql) => { statements.push(sql); return sql.startsWith('SELECT') ? { rows: [] } : { rowsAffected: 0 }; } })
  });
  await store.listAutomations('1789001');
  await store.listActivity('1789001');
  assert.match(statements[0], /^CREATE TABLE IF NOT EXISTS replyflow_automations/);
  assert.equal(statements.filter((sql) => sql.startsWith('CREATE TABLE IF NOT EXISTS')).length, 3);
  assert.equal(statements.filter((sql) => sql.startsWith('SELECT')).length, 2);
});

test('storage check prepares tables in test and performs a harmless query', async () => {
  const statements = [];
  const store = createStore({
    databaseUrl,
    connectImpl: () => ({ execute: async (sql) => { statements.push(sql); return { rows: [{ replyflow_storage_ok: 1 }] }; } })
  });
  assert.equal(await store.checkConnection(), true);
  assert.match(statements[0], /^CREATE TABLE IF NOT EXISTS replyflow_automations/);
  assert.equal(statements[statements.length - 1], 'SELECT 1 AS replyflow_storage_ok');
});

test('Production storage verification is read-only and confirms all expected tables exist', async () => {
  const statements = [];
  const store = createStore({
    databaseUrl,
    connectImpl: () => ({ execute: async (sql) => { statements.push(sql); return { rows: [] }; } })
  });

  assert.equal(await store.verifyExistingSchema(), true);
  assert.deepEqual(statements, [
    'SELECT 1 AS replyflow_storage_ok',
    'SELECT 1 FROM replyflow_automations LIMIT 0',
    'SELECT 1 FROM replyflow_activity LIMIT 0',
    'SELECT 1 FROM replyflow_webhook_events LIMIT 0'
  ]);
  assert.equal(statements.some((sql) => /^CREATE TABLE/i.test(sql)), false);
});

test('automation reads are scoped to the connected Instagram account', async () => {
  const { store, calls } = fakeStore([{ rows: [{ id: 'rule-1', rule_json: '{"reelId":"reel-7","keywords":["LINK"]}', updated_at: '2026-12-11 12:00:00.000' }] }]);
  const rules = await store.listAutomations('1789001');
  assert.deepEqual(rules, [{ id: 'rule-1', reelId: 'reel-7', keywords: ['LINK'], updatedAt: '2026-12-11 12:00:00.000' }]);
  assert.match(calls[0].sql, /WHERE account_id = \?/);
  assert.deepEqual(calls[0].args, ['1789001']);
});

test('automation save upserts JSON with bound parameters', async () => {
  const { store, calls } = fakeStore([{ rowsAffected: 1 }]);
  const rule = { id: 'rule-2', reelId: 'reel-9', keywords: ['GUIDE'], status: 'active' };
  const saved = await store.saveAutomation('1789001', rule);
  assert.equal(saved.id, 'rule-2');
  assert.match(calls[0].sql, /ON DUPLICATE KEY UPDATE/);
  assert.deepEqual(calls[0].args, ['1789001', 'rule-2', JSON.stringify(rule)]);
});

test('update returns null for missing rule and otherwise saves the merged rule', async () => {
  const missing = fakeStore([{ rows: [] }]);
  assert.equal(await missing.store.updateAutomation('1789001', 'missing', { status: 'paused' }), null);
  assert.equal(missing.calls.length, 1);

  const existing = { id: 'rule-3', rule_json: '{"id":"rule-3","keywords":["LINK"],"status":"active"}' };
  const found = fakeStore([{ rows: [existing] }, { rowsAffected: 1 }]);
  const updated = await found.store.updateAutomation('1789001', 'rule-3', { status: 'paused' });
  assert.equal(updated.status, 'paused');
  assert.equal(JSON.parse(found.calls[1].args[2]).status, 'paused');
});

test('delete and activity APIs always scope writes by account', async () => {
  const { store, calls } = fakeStore([
    { rowsAffected: 1 },
    { rows: [{ id: 'activity-1', event_id: 'comment-5', entry_json: '{"comment":"LINK"}', created_at: '2026-12-11 12:00:00.000' }] },
    { rowsAffected: 1 },
    { rowsAffected: 1 }
  ]);
  await store.deleteAutomation('1789001', 'rule-3');
  const logs = await store.listActivity('1789001', 300);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].comment, 'LINK');
  await store.appendActivity('1789001', { eventId: 'comment-6', comment: 'GUIDE' });
  await store.clearActivity('1789001');
  assert.match(calls[0].sql, /account_id = \? AND id = \?/);
  assert.deepEqual(calls[0].args, ['1789001', 'rule-3']);
  assert.match(calls[1].sql, /LIMIT 200$/);
  assert.deepEqual(calls[1].args, ['1789001']);
  assert.deepEqual(calls[2].args.slice(1, 3), ['1789001', 'comment-6']);
  assert.match(calls[3].sql, /WHERE account_id = \?/);
});

test('webhook event claims deduplicate by account/event and only reclaim failed claims', async () => {
  const { store, calls } = fakeStore([
    { rowsAffected: 1 },
    { rowsAffected: 0 },
    { rowsAffected: 0 },
    { rowsAffected: 1 }
  ]);
  const event = { comment_id: 'comment-8' };
  assert.equal(await store.claimWebhookEvent('1789001', 'comment-8', event), true);
  assert.equal(await store.claimWebhookEvent('1789001', 'comment-8', event), false);
  await store.updateWebhookEvent('1789001', 'comment-8', 'processed');
  assert.match(calls[0].sql, /INSERT IGNORE/);
  assert.match(calls[0].sql, /'processing'/);
  assert.deepEqual(calls[0].args.slice(0, 2), ['1789001', 'comment-8']);
  assert.match(calls[2].sql, /status IN \('failed', 'received'\)/);
  assert.deepEqual(calls[2].args, ['1789001', 'comment-8']);
  assert.deepEqual(calls[3].args, ['processed', null, '1789001', 'comment-8']);
});

test('failed webhook event claims can be safely retried', async () => {
  const { store, calls } = fakeStore([{ rowsAffected: 0 }, { rowsAffected: 1 }]);
  assert.equal(await store.claimWebhookEvent('1789001', 'comment-9', { text: 'GUIDE' }), true);
  assert.match(calls[1].sql, /SET status = 'processing'/);
  assert.match(calls[1].sql, /status IN \('failed', 'received'\)/);
});

test('driver failures are sanitized before returning to the app', async () => {
  const store = createStore({ databaseUrl, connectImpl: () => ({ execute: async () => { throw new Error(`bad password ${databaseUrl}`); } }) });
  await assert.rejects(store.listAutomations('1789001'), (error) => {
    assert.equal(error.status, 503);
    assert.doesNotMatch(error.message, /unit-test|localhost/);
    return true;
  });
});
