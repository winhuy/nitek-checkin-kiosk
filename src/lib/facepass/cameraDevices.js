export const IR_CAMERA_RE = /\b(ir|infrared|nir|windows hello|depth|tof)\b/i;
export const VIRTUAL_CAMERA_RE =
  /\b(virtual|phone|link to windows|liên kết|ween|droidcam|iriun|camo|epoccam|obs|manycam|snap camera|xsplit|vcam)\b/i;
export const HARDWARE_VID_PID_RE = /\([0-9a-f]{4}:[0-9a-f]{4}\)/i;
export const RGB_CAMERA_RE =
  /\b(integrated camera|usb|hd|fhd|uvc|webcam|lenovo|logitech|facetime|rgb|front)\b/i;
export const PREFERRED_CAMERA_KEY = 'nitek_preferred_rgb_camera_id';

export function scoreVideoDevice(device) {
  const label = (device?.label || '').trim();
  if (IR_CAMERA_RE.test(label)) return -200;

  let score = 0;
  if (VIRTUAL_CAMERA_RE.test(label)) score -= 150;
  if (HARDWARE_VID_PID_RE.test(label)) score += 80;
  if (RGB_CAMERA_RE.test(label)) score += 50;
  return score;
}

export function rankVideoDevices(devices = []) {
  return (devices || [])
    .filter((d) => d && d.kind === 'videoinput')
    .map((d, idx) => {
      const label = d.label || `Camera ${idx + 1}`;
      const score = scoreVideoDevice(d);
      return {
        deviceId: d.deviceId,
        label,
        groupId: d.groupId || '',
        score,
        isIr: IR_CAMERA_RE.test(label),
        isVirtual: VIRTUAL_CAMERA_RE.test(label),
        _idx: idx,
      };
    })
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a._idx - b._idx));
}

export function getSelectableRgbDevices(devices = []) {
  const ranked = rankVideoDevices(devices);
  const nonIr = ranked.filter((d) => !d.isIr);
  return nonIr.length > 0 ? nonIr : ranked;
}

export function getSavedPreferredCameraId() {
  try {
    if (typeof localStorage === 'undefined') return '';
    return localStorage.getItem(PREFERRED_CAMERA_KEY) || '';
  } catch (_e) {
    return '';
  }
}

export function savePreferredCameraId(deviceId) {
  try {
    if (typeof localStorage === 'undefined') return;
    if (deviceId) {
      localStorage.setItem(PREFERRED_CAMERA_KEY, deviceId);
    }
  } catch (_e) {
    // Ignore storage quota failures cleanly
  }
}

async function openExactDeviceStream(deviceId, width, height) {
  return await navigator.mediaDevices.getUserMedia({
    video: {
      deviceId: { exact: deviceId },
      width: { ideal: width },
      height: { ideal: height },
    },
    audio: false,
  });
}

/**
 * Opens the best real RGB hardware webcam cleanly while avoiding Windows Phone Link (`Ween`),
 * disconnected virtual cameras, and Windows Hello IR/NIR sensors.
 */
