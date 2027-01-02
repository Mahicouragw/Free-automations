import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  createInstagramWebhookHandlers,
  extractInstagramComments,
  findMatchingAutomation,
  processInstagramComment,
  verifyInstagramWebhookSignature
} from './webhooks.js';

const appSecret = 'unit-test-meta-secret';
const makeBody = (payload) => Buffer.from(JSON.stringify(payload));
const signatureFor = (rawBody) => `sha256=${crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
const capture = () => ({
  statusCode: 200,
  body: null,
  text: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
  send(text) { this.text = text; return this; },
  sendStatus(code) { this.statusCode = code; return this; }
});
const commentPayload = {
  object: 'instagram',
  entry: [{
    id: '1789001',
    changes: [{ field: 'comments', value: {
      id: 'comment-1', text: 'Please send me the GUIDE', from: { id: 'visitor-9', username: 'reader' }, media: { id: 'reel-7' }
    } }]
  }]
};

const activeRule = {
  id: 'rule-1',
  reelId: 'reel-7',
  keywords: ['guide'],
  match: 'contains',
  status: 'active',
  followerGate: false,
  dmText: 'Not sent by the webhook processor'
};

function fakeStorage(overrides = {}) {
  const calls = [];
  const storage = {
    hasConfig: () => true,
    claimWebhookEvent: async (...args) => { calls.push(['claim', ...args]); return true; },
    listAutomations: async (...args) => { calls.push(['list', ...args]); return [activeRule]; },
    updateWebhookEvent: async (...args) => { calls.push(['update', ...args]); },
    appendActivity: async (...args) => { calls.push(['activity', ...args]); },
    ...overrides
  };
  return { storage, calls };
}

test('Instagram webhook signature validates exact raw bytes with HMAC SHA-256', () => {
  const rawBody = makeBody(commentPayload);
  assert.equal(verifyInstagramWebhookSignature(rawBody, signatureFor(rawBody), appSecret), true);
  assert.equal(verifyInstagramWebhookSignature(Buffer.from(`${rawBody} `), signatureFor(rawBody), appSecret), false);
  assert.equal(verifyInstagramWebhookSignature(rawBody, signatureFor(rawBody), ''), false);
});

test('comment extraction keeps only usable third-party Instagram comment events', () => {
  const payload = {
    object: 'instagram',
    entry: [{
      id: '1789001',
      changes: [
        { field: 'comments', value: { id: 'comment-1', text: ' GUIDE ', from: { id: 'visitor-9', username: 'reader' }, media: { id: 'reel-7' } } },
        { field: 'comments', value: { id: 'own-comment', text: 'GUIDE', from: { id: '1789001' }, media: { id: 'reel-7' } } },
        { field: 'likes', value: { id: 'like-1' } },
        { field: 'comments', value: { id: 'missing-media', text: 'GUIDE' } }
      ]
    }]
  };
  assert.deepEqual(extractInstagramComments(payload), [{
    accountId: '1789001', eventId: 'comment-1', mediaId: 'reel-7', text: 'GUIDE', commenterUsername: 'reader'
  }]);
  assert.deepEqual(extractInstagramComments({ object: 'page', entry: payload.entry }), []);
});

test('rule matching checks account media, active state, and exact or contains keywords', () => {
  const comment = { mediaId: 'reel-7', text: 'Please GUIDE me' };
  assert.equal(findMatchingAutomation(comment, [{ ...activeRule, status: 'paused' }, activeRule]).rule.id, 'rule-1');
  assert.equal(findMatchingAutomation(comment, [{ ...activeRule, reelId: 'other-reel' }]).reason, 'no_active_rule_match');
  assert.equal(findMatchingAutomation(comment, [{ ...activeRule, match: 'exact' }]).reason, 'no_active_rule_match');
  assert.equal(findMatchingAutomation({ ...comment, text: '  GUIDE ' }, [{ ...activeRule, match: 'exact' }]).rule.id, 'rule-1');
  assert.equal(findMatchingAutomation(comment, [{ ...activeRule, followerGate: true }]).reason, 'follower_status_unavailable');
});

test('processing claims each comment once and records a match without delivering a DM', async () => {
  const { storage, calls } = fakeStorage();
  const comment = extractInstagramComments(commentPayload)[0];
  const result = await processInstagramComment(comment, storage);

  assert.deepEqual(result, { status: 'matched', automationId: 'rule-1' });
  assert.equal(calls[0][0], 'claim');
  assert.deepEqual(calls[0].slice(1, 3), ['1789001', 'comment-1']);
  assert.deepEqual(calls[2], ['update', '1789001', 'comment-1', 'matched', null]);
  assert.equal(calls[3][0], 'activity');
  assert.equal(calls[3][2].delivery, 'disabled');
  assert.equal(calls.some(([kind]) => kind === 'send-dm'), false);

  storage.claimWebhookEvent = async () => false;
  const duplicate = await processInstagramComment(comment, storage);
  assert.deepEqual(duplicate, { status: 'duplicate' });
});

test('verification GET uses configured token and returns the exact challenge', async () => {
  const { storage } = fakeStorage();
  const handlers = createInstagramWebhookHandlers({ env: { META_WEBHOOK_VERIFY_TOKEN: 'private-check-token' }, storage });
  const good = capture();
  await handlers.get({ query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'private-check-token', 'hub.challenge': 'challenge-abc' } }, good);
  assert.equal(good.statusCode, 200);
  assert.equal(good.text, 'challenge-abc');

  const bad = capture();
  await handlers.get({ query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': 'challenge-abc' } }, bad);
  assert.equal(bad.statusCode, 403);
});

test('POST rejects missing or invalid signatures before touching storage', async () => {
  const { storage, calls } = fakeStorage();
  const handlers = createInstagramWebhookHandlers({ env: { META_APP_SECRET: appSecret }, storage });
  const rawBody = makeBody(commentPayload);
  const response = capture();
  await handlers.post({ body: commentPayload, rawBody, headers: {}, get: () => '' }, response);
  assert.equal(response.statusCode, 401);
  assert.equal(calls.length, 0);
});

test('signed POST deduplicates and reports matched events while delivery stays disabled', async () => {
  const { storage, calls } = fakeStorage();
  const handlers = createInstagramWebhookHandlers({ env: { META_APP_SECRET: appSecret }, storage });
  const rawBody = makeBody(commentPayload);
  const response = capture();
  await handlers.post({
    body: commentPayload,
    rawBody,
    headers: { 'x-hub-signature-256': signatureFor(rawBody) },
    get: (name) => name === 'x-hub-signature-256' ? signatureFor(rawBody) : undefined
  }, response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body, { ok: true, received: 1, matched: 1, duplicates: 0, delivery: 'disabled' });
  assert.ok(calls.some(([kind]) => kind === 'claim'));
  assert.ok(calls.some(([kind]) => kind === 'activity'));
});

test('signed webhook with no storage fails closed and asks Meta to retry', async () => {
  const { storage } = fakeStorage({ hasConfig: () => false });
  const handlers = createInstagramWebhookHandlers({ env: { META_APP_SECRET: appSecret }, storage });
  const rawBody = makeBody(commentPayload);
  const response = capture();
  await handlers.post({
    body: commentPayload, rawBody,
    get: () => signatureFor(rawBody), headers: { 'x-hub-signature-256': signatureFor(rawBody) }
  }, response);
  assert.equal(response.statusCode, 503);
});
