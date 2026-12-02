import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import {
  buildAuthCookieHeader,
  buildClearAuthCookieHeader,
  signAuthSession,
  verifyAuthSessionFromReq,
} from './_authToken.js';

const DEFAULT_MAIN_URL = 'https://iddzqynagemldsykkitq.supabase.co';
const DEFAULT_MAIN_KEY = 'sb_publishable_uNLamagiQJn9AkF9inYsKg_YKvkcKLh';

const RATE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_USER_FAILURES = 5;
const MAX_IP_FAILURES = 15;
const MIN_FAIL_DELAY_MS = 220;

const failureBuckets = new Map();

function sendJson(res, statusCode, payload) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(statusCode).json(payload);
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
  return undefined;
}

function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return req.body;
}

function getClientIp(req) {
  const xff = req?.headers?.['x-forwarded-for'] ?? req?.headers?.['X-Forwarded-For'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim().slice(0, 64);
  }
  return String(req?.socket?.remoteAddress || 'unknown').slice(0, 64);
}

function getBucketCount(key, now) {
  const entry = failureBuckets.get(key);
  if (!entry || now - entry.windowStart > RATE_WINDOW_MS) {
    failureBuckets.delete(key);
    return 0;
  }
  return entry.count;
}

function recordFailure(key, now) {
  const entry = failureBuckets.get(key);
  if (!entry || now - entry.windowStart > RATE_WINDOW_MS) {
    failureBuckets.set(key, { count: 1, windowStart: now });
  } else {
    entry.count += 1;
  }
  if (failureBuckets.size > 2000) {
    for (const [k, v] of failureBuckets.entries()) {
      if (now - v.windowStart > RATE_WINDOW_MS) failureBuckets.delete(k);
    }
  }
}

function getMainSupabaseClient() {
  const url = process.env.VITE_SUPABASE_URL || DEFAULT_MAIN_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    DEFAULT_MAIN_KEY;
  return createClient(url, key, { auth: { persistSession: false } });
}

async function waitMinimumDelay(startedAt) {
  const elapsed = Date.now() - startedAt;
  if (elapsed < MIN_FAIL_DELAY_MS) {
    await new Promise((resolve) => setTimeout(resolve, MIN_FAIL_DELAY_MS - elapsed));
  }
}

export default async function handler(req, res) {
  const method = String(req.method || 'GET').toUpperCase();

  if (method === 'OPTIONS') {
    res.setHeader('Allow', 'GET, POST, DELETE, OPTIONS');
    return sendJson(res, 200, { ok: true });
  }

  if (method === 'DELETE') {
    res.setHeader('Set-Cookie', buildClearAuthCookieHeader(req));
    return sendJson(res, 200, { ok: true });
  }

  if (method === 'GET') {
    const verified = verifyAuthSessionFromReq(req);
    if (!verified.ok) {
      return sendJson(res, 200, { authenticated: false, session: null });
    }

    try {
      const mainClient = getMainSupabaseClient();
      const { data, error } = await mainClient
        .from('app_users')
        .select('id, username, role')
        .eq('id', verified.session.id)
        .eq('username', verified.session.username)
        .limit(1);

      if (error || !data || data.length === 0 || data[0].role !== verified.session.role) {
        res.setHeader('Set-Cookie', buildClearAuthCookieHeader(req));
        return sendJson(res, 200, { authenticated: false, session: null });
      }

      const user = data[0];
      return sendJson(res, 200, {
        authenticated: true,
        session: {
          id: user.id,
          username: user.username,
          role: user.role,
          expiresAt: verified.session.expiresAt,
        },
      });
    } catch {
      return sendJson(res, 200, { authenticated: false, session: null });
    }
  }

  if (method === 'POST') {
    const startedAt = Date.now();
    const body = parseBody(req);

    if (body?.action === 'logout') {
      res.setHeader('Set-Cookie', buildClearAuthCookieHeader(req));
      return sendJson(res, 200, { ok: true });
    }

    const rawUser = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
    const rawPass = typeof body?.password === 'string' ? body.password : '';

    if (!rawUser || !rawPass || rawUser.length > 64 || rawPass.length > 128) {
      await waitMinimumDelay(startedAt);
      return sendJson(res, 400, { error: 'Vui lòng nhập đầy đủ thông tin đăng nhập.' });
    }

    const clientIp = getClientIp(req);
    const userBucket = `${clientIp}::${rawUser}`;
    const ipBucket = `${clientIp}::*`;
    const now = Date.now();

    if (
      getBucketCount(userBucket, now) >= MAX_USER_FAILURES ||
      getBucketCount(ipBucket, now) >= MAX_IP_FAILURES
    ) {
      await waitMinimumDelay(startedAt);
      return sendJson(res, 429, {
        error: 'Tài khoản tạm khóa 10 phút do nhập sai nhiều lần. Vui lòng thử lại sau.',
      });
    }

    try {
      const mainClient = getMainSupabaseClient();
      const { data, error } = await mainClient
        .from('app_users')
        .select('id, username, role, password_hash')
        .eq('username', rawUser)
        .limit(1);

      if (error) {
        await waitMinimumDelay(startedAt);
        return sendJson(res, 500, { error: 'Lỗi kết nối hệ thống xác thực.' });
      }

      const user = Array.isArray(data) && data.length > 0 ? data[0] : null;
      const computedBuf = crypto.createHash('sha256').update(rawPass).digest();
      const storedHex = typeof user?.password_hash === 'string' ? user.password_hash.trim() : '';
      const hasValidHex = /^[a-f0-9]{64}$/i.test(storedHex);
      const targetBuf = hasValidHex ? Buffer.from(storedHex, 'hex') : crypto.randomBytes(32);

      const isMatch =
        Boolean(user) &&
        hasValidHex &&
        computedBuf.length === targetBuf.length &&
        crypto.timingSafeEqual(computedBuf, targetBuf);

      if (!isMatch) {
        recordFailure(userBucket, now);
        recordFailure(ipBucket, now);
        await waitMinimumDelay(startedAt);
        return sendJson(res, 401, { error: 'Thông tin đăng nhập không hợp lệ.' });
      }

      failureBuckets.delete(userBucket);

      const signed = signAuthSession({
        id: user.id,
        username: user.username,
        role: user.role,
      });

      res.setHeader('Set-Cookie', buildAuthCookieHeader(signed.token, req));
      return sendJson(res, 200, {
        ok: true,
        session: {
          id: user.id,
          username: user.username,
          role: user.role,
          expiresAt: signed.expiresAt,
        },
      });
    } catch (err) {
      await waitMinimumDelay(startedAt);
      return sendJson(res, 500, {
        error: err?.message || 'Lỗi xác thực máy chủ.',
      });
    }
  }

  res.setHeader('Allow', 'GET, POST, DELETE, OPTIONS');
  return sendJson(res, 405, { error: 'Phương thức không được hỗ trợ.' });
}
