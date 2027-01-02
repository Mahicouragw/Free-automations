import crypto from 'node:crypto';

export const SESSION_COOKIE = 'replyflow_session';
export const OAUTH_STATE_COOKIE = 'replyflow_oauth_state';
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
export const OAUTH_STATE_TTL_SECONDS = 10 * 60;

const deriveKey = (secret) => crypto.createHash('sha256').update(String(secret)).digest();
const cookieValue = (req, name) => {
  const cookies = (req.headers.cookie || '').split(';');
  const pair = cookies.map((item) => item.trim()).find((item) => item.startsWith(`${name}=`));
  if (!pair) return '';
  try { return decodeURIComponent(pair.slice(name.length + 1)); } catch { return ''; }
};
const isSecureRequest = (req) => req.secure || req.get?.('x-forwarded-proto') === 'https';
const appendCookie = (res, value) => {
  if (typeof res.append === 'function') return res.append('Set-Cookie', value);
  const current = res.getHeader?.('Set-Cookie');
  res.setHeader('Set-Cookie', current ? (Array.isArray(current) ? [...current, value] : [current, value]) : value);
};

export function sealSession(session, secret) {
  if (!secret) throw new Error('Missing session signing secret');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(secret), iv);
  const plaintext = Buffer.from(JSON.stringify(session));
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join('.');
}

export function openSession(value, secret, now = Math.floor(Date.now() / 1000)) {
  if (!value || !secret) return null;
  try {
    const [version, ivText, tagText, ciphertextText, extra] = value.split('.');
    if (version !== 'v1' || !ivText || !tagText || !ciphertextText || extra !== undefined) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(secret), Buffer.from(ivText, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagText, 'base64url'));
    const plaintext = Buffer.concat([decipher.update(Buffer.from(ciphertextText, 'base64url')), decipher.final()]);
    const session = JSON.parse(plaintext.toString('utf8'));
    if (!session || typeof session !== 'object' || !Number.isInteger(session.iat) || session.iat > now + 60 || now - session.iat > SESSION_TTL_SECONDS) return null;
    if (session.exp && (!Number.isInteger(session.exp) || session.exp <= now)) return null;
    if (typeof session.token !== 'string' || !session.token || typeof session.accountId !== 'string' || !session.accountId) return null;
    return session;
  } catch {
    return null;
  }
}

export function readSession(req, secret) {
  return openSession(cookieValue(req, SESSION_COOKIE), secret);
}

export function setSessionCookie(res, req, session, secret) {
  const maxAge = Math.max(0, Math.min(SESSION_TTL_SECONDS, session.exp ? session.exp - session.iat : SESSION_TTL_SECONDS));
  const secure = isSecureRequest(req);
  appendCookie(res, `${SESSION_COOKIE}=${encodeURIComponent(sealSession(session, secret))}; HttpOnly; SameSite=Lax; Path=/api; Max-Age=${maxAge}${secure ? '; Secure' : ''}`);
}

export function clearSessionCookie(res, req) {
  const secure = isSecureRequest(req);
  appendCookie(res, `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api; Max-Age=0${secure ? '; Secure' : ''}`);
}

export function readOAuthState(req) {
  return cookieValue(req, OAUTH_STATE_COOKIE);
}

export function setOAuthStateCookie(res, req, state) {
  const secure = isSecureRequest(req);
  appendCookie(res, `${OAUTH_STATE_COOKIE}=${encodeURIComponent(state)}; HttpOnly; SameSite=Lax; Path=/api/auth/instagram; Max-Age=${OAUTH_STATE_TTL_SECONDS}${secure ? '; Secure' : ''}`);
}

export function clearOAuthStateCookie(res, req) {
  const secure = isSecureRequest(req);
  appendCookie(res, `${OAUTH_STATE_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/auth/instagram; Max-Age=0${secure ? '; Secure' : ''}`);
}
