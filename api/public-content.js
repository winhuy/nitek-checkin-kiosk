import { createClient } from '@supabase/supabase-js';
import { verifyAuthSessionFromReq } from './_authToken.js';

export const CONTENT_KEY = 'public_landing_cms_v1';
export const LEGACY_MEDIA_KEYS = Object.freeze([
  'hero_background_slides',
  'facepass_project_images',
  'honored_member_posters',
]);
export const MEDIA_SLOT_PREFIX = 'cms_media_';
const MEDIA_SLOT_REGEX = /^cms_media_[a-z0-9_-]{1,64}$/;
const MAX_CONTENT_JSON_LENGTH = 250_000;
const MAX_MEDIA_VALUE_LENGTH = 2_800_000;

export function isValidMediaSlotKey(key) {
  return typeof key === 'string' && MEDIA_SLOT_REGEX.test(key);
}

export function isValidImageSrc(src) {
  if (typeof src !== 'string') return false;
  const clean = src.trim();
  if (!clean || clean.length > MAX_MEDIA_VALUE_LENGTH) return false;
  return (
    clean.startsWith('data:image/') ||
    clean.startsWith('https://') ||
    clean.startsWith('http://')
  );
}

function sendJson(res, statusCode, payload) {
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

function getMainSupabaseClient() {
  const url =
    process.env.VITE_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    'https://iddzqynagemldsykkitq.supabase.co';
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    '';

  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function verifyAdminFromReq(req, supabase) {
  const verified = verifyAuthSessionFromReq(req);
  if (!verified.ok || verified.session.role !== 'admin') {
    return {
      ok: false,
      status: 401,
      error: 'Phiên đăng nhập Quản trị viên không hợp lệ hoặc đã hết hạn.',
    };
  }

  if (supabase) {
    const { data, error } = await supabase
      .from('app_users')
      .select('id, role')
      .eq('id', verified.session.id)
      .maybeSingle();

    if (!error && (!data || String(data.role || '').toLowerCase() !== 'admin')) {
      return {
        ok: false,
        status: 403,
        error: 'Tài khoản không có quyền Quản trị viên để chỉnh sửa trang công khai.',
      };
    }
  }

  return { ok: true, session: verified.session };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const method = String(req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const supabase = getMainSupabaseClient();
    if (!supabase) {
      return sendJson(res, 200, {
        content: null,
        mediaMap: {},
        heroSlides: null,
        facepassImages: null,
        honorees: null,
      });
    }

    try {
      const orFilter = `key.in.(${[CONTENT_KEY, ...LEGACY_MEDIA_KEYS].join(',')}),key.like.${MEDIA_SLOT_PREFIX}%`;
      const { data, error } = await supabase
        .from('system_settings')
        .select('key, value, updated_at')
        .or(orFilter);

      if (error) {
        return sendJson(res, 500, { error: error.message || 'Không thể tải cấu hình trang công khai.' });
      }

      let content = null;
      let heroSlides = null;
      let facepassImages = null;
      let honorees = null;
      const mediaMap = {};

      for (const row of data || []) {
        if (!row || typeof row.key !== 'string') continue;
        if (row.key === CONTENT_KEY) {
          try {
            content = typeof row.value === 'string' ? JSON.parse(row.value) : row.value;
          } catch {
            content = null;
          }
        } else if (row.key === 'hero_background_slides') {
          heroSlides = row.value;
        } else if (row.key === 'facepass_project_images') {
          facepassImages = row.value;
        } else if (row.key === 'honored_member_posters') {
          honorees = row.value;
        } else if (isValidMediaSlotKey(row.key) && typeof row.value === 'string' && row.value.trim()) {
          mediaMap[row.key] = row.value.trim();
        }
      }

      return sendJson(res, 200, {
        content,
        mediaMap,
        heroSlides,
        facepassImages,
        honorees,
      });
    } catch (err) {
      return sendJson(res, 500, { error: err?.message || 'Lỗi máy chủ khi tải nội dung trang công khai.' });
    }
  }

  if (method !== 'POST' && method !== 'DELETE') {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return sendJson(res, 405, { error: 'Method Not Allowed' });
  }

  const supabase = getMainSupabaseClient();
  const auth = await verifyAdminFromReq(req, supabase);
  if (!auth.ok) {
    return sendJson(res, auth.status, { error: auth.error });
  }

  if (!supabase) {
    return sendJson(res, 500, { error: 'Máy chủ chưa cấu hình kết nối cơ sở dữ liệu.' });
  }

  const body = parseBody(req);
  const action = String(body.action || '').trim();
  const nowIso = new Date().toISOString();

  try {
    if (action === 'save_content') {
      if (!body.content || typeof body.content !== 'object' || Array.isArray(body.content)) {
        return sendJson(res, 400, { error: 'Dữ liệu nội dung trang công khai không hợp lệ.' });
      }
      const serialized = JSON.stringify(body.content);
      if (serialized.length > MAX_CONTENT_JSON_LENGTH) {
        return sendJson(res, 413, { error: 'Nội dung văn bản vượt quá giới hạn dung lượng cho phép.' });
      }
      const { error } = await supabase.from('system_settings').upsert({
        key: CONTENT_KEY,
        value: serialized,
        updated_at: nowIso,
      });
      if (error) {
        return sendJson(res, 500, { error: error.message || 'Không thể lưu nội dung trang công khai.' });
      }
      return sendJson(res, 200, { ok: true, updatedAt: nowIso });
    }

    if (action === 'save_media') {
      const slotKey = String(body.slotKey || '').trim();
      const src = String(body.src || '').trim();
      if (!isValidMediaSlotKey(slotKey)) {
        return sendJson(res, 400, { error: 'Mã vị trí hình ảnh không hợp lệ.' });
      }
      if (!isValidImageSrc(src)) {
        return sendJson(res, 400, { error: 'Đường dẫn hoặc dữ liệu hình ảnh không hợp lệ.' });
      }
      const { error } = await supabase.from('system_settings').upsert({
        key: slotKey,
        value: src,
        updated_at: nowIso,
      });
      if (error) {
        return sendJson(res, 500, { error: error.message || 'Không thể lưu hình ảnh lên máy chủ.' });
      }
      return sendJson(res, 200, { ok: true, slotKey, updatedAt: nowIso });
    }

    if (action === 'delete_media') {
      const slotKey = String(body.slotKey || '').trim();
      if (!isValidMediaSlotKey(slotKey)) {
        return sendJson(res, 400, { error: 'Mã vị trí hình ảnh không hợp lệ.' });
      }
      const { error } = await supabase.from('system_settings').delete().eq('key', slotKey);
      if (error) {
        return sendJson(res, 500, { error: error.message || 'Không thể xóa hình ảnh tùy chỉnh.' });
      }
      return sendJson(res, 200, { ok: true, slotKey });
    }

    if (action === 'save_legacy_key') {
      const key = String(body.key || '').trim();
      if (!LEGACY_MEDIA_KEYS.includes(key)) {
        return sendJson(res, 400, { error: 'Khóa cấu hình không được phép cập nhật.' });
      }
      const serialized = typeof body.value === 'string' ? body.value : JSON.stringify(body.value ?? []);
      if (serialized.length > MAX_MEDIA_VALUE_LENGTH) {
        return sendJson(res, 413, { error: 'Dung lượng ảnh vượt quá giới hạn cho phép.' });
      }
      const { error } = await supabase.from('system_settings').upsert({
        key,
        value: serialized,
        updated_at: nowIso,
      });
      if (error) {
        return sendJson(res, 500, { error: error.message || 'Không thể lưu dữ liệu hình ảnh.' });
      }
      return sendJson(res, 200, { ok: true, key, updatedAt: nowIso });
    }

    if (action === 'reset_all') {
      const keysToDelete = [CONTENT_KEY];
      if (body.resetLegacyMedia === true) {
        keysToDelete.push(...LEGACY_MEDIA_KEYS);
      }
      const { error: delMainErr } = await supabase
        .from('system_settings')
        .delete()
        .in('key', keysToDelete);
      if (delMainErr) {
        return sendJson(res, 500, { error: delMainErr.message || 'Không thể khôi phục nội dung mặc định.' });
      }
      const { error: delMediaErr } = await supabase
        .from('system_settings')
        .delete()
        .like('key', `${MEDIA_SLOT_PREFIX}%`);
      if (delMediaErr) {
        return sendJson(res, 500, { error: delMediaErr.message || 'Không thể khôi phục hình ảnh mặc định.' });
      }
      return sendJson(res, 200, { ok: true });
    }

    return sendJson(res, 400, { error: 'Hành động chỉnh sửa trang công khai không hợp lệ.' });
  } catch (err) {
    return sendJson(res, 500, { error: err?.message || 'Lỗi máy chủ khi cập nhật trang công khai.' });
  }
}
