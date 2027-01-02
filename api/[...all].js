import app from '../server/index.js';

// Vercel catch-all Node functions may expose the path with or without the
// `/api` prefix depending on the adapter. Normalize it for the Express routes.
export default function handler(req, res) {
  const url = req.url || '/';
  if (!url.startsWith('/api/')) {
    req.url = `/api${url.startsWith('/') ? '' : '/'}${url}`;
  }
  return app(req, res);
}
