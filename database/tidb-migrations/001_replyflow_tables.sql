-- Select the existing `test` database in the TiDB SQL Editor, then apply this
-- migration. The tables are ReplyFlow-prefixed; connect the server to `/test`.
USE test;

CREATE TABLE IF NOT EXISTS replyflow_automations (
  account_id VARCHAR(64) NOT NULL,
  id VARCHAR(128) NOT NULL,
  rule_json JSON NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (account_id, id),
  KEY replyflow_automations_updated_idx (account_id, updated_at)
);

CREATE TABLE IF NOT EXISTS replyflow_activity (
  id CHAR(36) NOT NULL,
  account_id VARCHAR(64) NOT NULL,
  event_id VARCHAR(191) NULL,
  entry_json JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY replyflow_activity_account_created_idx (account_id, created_at)
);

CREATE TABLE IF NOT EXISTS replyflow_webhook_events (
  account_id VARCHAR(64) NOT NULL,
  event_id VARCHAR(191) NOT NULL,
  payload_json JSON NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'received',
  error_text VARCHAR(1000) NULL,
  received_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  processed_at DATETIME(3) NULL,
  PRIMARY KEY (account_id, event_id),
  KEY replyflow_webhook_status_idx (status, received_at)
);
