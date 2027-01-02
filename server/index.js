import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getInstagramAccounts, getInstagramMedia, instagramConfig } from './instagram.js';
import {
  clearOAuthStateCookie, clearSessionCookie, readOAuthState,
  readSession, setOAuthStateCookie, setSessionCookie
} from './session.js';
import {
  checkStoreConnection, clearActivity, deleteAutomation, hasStoreConfig, listActivity, listAutomations,
  saveAutomation, updateAutomation
} from './store.js';

const app = express();
const port = Number(process.env.PORT || 3001);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const allowedOrigins = new Set((process.env.APP_ALLOWED_ORIGINS || 'capacitor://localhost,https://localhost').split(',').map((value) => value.trim()).filter(Boolean));
app.use(cors({
  credentials: true,
  origin(origin, callback) {
    if (!origin) return callback(null, false);
    if (allowedOrigins.has(origin)) return callback(null, origin);
    if (process.env.VERCEL_URL && origin === `https://${process.env.VERCEL_URL}`) return callback(null, origin);
    return callback(null, false);
  }
}));
app.use(express.json({ verify: (req, _res, buf) => { req.rawBody = buf; } }));
app.disable('x-powered-by');

const sessionSecret = () => process.env.REPLYFLOW_SESSION_SECRET || '';
const metaOAuthConfig = () => ({
  appId: process.env.META_APP_ID || '',
  appSecret: process.env.META_APP_SECRET || '',
  configId: process.env.META_INSTAGRAM_CONFIG_ID || process.env.INSTAGRAM_CONFIG_ID || '',
  redirectUri: process.env.META_OAUTH_REDIRECT_URI || '',
  apiVersion: process.env.META_GRAPH_API_VERSION || 'v27.0'
});
const hasAnyOAuthSetting = () => {
  const cfg = metaOAuthConfig();
  return Boolean(cfg.appId || cfg.appSecret || cfg.configId || cfg.redirectUri);
};
const oauthReady = () => {
  const cfg = metaOAuthConfig();
  if (!cfg.appId || !cfg.appSecret || !cfg.configId || !cfg.redirectUri || !sessionSecret()) return false;
  try { return new URL(cfg.redirectUri).protocol === 'https:'; } catch { return false; }
};
const authRequired = () => Boolean(process.env.META_ACCESS_TOKEN || process.env.IG_ACCESS_TOKEN || hasAnyOAuthSetting());
const requestSession = (req) => readSession(req, sessionSecret());
const requestInstagramConfig = (req) => instagramConfig(process.env, requestSession(req));
const timingSafeTextEqual = (left, right) => {
  const a = Buffer.from(String(left)); const b = Buffer.from(String(right));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const authErrorRedirect = (res, code) => res.redirect(302, `/?instagram_auth=${encodeURIComponent(code)}`);

app.get('/api/session', (req, res) => {
  const session = requestSession(req);
  res.json({
    required: authRequired(),
    authenticated: !authRequired() || Boolean(session),
    connected: Boolean(session),
    account: session ? { id: session.accountId, username: session.username } : null,
    demo: demo()
  });
});
app.post('/api/session/login', (_req, res) => res.status(410).json({ error: 'Separate ReplyFlow password sign-in is disabled. Use Connect Instagram.' }));
app.post('/api/session/logout', (req, res) => {
  clearSessionCookie(res, req);
  res.json({ authenticated: false });
});
app.get('/api/auth/instagram', (req, res) => {
  if (!oauthReady()) return authErrorRedirect(res, 'setup_required');
  const cfg = metaOAuthConfig();
  const state = crypto.randomBytes(32).toString('base64url');
  setOAuthStateCookie(res, req, state);
  const authorizeUrl = new URL(`https://www.facebook.com/${cfg.apiVersion}/dialog/oauth`);
  authorizeUrl.search = new URLSearchParams({
    client_id: cfg.appId,
    config_id: cfg.configId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    state,
    prompt: 'login'
  }).toString();
  res.redirect(302, authorizeUrl.toString());
});
app.get('/api/auth/instagram/callback', async (req, res) => {
  const expectedState = readOAuthState(req);
  const suppliedState = typeof req.query.state === 'string' ? req.query.state : '';
  clearOAuthStateCookie(res, req);
  if (!oauthReady()) return authErrorRedirect(res, 'setup_required');
  if (req.query.error) return authErrorRedirect(res, 'cancelled');
  if (!expectedState || !suppliedState || !timingSafeTextEqual(expectedState, suppliedState)) return authErrorRedirect(res, 'state_invalid');
  if (typeof req.query.code !== 'string' || !req.query.code) return authErrorRedirect(res, 'code_missing');

  const cfg = metaOAuthConfig();
  try {
    const tokenUrl = new URL(`https://graph.facebook.com/${cfg.apiVersion}/oauth/access_token`);
    tokenUrl.search = new URLSearchParams({
      client_id: cfg.appId,
      client_secret: cfg.appSecret,
      redirect_uri: cfg.redirectUri,
      code: req.query.code
    }).toString();
    const tokenResponse = await fetch(tokenUrl, { signal: AbortSignal.timeout(15_000) });
    const tokenData = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || tokenData.error || typeof tokenData.access_token !== 'string' || !tokenData.access_token) {
      return authErrorRedirect(res, 'token_exchange_failed');
    }

    const accounts = await getInstagramAccounts({ token: tokenData.access_token, appSecret: cfg.appSecret, apiVersion: cfg.apiVersion, accountId: '' });
    if (accounts.length !== 1) return authErrorRedirect(res, 'select_one_account');
    const account = accounts[0];
    const now = Math.floor(Date.now() / 1000);
    const expiresIn = Number(tokenData.expires_in);
    const session = {
      iat: now,
      ...(Number.isFinite(expiresIn) && expiresIn > 0 ? { exp: now + expiresIn } : {}),
      token: tokenData.access_token,
      accountId: String(account.id),
      username: String(account.username || '')
    };
    setSessionCookie(res, req, session, sessionSecret());
    return authErrorRedirect(res, 'connected');
  } catch {
    return authErrorRedirect(res, 'account_lookup_failed');
  }
});
app.use('/api', (req, res, next) => {
  if (req.path === '/health' || req.path === '/session' || req.path.startsWith('/session/') || req.path.startsWith('/auth/instagram') || req.path.startsWith('/webhooks/')) return next();
  if (!authRequired()) return next();
  if (!requestSession(req)) return res.status(401).json({ error: 'Connect your Instagram account to access this workspace.', code: 'INSTAGRAM_LOGIN_REQUIRED' });
  next();
});

