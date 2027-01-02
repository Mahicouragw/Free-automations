import crypto from 'node:crypto';

const DEFAULT_API_VERSION = 'v27.0';

export function instagramConfig(env = process.env, session = null) {
  return {
    token: session?.token || env.META_ACCESS_TOKEN || env.IG_ACCESS_TOKEN || '',
    accountId: session?.accountId || env.IG_ACCOUNT_ID || '',
    username: session?.username || '',
    appSecret: env.META_APP_SECRET || '',
    apiVersion: env.META_GRAPH_API_VERSION || DEFAULT_API_VERSION,
    demo: env.DEMO_MODE !== 'false'
  };
}

export class InstagramApiError extends Error {
  constructor(message, status = 502, code = undefined) {
    super(message);
    this.name = 'InstagramApiError';
    this.status = status;
    this.code = code;
  }
}

async function graphRequest(path, { method = 'GET', query = {}, body, config = instagramConfig() } = {}) {
  if (!config.token) throw new InstagramApiError('Instagram access token is not configured on the server.', 503, 'MISSING_TOKEN');
  const url = new URL(`https://graph.facebook.com/${config.apiVersion}/${path.replace(/^\//, '')}`);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  }
  if (config.appSecret) {
    url.searchParams.set('appsecret_proof', crypto.createHmac('sha256', config.appSecret).update(config.token).digest('hex'));
  }
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${config.token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  let data;
  try { data = await response.json(); } catch { data = {}; }
  if (!response.ok || data.error) {
    const error = data.error || {};
    const detail = error.message || `Meta Graph API returned HTTP ${response.status}.`;
    throw new InstagramApiError(detail, response.status >= 400 && response.status < 500 ? 422 : 502, error.code);
  }
  return data;
}

export async function getInstagramAccounts(config = instagramConfig()) {
  // A Unified Login business integration token can have one or more Instagram
  // professional accounts assigned to its System User. Never infer an IG ID
  // from the System User's /me ID.
  if (config.accountId) {
    const account = await graphRequest(encodeURIComponent(config.accountId), {
      query: { fields: 'id,username,account_type' }, config
    });
    return [account];
  }

  const me = await graphRequest('me/assigned_instagram_accounts', {
    query: { fields: 'id,username,account_type', limit: 100 }, config
  });
  const accounts = Array.isArray(me.data) ? me.data : [];
  if (!accounts.length) {
    throw new InstagramApiError(
      'Meta returned no assigned Instagram professional accounts. Assign your Instagram account to the app/business configuration in Meta, or set IG_ACCOUNT_ID on the server.',
      422,
      'NO_ASSIGNED_INSTAGRAM_ACCOUNT'
    );
  }
  return accounts;
}

export async function getInstagramMedia(accountId, config = instagramConfig()) {
  const media = await graphRequest(`${encodeURIComponent(accountId)}/media`, {
    query: {
      fields: 'id,caption,media_type,media_product_type,thumbnail_url,media_url,permalink,timestamp',
      limit: 50
    },
    config
  });
  return (Array.isArray(media.data) ? media.data : [])
    .filter((item) => item.media_product_type === 'REELS' || item.media_type === 'VIDEO')
    .map((item) => ({
      id: item.id,
      caption: item.caption || 'Instagram Reel',
      views: '—',
      comments: 0,
      thumbnail: item.thumbnail_url || item.media_url || '',
      date: item.timestamp ? new Date(item.timestamp).toLocaleDateString() : '',
      permalink: item.permalink || '',
      mediaType: item.media_product_type || item.media_type
    }));
}

export async function verifyInstagramToken(config = instagramConfig()) {
  const accounts = await getInstagramAccounts(config);
  return accounts.map(({ id, username, account_type }) => ({ id, username, accountType: account_type || 'PROFESSIONAL' }));
}
