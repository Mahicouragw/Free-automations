import { connect } from '@tidbcloud/serverless';
import crypto from 'node:crypto';

export class StoreError extends Error {
  constructor(message, status = 503, code = 'STORE_UNAVAILABLE') {
    super(message);
    this.name = 'StoreError';
    this.status = status;
    this.code = code;
  }
}

export const hasStoreConfig = (env = process.env) => Boolean(env.TIDB_DATABASE_URL);

const parseJson = (value) => {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return null; }
};

const forReplyFlowDatabase = (rawUrl) => {
  try {
    const url = new URL(String(rawUrl));
    if (url.protocol !== 'mysql:') throw new Error('unsupported protocol');
    url.pathname = '/test';
    return url.toString();
  } catch {
    throw new StoreError('TIDB_DATABASE_URL must be the full MySQL-format connection string copied from TiDB Connect.');
  }
};

const safeDatabaseFailure = (error, action = 'complete the database request') => {
  const message = String(error?.message || error || '');
  if (/unknown database/i.test(message)) return new StoreError('TiDB could not find the existing `test` database on this instance. Check that the connection string belongs to your ReplyFlow Starter instance.');
  if (/no database selected|database not selected/i.test(message)) return new StoreError('TiDB did not select a database. ReplyFlow targets the existing `test` database automatically; check that this is a full TiDB MySQL connection string.');
  if (/access denied|permission|privilege/i.test(message)) return new StoreError('TiDB refused access or table creation. Check the TiDB credentials and table permissions for the `test` database.');
  if (/ssl|tls|certificate/i.test(message)) return new StoreError('The secure connection to TiDB failed. Re-copy the full connection string from TiDB Connect.');
  if (/timeout|timed out|ENOTFOUND|ECONN|fetch failed/i.test(message)) return new StoreError('ReplyFlow could not reach the TiDB endpoint. Check the Public Endpoint connection string and network access.');
  return new StoreError(`ReplyFlow could not ${action}. Check the TiDB connection string and permissions for the 'test' database.`);
};

const schemaStatements = [
  `CREATE TABLE IF NOT EXISTS replyflow_automations (
    account_id VARCHAR(64) NOT NULL,
    id VARCHAR(128) NOT NULL,
    rule_json JSON NOT NULL,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (account_id, id),
    KEY replyflow_automations_updated_idx (account_id, updated_at)
  )`,
  `CREATE TABLE IF NOT EXISTS replyflow_activity (
    id CHAR(36) NOT NULL,
    account_id VARCHAR(64) NOT NULL,
    event_id VARCHAR(191) NULL,
    entry_json JSON NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY replyflow_activity_account_created_idx (account_id, created_at)
  )`,
  `CREATE TABLE IF NOT EXISTS replyflow_webhook_events (
    account_id VARCHAR(64) NOT NULL,
    event_id VARCHAR(191) NOT NULL,
    payload_json JSON NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'received',
    error_text VARCHAR(1000) NULL,
    received_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    processed_at DATETIME(3) NULL,
    PRIMARY KEY (account_id, event_id),
    KEY replyflow_webhook_status_idx (status, received_at)
  )`
];

