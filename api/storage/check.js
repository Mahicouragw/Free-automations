import { checkStoreConnection, hasStoreConfig } from '../../server/store.js';

let lastCheckAt = 0;

export default async function handler(req, res) {
  if (process.env.VERCEL_ENV !== 'preview') return res.status(404).json({ ok: false, error: 'Not found.' });
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'Method not allowed.' });
  if (Date.now() - lastCheckAt < 15_000) return res.status(429).json({ ok: false, error: 'Please wait a few seconds before checking again.' });
  lastCheckAt = Date.now();
  if (!hasStoreConfig()) return res.status(503).json({ ok: false, error: 'TiDB connection is not configured for this Preview.' });

  try {
    await checkStoreConnection();
    return res.status(200).json({ ok: true, storage: 'connected', database: 'test', tables: 'ready' });
  } catch (error) {
    return res.status(error.status || 503).json({ ok: false, error: error.message || 'TiDB connection check failed.' });
  }
}
