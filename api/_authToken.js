import crypto from 'node:crypto';

export const COOKIE_NAME = 'nitek_auth_token';
export const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

const EPHEMERAL_DEV_SECRET = crypto.randomBytes(32).toString('hex');
const VALID_ROLES = new Set(['admin', 'reception']);

function deriveSigningKey(secretOverride = '') {
  const raw =
    secretOverride ||
    process.env.AUTH_TOKEN_SECRET ||
    process.env.CERT_SUPABASE_SECRET_KEY ||
    (process.env.VERCEL === '1' ? '' : EPHEMERAL_DEV_SECRET);

  if (!raw) return null;
  return crypto.createHmac('sha256', 'nitek-auth-signing-v1').update(String(raw)).digest();
}

export function signAuthSession({ id, username, role, ttlMs = TOKEN_TTL_MS }, secretOverride = '') {
  const key = deriveSigningKey(secretOverride);
  if (!key) {
    throw new Error('Thiếu khóa ký bảo mật máy chủ (AUTH_TOKEN_SECRET / CERT_SUPABASE_SECRET_KEY).');
  }
  const cleanRole = String(role || '').trim().toLowerCase();
  if (!VALID_ROLES.has(cleanRole)) {
    throw new Error('Vai trò tài khoản không hợp lệ.');
  }

  const now = Date.now();
  const exp = now + ttlMs;
  const payload = {
    uid: String(id),
    usr: String(username || '').trim().toLowerCase(),
    role: cleanRole,
    iat: now,
    exp,
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigHex = crypto.createHmac('sha256', key).update(payloadB64).digest('hex');

  return {
    token: `${payloadB64}.${sigHex}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

export function verifyAuthToken(token, secretOverride = '') {
  try {
    if (typeof token !== 'string') return { ok: false };
    const parts = token.split('.');
    if (parts.length !== 2) return { ok: false };

    const [payloadB64, sigHex] = parts;
    if (!payloadB64 || !/^[a-f0-9]{64}$/i.test(sigHex)) return { ok: false };

    const key = deriveSigningKey(secretOverride);
    if (!key) return { ok: false };

    const expectedBuf = crypto.createHmac('sha256', key).update(payloadB64).digest();
    const providedBuf = Buffer.from(sigHex, 'hex');
    if (expectedBuf.length !== providedBuf.length) return { ok: false };
    if (!crypto.timingSafeEqual(expectedBuf, providedBuf)) return { ok: false };

    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (
      !decoded ||
      typeof decoded.uid !== 'string' ||
      !decoded.uid ||
      typeof decoded.usr !== 'string' ||
      !decoded.usr ||
      !VALID_ROLES.has(decoded.role) ||
      typeof decoded.exp !== 'number' ||
      decoded.exp <= Date.now()
    ) {
      return { ok: false };
    }

    return {
      ok: true,
      session: {
        id: decoded.uid,
        username: decoded.usr,
        role: decoded.role,
        expiresAt: new Date(decoded.exp).toISOString(),
      },
    };
  } catch {
    return { ok: false };
  }
}

export function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function verifyAuthSessionFromReq(req, secretOverride = '') {
  const cookieHeader = req?.headers?.cookie ?? req?.headers?.Cookie ?? '';
  const cookies = parseCookies(Array.isArray(cookieHeader) ? cookieHeader.join('; ') : cookieHeader);
  const token = cookies[COOKIE_NAME];
  if (!token) return { ok: false };
  return verifyAuthToken(token, secretOverride);
}

function isSecureRequest(req) {
  const proto = req?.headers?.['x-forwarded-proto'] ?? req?.headers?.['X-Forwarded-Proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') return true;
  return process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';
}

export function buildAuthCookieHeader(token, req) {
  const maxAgeSec = Math.floor(TOKEN_TTL_MS / 1000);
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearAuthCookieHeader(req) {
  const parts = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    'Max-Age=0',
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  return parts.join('; ');
}
