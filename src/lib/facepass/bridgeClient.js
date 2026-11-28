const DEFAULT_BRIDGE_URL =
  import.meta?.env?.VITE_FACEPASS_BRIDGE_URL || 'http://127.0.0.1:5055';

let _healthCache = null; // { expiresAt, value }

function isMobileBrowserWithoutExplicitBridge() {
  if (import.meta?.env?.VITE_FACEPASS_BRIDGE_URL) return false;
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
}

export async function checkFacepassBridgeHealth(bridgeUrl = DEFAULT_BRIDGE_URL, timeoutMs = 380) {
  if (isMobileBrowserWithoutExplicitBridge()) {
    return { available: false };
  }
  const normalizedUrl = bridgeUrl.replace(/\/$/, '');
  const now = Date.now();
  if (_healthCache && _healthCache.url === normalizedUrl && now < _healthCache.expiresAt) {
    return _healthCache.value;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const resp = await fetch(`${normalizedUrl}/api/facepass/health`, {
      method: 'GET',
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) {
      const failVal = { available: false };
      _healthCache = { url: normalizedUrl, expiresAt: Date.now() + 30000, value: failVal };
      return failVal;
    }
    const data = await resp.json();
    const okVal = {
      available: Boolean(data?.ok),
      irActive: Boolean(data?.ir_active),
      mode: data?.mode || 'bridge',
      templatesCount: Number(data?.templates_count || 0),
      bridgeUrl: normalizedUrl,
    };
    _healthCache = { url: normalizedUrl, expiresAt: Date.now() + (okVal.available ? 5000 : 30000), value: okVal };
    return okVal;
  } catch (_err) {
    const failVal = { available: false };
    _healthCache = { url: normalizedUrl, expiresAt: Date.now() + 30000, value: failVal };
    return failVal;
  }
}

export async function analyzeFrameViaBridge({
  imageBase64,
  contextType = 'club_session',
  eventId = null,
  mirrored = true,
  bridgeUrl = DEFAULT_BRIDGE_URL,
  timeoutMs = 1500,
}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(`${bridgeUrl.replace(/\/$/, '')}/api/facepass/analyze-frame`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image_base64: imageBase64,
        context_type: contextType,
        event_id: eventId,
        mirrored: Boolean(mirrored),
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) {
      return { ok: false, error: `HTTP ${resp.status}` };
    }
    return await resp.json();
  } catch (err) {
    clearTimeout(timer);
    return { ok: false, error: err.message };
  }
}

export async function enrollFrameViaBridge({
  imageBase64,
  targetPose = 'frontal',
  isMaskMode = false,
  autoMaskSynth = false,
  bridgeUrl = DEFAULT_BRIDGE_URL,
  timeoutMs = 2500,
}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(`${bridgeUrl.replace(/\/$/, '')}/api/facepass/enroll-capture`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image_base64: imageBase64,
        target_pose: targetPose,
        is_mask_mode: Boolean(isMaskMode),
        auto_mask_synth: Boolean(autoMaskSynth),
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!resp.ok) {
      return { ok: false, error: `HTTP ${resp.status}` };
    }
    return await resp.json();
  } catch (err) {
    clearTimeout(timer);
    return { ok: false, error: err.message };
  }
}

export async function reloadBridgeTemplates(bridgeUrl = DEFAULT_BRIDGE_URL) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    await fetch(`${bridgeUrl.replace(/\/$/, '')}/api/facepass/reload`, {
      method: 'POST',
      signal: controller.signal,
    });
    clearTimeout(timer);
  } catch (_e) {
    // Ignore when bridge isn't running
  }
}