let automations = [];
let logs = [];
const demoReels = [
  { id: 'reel-01', caption: 'The 3-minute morning reset I swear by ☀️', views: '24.8k', comments: 142, thumbnail: 'https://images.unsplash.com/photo-1499209974431-9dddcece7f88?auto=format&fit=crop&w=600&q=85', date: '2 days ago' },
  { id: 'reel-02', caption: 'A little reminder to make room for good things ✨', views: '18.2k', comments: 86, thumbnail: 'https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?auto=format&fit=crop&w=600&q=85', date: '5 days ago' },
  { id: 'reel-03', caption: 'What I wish I knew before starting my business', views: '12.6k', comments: 59, thumbnail: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=600&q=85', date: '1 week ago' },
  { id: 'reel-04', caption: 'Your Sunday reset checklist, saved in one place 📝', views: '9.4k', comments: 37, thumbnail: 'https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=600&q=85', date: '2 weeks ago' }
];

// Live comment sending is intentionally fail-closed until durable rule storage,
// webhook deduplication, and Meta delivery policy checks are implemented.
const LIVE_AUTOMATION_AVAILABLE = false;
let demoMode = true;
const demo = () => !LIVE_AUTOMATION_AVAILABLE || demoMode;
const logEvent = (entry) => { logs.unshift({ id: crypto.randomUUID(), time: new Date().toISOString(), ...entry }); logs = logs.slice(0, 200); };

app.get('/api/health', (req, res) => {
  res.json({ ok: true, demo: demo(), connected: Boolean(requestSession(req)), integration: 'instagram-unified-login' });
});

let lastStorageCheckAt = 0;
app.get('/api/storage/check', async (_req, res) => {
  if (process.env.VERCEL_ENV !== 'preview') return res.status(404).json({ ok: false, error: 'Not found.' });
  if (Date.now() - lastStorageCheckAt < 15_000) return res.status(429).json({ ok: false, error: 'Please wait a few seconds before checking again.' });
  lastStorageCheckAt = Date.now();
  if (!hasStoreConfig()) return res.status(503).json({ ok: false, error: 'TiDB connection is not configured for this Preview.' });
  try {
    await checkStoreConnection();
    return res.json({ ok: true, storage: 'connected', database: 'test', tables: 'ready' });
  } catch (error) {
    return res.status(error.status || 503).json({ ok: false, error: error.message || 'TiDB connection check failed.' });
  }
});
app.get('/api/instagram/account', async (req, res) => {
  const config = requestInstagramConfig(req);
  if (!requestSession(req) || !config.token) return res.json({ connected: false, demo: demo(), accounts: [] });
  try {
    const accounts = await getInstagramAccounts(config);
    res.json({ connected: true, demo: demo(), accounts });
  } catch (error) {
    res.status(error.status || 502).json({ connected: false, error: error.message, code: error.code || 'INSTAGRAM_API_ERROR' });
  }
});
app.post('/api/mode', (req, res) => {
  if (typeof req.body?.demo !== 'boolean') return res.status(400).json({ error: 'Provide a boolean demo value.' });
  if (!req.body.demo) return res.status(409).json({ demo: true, error: 'Live automation is not enabled yet. Account and Reel reads are safe to test; comment delivery is still being built.' });
  demoMode = true;
  res.json({ demo: true });
});
app.get('/api/auth/instagram', async (_req, res) => {
  if (demo()) return res.status(409).json({ error: 'Demo mode is on. Turn it off after the server token is configured.' });
  try {
    const accounts = await getInstagramAccounts();
    res.json({ connected: true, accounts });
  } catch (error) {
    res.status(error.status || 502).json({ error: error.message, code: error.code || 'INSTAGRAM_API_ERROR' });
  }
});
app.get('/api/reels', async (req, res) => {
  if (demo() && !requestSession(req)) return res.json({ reels: demoReels, demo: true });
  try {
    const config = requestInstagramConfig(req);
    const accounts = await getInstagramAccounts(config);
    const requested = req.query.accountId;
    const account = requested ? accounts.find((item) => item.id === requested) : accounts[0];
    if (!account) return res.status(403).json({ error: 'That Instagram account is not assigned to this app token.' });
    const reels = await getInstagramMedia(account.id, config);
    res.json({ reels, demo: false, account: { id: account.id, username: account.username } });
  } catch (error) {
    res.status(error.status || 502).json({ error: error.message, code: error.code || 'INSTAGRAM_API_ERROR' });
  }
});
app.get('/api/automations', async (req, res) => {
  const session = requestSession(req);
  if (!session) return res.json({ automations });
  if (!hasStoreConfig()) return res.status(503).json({ error: 'ReplyFlow database is not configured; this connected account cannot save rules reliably.', code: 'STORE_NOT_CONFIGURED' });
  try { return res.json({ automations: await listAutomations(session.accountId) }); }
  catch (error) { return res.status(error.status || 503).json({ error: error.message, code: error.code || 'STORE_UNAVAILABLE' }); }
});
app.post('/api/automations', async (req, res) => {
  const rule = req.body;
  if (!rule?.reelId || !Array.isArray(rule.keywords) || !rule.keywords.length) return res.status(400).json({ error: 'Choose a Reel and add at least one keyword.' });
  const session = requestSession(req);
  if (session && !hasStoreConfig()) return res.status(503).json({ error: 'ReplyFlow database is not configured; this connected account cannot save rules reliably.', code: 'STORE_NOT_CONFIGURED' });
  const now = new Date().toISOString();
  const saved = { ...rule, id: rule.id || crypto.randomUUID(), status: rule.status || 'active', updatedAt: now };
  try {
    const result = session ? await saveAutomation(session.accountId, saved) : saved;
    if (!session) automations = [result, ...automations.filter((item) => item.id !== result.id)];
    return res.status(201).json({ automation: result });
  } catch (error) { return res.status(error.status || 503).json({ error: error.message, code: error.code || 'STORE_UNAVAILABLE' }); }
});
app.patch('/api/automations/:id', async (req, res) => {
  const session = requestSession(req);
  if (session && !hasStoreConfig()) return res.status(503).json({ error: 'ReplyFlow database is not configured; this connected account cannot save rules reliably.', code: 'STORE_NOT_CONFIGURED' });
  try {
    if (session) {
      const updated = await updateAutomation(session.accountId, req.params.id, req.body);
      if (!updated) return res.status(404).json({ error: 'Automation not found.' });
      return res.json({ automation: updated });
    }
    automations = automations.map((item) => item.id === req.params.id ? { ...item, ...req.body, updatedAt: new Date().toISOString() } : item);
    return res.json({ automations });
  } catch (error) { return res.status(error.status || 503).json({ error: error.message, code: error.code || 'STORE_UNAVAILABLE' }); }
});
app.delete('/api/automations/:id', async (req, res) => {
  const session = requestSession(req);
  if (session && !hasStoreConfig()) return res.status(503).json({ error: 'ReplyFlow database is not configured; this connected account cannot save rules reliably.', code: 'STORE_NOT_CONFIGURED' });
  try {
    if (session) await deleteAutomation(session.accountId, req.params.id);
    else automations = automations.filter((item) => item.id !== req.params.id);
    return res.json({ ok: true });
  } catch (error) { return res.status(error.status || 503).json({ error: error.message, code: error.code || 'STORE_UNAVAILABLE' }); }
});
app.get('/api/logs', async (req, res) => {
  const session = requestSession(req);
  if (!session) return res.json({ logs });
  if (!hasStoreConfig()) return res.status(503).json({ error: 'ReplyFlow database is not configured.', code: 'STORE_NOT_CONFIGURED' });
  try { return res.json({ logs: await listActivity(session.accountId) }); }
  catch (error) { return res.status(error.status || 503).json({ error: error.message, code: error.code || 'STORE_UNAVAILABLE' }); }
});
app.delete('/api/logs', async (req, res) => {
  const session = requestSession(req);
  if (session && !hasStoreConfig()) return res.status(503).json({ error: 'ReplyFlow database is not configured.', code: 'STORE_NOT_CONFIGURED' });
  try {
    if (session) await clearActivity(session.accountId);
    else logs = [];
    return res.json({ ok: true });
  } catch (error) { return res.status(error.status || 503).json({ error: error.message, code: error.code || 'STORE_UNAVAILABLE' }); }
});
app.post('/api/simulate', (req, res) => {
  const { automationId, comment = 'LINK please!', username = 'maya.creates', rule: suppliedRule } = req.body;
  const rule = automations.find((r) => r.id === automationId) || suppliedRule || automations[0];
  if (!rule) return res.status(404).json({ error: 'Create an automation before testing it.' });
  const result = { username, comment, reelId: rule.reelId, follower: rule.followerGate ? 'unknown' : 'not_required', dm: 'sent (simulated)', reply: 'sent (simulated)', automationId: rule.id };
  logEvent(result);
  res.json({ result, demo: true });
});

app.get('/api/webhooks/instagram', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token && token === process.env.META_WEBHOOK_VERIFY_TOKEN) return res.status(200).send(challenge);
  return res.sendStatus(403);
});
app.post('/api/webhooks/instagram', (req, res) => {
  const signature = req.get('x-hub-signature-256');
  if (process.env.META_APP_SECRET && signature) {
    const expected = `sha256=${crypto.createHmac('sha256', process.env.META_APP_SECRET).update(req.rawBody).digest('hex')}`;
    const a = Buffer.from(signature); const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.sendStatus(401);
  } else if (!demo()) return res.sendStatus(401);
  logEvent({ type: 'webhook_received', payload: req.body, status: 'received' });
  res.sendStatus(200);
});

if (process.env.NODE_ENV === 'production') {
  const dist = path.resolve(__dirname, '../dist');
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}
if (process.env.VERCEL !== '1') {
  app.listen(port, '0.0.0.0', () => console.log(`ReplyFlow API listening on ${port} · ${demo() ? 'demo mode' : 'live scaffold'}`));
}

export default app;
