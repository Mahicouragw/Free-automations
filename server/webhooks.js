import crypto from 'node:crypto';

const MAX_COMMENT_LENGTH = 2_000;

const timingSafeTextEqual = (left, right) => {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
};

export function verifyInstagramWebhookSignature(rawBody, signature, appSecret) {
  if (!Buffer.isBuffer(rawBody) || !rawBody.length || !signature || !appSecret) return false;
  const expected = `sha256=${crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
  return timingSafeTextEqual(signature, expected);
}

export function extractInstagramComments(payload) {
  if (payload?.object !== 'instagram' || !Array.isArray(payload.entry)) return [];
  const comments = [];
  for (const entry of payload.entry) {
    const accountId = typeof entry?.id === 'string' || typeof entry?.id === 'number' ? String(entry.id) : '';
    if (!accountId || !Array.isArray(entry.changes)) continue;
    for (const change of entry.changes) {
      if (change?.field !== 'comments') continue;
      const value = change.value || {};
      const eventId = value.id || value.comment_id;
      const mediaId = value.media?.id || value.media_id;
      const text = typeof value.text === 'string' ? value.text.trim().slice(0, MAX_COMMENT_LENGTH) : '';
      if (!eventId || !mediaId || !text) continue;
      const commenterId = value.from?.id == null ? '' : String(value.from.id);
      if (commenterId && commenterId === accountId) continue;
      comments.push({
        accountId,
        eventId: String(eventId),
        mediaId: String(mediaId),
        text,
        commenterUsername: typeof value.from?.username === 'string' ? value.from.username.slice(0, 100) : ''
      });
    }
  }
  return comments;
}

const normalized = (value) => String(value || '').trim().toLocaleLowerCase();

export function findMatchingAutomation(comment, automations) {
  let followerGateBlocked = false;
  for (const rule of automations || []) {
    if (rule?.status !== 'active' || String(rule.reelId || '') !== comment.mediaId) continue;
    const text = normalized(comment.text);
    const keywords = Array.isArray(rule.keywords) ? rule.keywords.map(normalized).filter(Boolean) : [];
    const keywordMatches = keywords.some((keyword) => rule.match === 'exact' ? text === keyword : text.includes(keyword));
    if (!keywordMatches) continue;
    if (rule.followerGate) {
      followerGateBlocked = true;
      continue;
    }
    return { rule, reason: null };
  }
  return { rule: null, reason: followerGateBlocked ? 'follower_status_unavailable' : 'no_active_rule_match' };
}

export async function processInstagramComment(comment, storage) {
  const claimed = await storage.claimWebhookEvent(comment.accountId, comment.eventId, {
    mediaId: comment.mediaId,
    text: comment.text,
    commenterUsername: comment.commenterUsername
  });
  if (!claimed) return { status: 'duplicate' };

  try {
    const automations = await storage.listAutomations(comment.accountId);
    const { rule, reason } = findMatchingAutomation(comment, automations);
    const status = rule ? 'matched' : 'ignored';
    await storage.updateWebhookEvent(comment.accountId, comment.eventId, status, reason);
    if (rule) {
      // The match is recorded for review. No Instagram DM or public reply is sent here.
      await storage.appendActivity(comment.accountId, {
        type: 'comment_keyword_match',
        eventId: comment.eventId,
        automationId: rule.id,
        mediaId: comment.mediaId,
        comment: comment.text,
        username: comment.commenterUsername,
        delivery: 'disabled'
      });
    }
    return { status, automationId: rule?.id || null };
  } catch {
    try { await storage.updateWebhookEvent(comment.accountId, comment.eventId, 'failed', 'processing_failed'); } catch { /* Meta retry can recover a failed claim. */ }
    throw new Error('Webhook event could not be processed.');
  }
}

export function createInstagramWebhookHandlers({ env = process.env, storage }) {
  return {
    async get(req, res) {
      const verifyToken = env.META_WEBHOOK_VERIFY_TOKEN;
      if (!verifyToken) return res.status(503).json({ error: 'Instagram webhook verification is not configured.' });
      const mode = req.query?.['hub.mode'];
      const token = req.query?.['hub.verify_token'];
      const challenge = req.query?.['hub.challenge'];
      if (mode !== 'subscribe' || !timingSafeTextEqual(token, verifyToken) || typeof challenge !== 'string') return res.sendStatus(403);
      return res.status(200).send(challenge);
    },

    async post(req, res) {
      const appSecret = env.META_APP_SECRET;
      if (!appSecret) return res.status(503).json({ error: 'Instagram webhook signature verification is not configured.' });
      const signature = req.get?.('x-hub-signature-256') || req.headers?.['x-hub-signature-256'];
      if (!verifyInstagramWebhookSignature(req.rawBody, signature, appSecret)) return res.sendStatus(401);

      const comments = extractInstagramComments(req.body);
      if (!comments.length) return res.status(200).json({ ok: true, received: 0, matched: 0, duplicates: 0, delivery: 'disabled' });
      if (!storage.hasConfig()) return res.status(503).json({ error: 'ReplyFlow storage is not configured for webhook processing.' });

      let matched = 0;
      let duplicates = 0;
      for (const comment of comments) {
        try {
          const result = await processInstagramComment(comment, storage);
          if (result.status === 'duplicate') duplicates += 1;
          if (result.status === 'matched') matched += 1;
        } catch {
          return res.status(503).json({ error: 'ReplyFlow could not process this Instagram event; Meta may retry it.' });
        }
      }
      return res.status(200).json({ ok: true, received: comments.length, matched, duplicates, delivery: 'disabled' });
    }
  };
}
