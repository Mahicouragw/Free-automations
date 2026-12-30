import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getInstagramAccounts, getInstagramMedia, instagramConfig } from './instagram.js';

const app = express();
const port = Number(process.env.PORT || 3001);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use(cors());
app.use(express.json({ verify: (req, _res, buf) => { req.rawBody = buf; } }));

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

app.get('/api/health', (_req, res) => {
  const config = instagramConfig();
  res.json({ ok: true, demo: demo(), connected: Boolean(config.token), integration: 'instagram-unified-login' });
});
app.get('/api/instagram/account', async (_req, res) => {
  if (!instagramConfig().token) return res.json({ connected: false, demo: demo(), accounts: [] });
  try {
    const accounts = await getInstagramAccounts();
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
  if (demo() && !instagramConfig().token) return res.json({ reels: demoReels, demo: true });
  try {
    const config = instagramConfig();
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
app.get('/api/automations', (_req, res) => res.json({ automations }));
app.post('/api/automations', (req, res) => {
  const rule = req.body;
  if (!rule?.reelId || !Array.isArray(rule.keywords) || !rule.keywords.length) return res.status(400).json({ error: 'Choose a Reel and add at least one keyword.' });
  const now = new Date().toISOString();
  const saved = { ...rule, id: rule.id || crypto.randomUUID(), status: rule.status || 'active', updatedAt: now };
  automations = [saved, ...automations.filter((r) => r.id !== saved.id)];
  res.status(201).json({ automation: saved });
});
app.patch('/api/automations/:id', (req, res) => {
  automations = automations.map((r) => r.id === req.params.id ? { ...r, ...req.body, updatedAt: new Date().toISOString() } : r);
  res.json({ automations });
});
app.delete('/api/automations/:id', (req, res) => { automations = automations.filter((r) => r.id !== req.params.id); res.json({ ok: true }); });
app.get('/api/logs', (_req, res) => res.json({ logs }));
app.delete('/api/logs', (_req, res) => { logs = []; res.json({ ok: true }); });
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
app.listen(port, '0.0.0.0', () => console.log(`ReplyFlow API listening on ${port} · ${demo() ? 'demo mode' : 'live scaffold'}`));
