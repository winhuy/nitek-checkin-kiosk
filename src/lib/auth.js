const AUTH_ENDPOINT = '/api/auth';
const LEGACY_SESSION_KEY = 'nitek_checkin_session';

// Never trust or store auth sessions in localStorage/sessionStorage
export function purgeLegacyStorageSession() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LEGACY_SESSION_KEY);
    }
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(LEGACY_SESSION_KEY);
    }
  } catch {
    // ignore storage access restrictions
  }
}

purgeLegacyStorageSession();

let activeSession = null;

function freezeSession(raw) {
  if (!raw || typeof raw !== 'object' || !raw.id || !raw.username || !raw.role) {
    return null;
  }
  return Object.freeze({
    id: String(raw.id),
    username: String(raw.username),
    role: String(raw.role),
    expiresAt: raw.expiresAt || null,
  });
}

// ─── Login via server-side HMAC-signed HttpOnly cookie ────────────────
export async function login(username, password) {
  purgeLegacyStorageSession();

  const res = await fetch(AUTH_ENDPOINT, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: String(username || '').trim(),
      password: String(password || ''),
    }),
  });

  const text = await res.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error('Máy chủ xác thực không phản hồi hợp lệ. Vui lòng thử lại.');
  }

  if (!res.ok || !json?.ok || !json?.session) {
    activeSession = null;
    throw new Error(json?.error || 'Thông tin đăng nhập không hợp lệ.');
  }

  activeSession = freezeSession(json.session);
  return activeSession;
}

// ─── Verify HttpOnly HMAC session with server ─────────────────────────
export async function verifySessionFromServer() {
  purgeLegacyStorageSession();
  try {
    const res = await fetch(AUTH_ENDPOINT, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) {
      activeSession = null;
      return null;
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      activeSession = null;
      return null;
    }
    const json = await res.json();
    if (json?.authenticated && json?.session) {
      activeSession = freezeSession(json.session);
      return activeSession;
    }
    activeSession = null;
    return null;
  } catch {
    activeSession = null;
    return null;
  }
}

// ─── Logout (clears HttpOnly cookie on server) ────────────────────────
export async function logout() {
  activeSession = null;
  purgeLegacyStorageSession();
  try {
    await fetch(AUTH_ENDPOINT, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
    });
  } catch {
    // ignore network failure during logout cleanup
  }
}

// ─── Get current verified in-memory session ───────────────────────────
export function getSession() {
  return activeSession;
}

// ─── Role helpers ─────────────────────────────────────────────────────
export const ROLES = Object.freeze({ ADMIN: 'admin', RECEPTION: 'reception' });

export function isAdmin(session) {
  return session?.role === ROLES.ADMIN;
}

export function isReception(session) {
  return session?.role === ROLES.RECEPTION || session?.role === ROLES.ADMIN;
}
