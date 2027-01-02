export function createStorageCheckHandler({
  environment,
  checkConnection,
  hasConfig,
  minIntervalMs = 15_000,
  now = Date.now,
  env = process.env
}) {
  let lastCheckAt = 0;

  return async function storageCheckHandler(req, res) {
    if (env.VERCEL_ENV !== environment) return res.status(404).json({ ok: false, error: 'Not found.' });
    if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'Method not allowed.' });
    if (now() - lastCheckAt < minIntervalMs) return res.status(429).json({ ok: false, error: 'Please wait a few seconds before checking again.' });
    lastCheckAt = now();
    if (!hasConfig()) return res.status(503).json({ ok: false, error: `TiDB connection is not configured for this ${environment === 'production' ? 'Production' : 'Preview'}.` });

    try {
      await checkConnection();
      return res.status(200).json({ ok: true, storage: 'connected', database: 'test', tables: 'ready', environment });
    } catch (error) {
      return res.status(error.status || 503).json({ ok: false, error: error.message || 'TiDB connection check failed.' });
    }
  };
}