export async function openPreferredRgbCamera({
  preferredDeviceId = null,
  width = 640,
  height = 480,
  facingMode = 'user',
} = {}) {
  if (!navigator?.mediaDevices?.getUserMedia) {
    throw new Error('Trình duyệt không hỗ trợ truy cập camera (yêu cầu HTTPS hoặc localhost).');
  }

  let rawDevices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
  let videoInputs = rawDevices.filter((d) => d.kind === 'videoinput');
  let hasLabels = videoInputs.some((d) => Boolean((d.label || '').trim()));

  // First-time permission grant: labels are empty until getUserMedia resolves once
  let initialStream = null;
  if (!hasLabels) {
    initialStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode, width: { ideal: width }, height: { ideal: height } },
      audio: false,
    });
    rawDevices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    videoInputs = rawDevices.filter((d) => d.kind === 'videoinput');
    hasLabels = videoInputs.some((d) => Boolean((d.label || '').trim()));
  }

  const ranked = rankVideoDevices(videoInputs);
  const selectable = getSelectableRgbDevices(videoInputs);

  if (initialStream) {
    const track = initialStream.getVideoTracks()[0];
    const openedId = track?.getSettings?.()?.deviceId || '';
    const openedRanked = ranked.find((d) => d.deviceId === openedId);
    const bestHardware = selectable[0];

    // If the OS gave us Ween / IR / lower-ranked camera during initial permission prompt, swap immediately
    const targetOverrideId =
      preferredDeviceId && selectable.some((d) => d.deviceId === preferredDeviceId)
        ? preferredDeviceId
        : bestHardware &&
            openedId &&
            bestHardware.deviceId !== openedId &&
            (!openedRanked || bestHardware.score > openedRanked.score)
          ? bestHardware.deviceId
          : null;

    if (targetOverrideId) {
      initialStream.getTracks().forEach((t) => {
        try { t.stop(); } catch (_e) { /* ignore */ }
      });
      try {
        const swapped = await openExactDeviceStream(targetOverrideId, width, height);
        const swappedId = swapped.getVideoTracks()[0]?.getSettings?.()?.deviceId || targetOverrideId;
        return {
          stream: swapped,
          activeDeviceId: swappedId,
          devices: selectable,
        };
      } catch (_swapErr) {
        // Fall through to ranked candidate retry below
      }
    } else {
      return {
        stream: initialStream,
        activeDeviceId: openedId || bestHardware?.deviceId || '',
        devices: selectable,
      };
    }
  }

  const savedId = preferredDeviceId || getSavedPreferredCameraId();
  const nonIrIds = ranked.filter((d) => !d.isIr && !d.isVirtual).map((d) => d.deviceId);
  const virtualNonIrIds = ranked.filter((d) => !d.isIr && d.isVirtual).map((d) => d.deviceId);
  const allIds = ranked.map((d) => d.deviceId);

  const orderedIds = Array.from(
    new Set([savedId, ...nonIrIds, ...virtualNonIrIds, ...allIds].filter(Boolean))
  );

  let lastError = null;
  for (const devId of orderedIds) {
    try {
      const stream = await openExactDeviceStream(devId, width, height);
      const track = stream.getVideoTracks()[0];
      const activeId = track?.getSettings?.()?.deviceId || devId;
      return {
        stream,
        activeDeviceId: activeId,
        devices: selectable,
      };
    } catch (err) {
      lastError = err;
    }
  }

  if (lastError) throw lastError;

  const fallbackStream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode, width: { ideal: width }, height: { ideal: height } },
    audio: false,
  });
  const activeId = fallbackStream.getVideoTracks()[0]?.getSettings?.()?.deviceId || '';
  return {
    stream: fallbackStream,
    activeDeviceId: activeId,
    devices: selectable,
  };
}

/**
 * Resolves the Html5Qrcode camera identifier cleanly so Desktop Chrome selects the real RGB camera
 * instead of defaulting to Windows Phone Link (`Ween`) or virtual devices.
 */
export async function resolvePreferredQrCameraConfig(cameraFacing = 'environment') {
  try {
    if (!navigator?.mediaDevices?.enumerateDevices) {
      return { facingMode: cameraFacing };
    }
    const raw = await navigator.mediaDevices.enumerateDevices();
    const videoInputs = raw.filter((d) => d.kind === 'videoinput');
    const hasLabels = videoInputs.some((d) => Boolean((d.label || '').trim()));
    if (!hasLabels) {
      return { facingMode: cameraFacing };
    }

    const selectable = getSelectableRgbDevices(videoInputs);
    if (selectable.length === 0) return { facingMode: cameraFacing };

    const savedId = getSavedPreferredCameraId();
    if (savedId && selectable.some((d) => d.deviceId === savedId)) {
      return { deviceId: { exact: savedId } };
    }

    // On mobile phones with rear cameras, keep respecting environment facingMode when requested
    if (cameraFacing === 'environment') {
      const rearCam = selectable.find((d) => /\b(back|rear|environment)\b/i.test(d.label));
      if (rearCam?.deviceId) return { deviceId: { exact: rearCam.deviceId } };
    }

    return { deviceId: { exact: selectable[0].deviceId } };
  } catch (_err) {
    return { facingMode: cameraFacing };
  }
}