export function createStore({ databaseUrl = () => process.env.TIDB_DATABASE_URL, connectImpl = connect, autoCreateSchema = true } = {}) {
  const resolveUrl = typeof databaseUrl === 'function' ? databaseUrl : () => databaseUrl;
  let connection;
  let schemaReady;
  const getConnection = () => {
    const rawUrl = resolveUrl();
    if (!rawUrl) throw new StoreError('ReplyFlow durable storage is not configured. Add TIDB_DATABASE_URL as a server-only Vercel variable.');
    if (!connection) {
      const url = forReplyFlowDatabase(rawUrl);
      try { connection = connectImpl({ url, fullResult: true }); }
      catch (error) { throw safeDatabaseFailure(error, 'open the TiDB connection'); }
    }
    return connection;
  };
  const ensureSchema = async (conn) => {
    if (!autoCreateSchema) return;
    if (!schemaReady) {
      schemaReady = (async () => {
        for (const statement of schemaStatements) await conn.execute(statement);
      })().catch((error) => {
        schemaReady = null;
        throw safeDatabaseFailure(error, 'prepare ReplyFlow tables in the existing test database');
      });
    }
    await schemaReady;
  };
  const query = async (sql, args = []) => {
    const conn = getConnection();
    await ensureSchema(conn);
    try { return await conn.execute(sql, args); }
    catch (error) { throw safeDatabaseFailure(error); }
  };
  const rowsOf = (result) => Array.isArray(result?.rows) ? result.rows : [];

  return {
    async checkConnection() {
      const conn = getConnection();
      await ensureSchema(conn);
      try { await conn.execute('SELECT 1 AS replyflow_storage_ok'); }
      catch (error) { throw safeDatabaseFailure(error, 'verify the TiDB connection'); }
      return true;
    },
    async verifyExistingSchema() {
      const conn = getConnection();
      try {
        await conn.execute('SELECT 1 AS replyflow_storage_ok');
        for (const table of ['replyflow_automations', 'replyflow_activity', 'replyflow_webhook_events']) {
          await conn.execute(`SELECT 1 FROM ${table} LIMIT 0`);
        }
      } catch (error) {
        throw safeDatabaseFailure(error, 'verify the TiDB connection and existing ReplyFlow tables');
      }
      return true;
    },
    async listAutomations(accountId) {
      const result = await query('SELECT id, rule_json, updated_at FROM replyflow_automations WHERE account_id = ? ORDER BY updated_at DESC LIMIT 200', [String(accountId)]);
      return rowsOf(result).map((row) => ({ ...(parseJson(row.rule_json) || {}), id: row.id, updatedAt: row.updated_at }));
    },
    async saveAutomation(accountId, rule) {
      const now = new Date().toISOString();
      await query(
        'INSERT INTO replyflow_automations (account_id, id, rule_json, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE rule_json = VALUES(rule_json), updated_at = CURRENT_TIMESTAMP(3)',
        [String(accountId), String(rule.id), JSON.stringify(rule)]
      );
      return { ...rule, updatedAt: now };
    },
    async updateAutomation(accountId, id, patch) {
      const result = await query('SELECT id, rule_json FROM replyflow_automations WHERE account_id = ? AND id = ? LIMIT 1', [String(accountId), String(id)]);
      const current = rowsOf(result)[0];
      if (!current) return null;
      const updated = { ...(parseJson(current.rule_json) || {}), ...patch, id: current.id };
      return this.saveAutomation(accountId, updated);
    },
    async deleteAutomation(accountId, id) {
      await query('DELETE FROM replyflow_automations WHERE account_id = ? AND id = ?', [String(accountId), String(id)]);
    },
    async listActivity(accountId, limit = 200) {
      const safeLimit = Math.max(1, Math.min(200, Number(limit) || 200));
      const result = await query(`SELECT id, event_id, entry_json, created_at FROM replyflow_activity WHERE account_id = ? ORDER BY created_at DESC LIMIT ${safeLimit}`, [String(accountId)]);
      return rowsOf(result).map((row) => ({ ...(parseJson(row.entry_json) || {}), id: row.id, eventId: row.event_id, time: row.created_at }));
    },
    async appendActivity(accountId, entry) {
      const id = crypto.randomUUID();
      await query('INSERT INTO replyflow_activity (id, account_id, event_id, entry_json, created_at) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP(3))', [id, String(accountId), entry.eventId || null, JSON.stringify(entry)]);
      return { ...entry, id, time: new Date().toISOString() };
    },
    async clearActivity(accountId) {
      await query('DELETE FROM replyflow_activity WHERE account_id = ?', [String(accountId)]);
    },
    async claimWebhookEvent(accountId, eventId, payload) {
      const account = String(accountId);
      const event = String(eventId);
      const result = await query(
        'INSERT IGNORE INTO replyflow_webhook_events (account_id, event_id, payload_json, status, received_at) VALUES (?, ?, ?, \'processing\', CURRENT_TIMESTAMP(3))',
        [account, event, JSON.stringify(payload)]
      );
      if (Number(result?.rowsAffected || 0) === 1) return true;

      // Reclaim a failed event or a processing lease left behind by a crashed function.
      const reclaimed = await query(
        `UPDATE replyflow_webhook_events
         SET status = 'processing', error_text = NULL, received_at = CURRENT_TIMESTAMP(3), processed_at = NULL
         WHERE account_id = ? AND event_id = ?
           AND (status IN ('failed', 'received') OR (status = 'processing' AND received_at < DATE_SUB(CURRENT_TIMESTAMP(3), INTERVAL 5 MINUTE)))`,
        [account, event]
      );
      return Number(reclaimed?.rowsAffected || 0) === 1;
    },
    async updateWebhookEvent(accountId, eventId, status, error = null) {
      const allowedStatuses = new Set(['received', 'processing', 'matched', 'ignored', 'failed', 'processed']);
      if (!allowedStatuses.has(status)) throw new StoreError('Invalid webhook event status.', 400, 'INVALID_WEBHOOK_STATUS');
      await query('UPDATE replyflow_webhook_events SET status = ?, error_text = ?, processed_at = CURRENT_TIMESTAMP(3) WHERE account_id = ? AND event_id = ?', [status, error, String(accountId), String(eventId)]);
    }
  };
}

const defaultStore = createStore();
export const checkStoreConnection = (...args) => defaultStore.checkConnection(...args);
export const verifyExistingStoreSchema = (...args) => defaultStore.verifyExistingSchema(...args);
export const listAutomations = (...args) => defaultStore.listAutomations(...args);
export const saveAutomation = (...args) => defaultStore.saveAutomation(...args);
export const updateAutomation = (...args) => defaultStore.updateAutomation(...args);
export const deleteAutomation = (...args) => defaultStore.deleteAutomation(...args);
export const listActivity = (...args) => defaultStore.listActivity(...args);
export const appendActivity = (...args) => defaultStore.appendActivity(...args);
export const clearActivity = (...args) => defaultStore.clearActivity(...args);
export const claimWebhookEvent = (...args) => defaultStore.claimWebhookEvent(...args);
export const updateWebhookEvent = (...args) => defaultStore.updateWebhookEvent(...args);
