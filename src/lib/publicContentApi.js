import { supabase } from './supabaseClient';
import {
  PUBLIC_CMS_MEDIA_PREFIX,
  PUBLIC_CMS_SETTING_KEY,
  mergePublicContent,
} from './publicLandingDefaults';

const CMS_CONTENT_CACHE_KEY = 'nitek_public_landing_cms_v1';
const CMS_MEDIA_CACHE_KEY = 'nitek_public_landing_media_v1';

export function loadCachedPublicCms() {
  let content = mergePublicContent(null);
  let mediaMap = {};
  try {
    const rawContent = localStorage.getItem(CMS_CONTENT_CACHE_KEY);
    if (rawContent) content = mergePublicContent(rawContent);
  } catch {
    // ignore storage errors
  }
  try {
    const rawMedia = localStorage.getItem(CMS_MEDIA_CACHE_KEY);
    if (rawMedia) {
      const parsed = JSON.parse(rawMedia);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        mediaMap = parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return { content, mediaMap };
}

export function cachePublicCmsContent(content) {
  try {
    localStorage.setItem(CMS_CONTENT_CACHE_KEY, JSON.stringify(content));
  } catch {
    // ignore quota errors
  }
}

export function cachePublicCmsMedia(mediaMap) {
  try {
    localStorage.setItem(CMS_MEDIA_CACHE_KEY, JSON.stringify(mediaMap || {}));
  } catch {
    // ignore quota errors
  }
}

export async function compressCmsImageFile(
  file,
  maxDim = 1280,
  quality = 0.82,
  defaultLabel = 'Hình ảnh NITEK'
) {
  if (!file || !file.type?.startsWith('image/')) {
    throw new Error('Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG, WebP).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh đã chọn.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || 800) * scale));
    const height = Math.max(1, Math.round((img.height || 600) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/webp', quality);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    const cleanName = String(file.name || '')
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim();

    return {
      id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      src: dataUrl,
      label: cleanName || defaultLabel,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function postPublicContentApi(payload, devFallbackFn) {
  try {
    const res = await fetch('/api/public-content', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (res.status === 404 && import.meta.env.DEV && typeof devFallbackFn === 'function') {
      return await devFallbackFn();
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Không thể lưu thay đổi (HTTP ${res.status}).`);
    }
    return { ok: true, data };
  } catch (err) {
    if (
      import.meta.env.DEV &&
      typeof devFallbackFn === 'function' &&
      (err?.name === 'TypeError' || String(err?.message || '').includes('Failed to fetch'))
    ) {
      return await devFallbackFn();
    }
    throw err;
  }
}

export async function savePublicLandingContent(content) {
  cachePublicCmsContent(content);
  return postPublicContentApi({ action: 'save_content', content }, async () => {
    if (!supabase) return { ok: true, localOnly: true };
    const { error } = await supabase.from('system_settings').upsert({
      key: PUBLIC_CMS_SETTING_KEY,
      value: JSON.stringify(content),
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
}

export async function savePublicMediaSlot(slotKey, src) {
  return postPublicContentApi({ action: 'save_media', slotKey, src }, async () => {
    if (!supabase) return { ok: true, localOnly: true };
    const { error } = await supabase.from('system_settings').upsert({
      key: slotKey,
      value: src,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
}

export async function deletePublicMediaSlot(slotKey) {
  return postPublicContentApi({ action: 'delete_media', slotKey }, async () => {
    if (!supabase) return { ok: true, localOnly: true };
    const { error } = await supabase.from('system_settings').delete().eq('key', slotKey);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
}

export async function saveLegacySettingKey(key, value) {
  return postPublicContentApi({ action: 'save_legacy_key', key, value }, async () => {
    if (!supabase) return { ok: true, localOnly: true };
    const { error } = await supabase.from('system_settings').upsert({
      key,
      value: typeof value === 'string' ? value : JSON.stringify(value),
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
}

export async function resetAllPublicLandingCms({ resetLegacyMedia = false } = {}) {
  try {
    localStorage.removeItem(CMS_CONTENT_CACHE_KEY);
    localStorage.removeItem(CMS_MEDIA_CACHE_KEY);
  } catch {
    // ignore
  }
  return postPublicContentApi({ action: 'reset_all', resetLegacyMedia }, async () => {
    if (!supabase) return { ok: true, localOnly: true };
    const keys = [PUBLIC_CMS_SETTING_KEY];
    if (resetLegacyMedia) {
      keys.push('hero_background_slides', 'facepass_project_images', 'honored_member_posters');
    }
    await supabase.from('system_settings').delete().in('key', keys);
    await supabase.from('system_settings').delete().like('key', `${PUBLIC_CMS_MEDIA_PREFIX}%`);
    return { ok: true };
  });
}
