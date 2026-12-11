import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

let demoMode = process.env.DEMO_MODE !== 'false';
const demo = () => demoMode;
const logEvent = (entry) => { logs.unshift({ id: crypto.randomUUID(), time: new Date().toISOString(), ...entry }); logs = logs.slice(0, 200); };

app.get('/api/health', (_req, res) => res.json({ ok: true, demo: demo(), connected: Boolean(process.env.META_ACCESS_TOKEN && process.env.IG_ACCOUNT_ID) }));
app.post('/api/mode', (req, res) => {
  if (typeof req.body?.demo !== 'boolean') return res.status(400).json({ error: 'Provide a boolean demo value.' });
  demoMode = req.body.demo;
  res.json({ demo: demoMode });
});
app.get('/api/auth/instagram', (_req, res) => {
  if (demo()) return res.json({ demo: true, connected: false, message: 'Demo mode is on. Configure Meta credentials to enable OAuth.' });
  const appId = process.env.META_APP_ID;
  const redirectUri = process.env.META_REDIRECT_URI;
  if (!appId || !redirectUri) return res.status(503).json({ error: 'Set META_APP_ID and META_REDIRECT_URI on the server first.' });
  const scope = 'instagram_basic,instagram_manage_comments,instagram_manage_messages,pages_show_list,pages_read_engagement';
  const state = crypto.randomBytes(24).toString('hex');
  res.cookie?.('oauth_state', state, { httpOnly: true, sameSite: 'lax', secure: true });
  res.json({ url: `https://www.facebook.com/v21.0/dialog/oauth?client_id=${encodeURIComponent(appId)}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}&scope=${encodeURIComponent(scope)}&response_type=code` });
});
app.get('/api/auth/instagram/callback', async (req, res) => {
  if (req.query.error) return res.status(400).send('Instagram authorization was cancelled. You can close this window.');
  if (!req.query.code) return res.status(400).send('Missing authorization code.');
  // Exchange the OAuth code on the server only. Persist tokens encrypted in production.
  res.status(501).send('OAuth callback is scaffolded. Add a token exchange and encrypted token store before live use.');
});
app.get('/api/reels', (_req, res) => res.json({ reels: demoReels, demo: demo() }));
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
