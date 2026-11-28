import { useState, useEffect, useRef, useCallback } from 'react';
import {
  analyzeFrameViaBridge,
  alignAndCropFace112,
  checkFacepassBridgeHealth,
  detectFacesFromRgba,
  detectMaskOnCrop,
  evaluateAntiSpoof,
  evaluateFaceQuality,
  extractCropRgba,
  extractSFaceEmbeddingFromAligned112,
  FacepassWebTracker,
  getSavedPreferredCameraId,
  matchEmbeddingAgainstCandidates,
  openPreferredRgbCamera,
  preloadFacepassWebModels,
  savePreferredCameraId,
} from '../../lib/facepass';
import {
  IconAlertTriangle,
  IconCamera,
  IconCpu,
  IconRefresh,
  IconScanFace,
  IconShieldAlert,
  IconStop,
} from '../common/CustomIcons';

const AI_TICK_INTERVAL_MS = 110; // ~9 AI ticks/sec decoupled from 60fps camera preview

function drawFacepassHud(canvas, tracks, srcWidth, srcHeight) {
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const dispW = Math.max(1, Math.round(rect.width || srcWidth));
  const dispH = Math.max(1, Math.round(rect.height || srcHeight));
  if (canvas.width !== dispW || canvas.height !== dispH) {
    canvas.width = dispW;
    canvas.height = dispH;
  }

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, dispW, dispH);
  if (!tracks || tracks.length === 0 || !srcWidth || !srcHeight) return;

  // object-fit: cover scale & offset mapping
  const scale = Math.max(dispW / srcWidth, dispH / srcHeight);
  const drawW = srcWidth * scale;
  const drawH = srcHeight * scale;
  const offX = (dispW - drawW) / 2;
  const offY = (dispH - drawH) / 2;

  for (const trk of tracks) {
    const [bx, by, bw, bh] = trk.bbox;
    const x = bx * scale + offX;
    const y = by * scale + offY;
    const w = bw * scale;
    const h = bh * scale;

    let color = '#60a5fa';
    let pillBg = 'rgba(15, 23, 42, 0.86)';
    if (trk.status === 'VERIFIED') {
      color = '#10b981';
      pillBg = 'rgba(6, 78, 59, 0.9)';
    } else if (trk.status === 'SPOOF') {
      color = '#ef4444';
      pillBg = 'rgba(127, 29, 29, 0.92)';
    } else if (trk.status === 'QUALITY_WAIT' || trk.status === 'AMBIGUOUS') {
      color = '#f59e0b';
      pillBg = 'rgba(120, 53, 15, 0.88)';
    }

    const corner = Math.max(14, Math.min(28, Math.round(Math.min(w, h) * 0.22)));
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(x, y + corner);
    ctx.lineTo(x, y);
    ctx.lineTo(x + corner, y);
    // Top-right
    ctx.moveTo(x + w - corner, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + corner);
    // Bottom-right
    ctx.moveTo(x + w, y + h - corner);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + w - corner, y + h);
    // Bottom-left
    ctx.moveTo(x + corner, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + h - corner);
    ctx.stroke();

    // Subtle bbox outline
    ctx.strokeStyle = `${color}55`;
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);

    // Label pill
    const maskSuffix = trk.wearingMask ? ' [Khẩu trang]' : '';
    const text = `${trk.statusLabel || trk.id}${maskSuffix}`;
    ctx.font = '700 12px "Be Vietnam Pro", Inter, sans-serif';
    const textW = ctx.measureText(text).width;
    const pillW = Math.min(dispW - 12, textW + 16);
    const pillH = 24;
    const pillX = Math.max(6, Math.min(dispW - pillW - 6, x));
    const pillY = y >= 30 ? y - 28 : Math.min(dispH - pillH - 6, y + h + 6);

    ctx.fillStyle = pillBg;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 6);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.fillText(text, pillX + 8, pillY + 16, pillW - 14);
  }
}

function captureThumbnailFromFrame(videoOrCanvas, bbox) {
  try {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 160;
    const ctx = c.getContext('2d');
    const [bx, by, bw, bh] = bbox;
    const padX = Math.round(bw * 0.15);
    const padY = Math.round(bh * 0.18);
    const sw = videoOrCanvas.videoWidth || videoOrCanvas.width;
    const sh = videoOrCanvas.videoHeight || videoOrCanvas.height;
    const sx = Math.max(0, bx - padX);
    const sy = Math.max(0, by - padY);
    const cw = Math.min(sw - sx, bw + padX * 2);
    const ch = Math.min(sh - sy, bh + padY * 2);
    ctx.drawImage(videoOrCanvas, sx, sy, cw, ch, 0, 0, 160, 160);
    return c.toDataURL('image/jpeg', 0.8);
  } catch (_e) {
    return null;
  }
}

export default function FacepassScannerPanel({
  targetType = 'club', // 'club' | 'event' | 'kiosk'
  eventId = null,
  candidates = [],
  onVerifiedMatch,
  onSpoofAlert,
  active = true,
  compact = false,
  mirrorCamera = true,
}) {
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [cameraDevices, setCameraDevices] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState(() => getSavedPreferredCameraId());
  const [bridgeStatus, setBridgeStatus] = useState({ available: false, irActive: false });
  const [modelReady, setModelReady] = useState(false);
  const [statusBanner, setStatusBanner] = useState(null);
  const [pausedByUser, setPausedByUser] = useState(false);

  const videoRef = useRef(null);
  const overlayCanvasRef = useRef(null);
  const captureCanvasRef = useRef(null);
  const streamRef = useRef(null);
  const selectedCamIdRef = useRef(selectedCameraId);
  selectedCamIdRef.current = selectedCameraId;
  const rafRef = useRef(null);
  const busyRef = useRef(false);
  const lastAiTickRef = useRef(0);
  const trackerRef = useRef(new FacepassWebTracker({ maxLostFrames: 6, cooldownMs: 4500 }));

  const candidatesRef = useRef(candidates);
  candidatesRef.current = candidates;
  const onVerifiedRef = useRef(onVerifiedMatch);
  onVerifiedRef.current = onVerifiedMatch;
  const onSpoofRef = useRef(onSpoofAlert);
  onSpoofRef.current = onSpoofAlert;
  const bridgeRef = useRef(bridgeStatus);
  bridgeRef.current = bridgeStatus;

  const stopStream = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try { t.stop(); } catch (_e) { /* ignore */ }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (overlayCanvasRef.current) {
      const ctx = overlayCanvasRef.current.getContext('2d');
      ctx.clearRect(0, 0, overlayCanvasRef.current.width, overlayCanvasRef.current.height);
    }
    setCameraActive(false);
  }, []);

  const startStream = useCallback(async (overrideDeviceId = null) => {
    stopStream();
    setCameraError(null);
    try {
      const targetId = overrideDeviceId ?? (selectedCamIdRef.current || null);
      const { stream, activeDeviceId, devices } = await openPreferredRgbCamera({
        preferredDeviceId: targetId,
        width: 640,
        height: 480,
        facingMode: 'user',
      });
      streamRef.current = stream;
      setCameraDevices(devices || []);
      if (activeDeviceId) {
        setSelectedCameraId(activeDeviceId);
        savePreferredCameraId(activeDeviceId);
      }
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      trackerRef.current.reset();
      setCameraActive(true);
    } catch (err) {
      console.error('[FacepassScannerPanel] Camera error:', err);
      setCameraError('Không thể mở camera thật. Hãy kiểm tra quyền camera hoặc chọn lại thiết bị.');
    }
  }, [stopStream]);

  // Probe optional Python Facepass Kiosk Bridge (3A); preload browser WASM if offline
  useEffect(() => {
    if (!active) return undefined;
    let cancelled = false;
    checkFacepassBridgeHealth().then((info) => {
      if (cancelled) return;
      setBridgeStatus(info);
      if (!info?.available) {
        preloadFacepassWebModels()
          .then(() => {
            if (!cancelled) setModelReady(true);
          })
          .catch(() => {
            // Model loads cleanly on first inference attempt
          });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [active]);

  useEffect(() => {
    if (!active || pausedByUser) {
      stopStream();
      return undefined;
    }
    startStream();
    return () => stopStream();
  }, [active, pausedByUser, startStream, stopStream]);

  // Main AI inference loop (decoupled from video fps)
  useEffect(() => {
    if (!active || !cameraActive || pausedByUser) return undefined;
    let cancelled = false;

    const runStep = async () => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth || busyRef.current) return;

      const now = performance.now();
      if (now - lastAiTickRef.current < AI_TICK_INTERVAL_MS) return;
      lastAiTickRef.current = now;
      busyRef.current = true;

      try {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        const scaleCap = vw > 640 ? 640 / vw : 1;
        const capW = Math.max(1, Math.round(vw * scaleCap));
        const capH = Math.max(1, Math.round(vh * scaleCap));
        if (!captureCanvasRef.current) {
          captureCanvasRef.current = document.createElement('canvas');
        }
        const capCanvas = captureCanvasRef.current;
        if (capCanvas.width !== capW || capCanvas.height !== capH) {
          capCanvas.width = capW;
          capCanvas.height = capH;
        }
        const capCtx = capCanvas.getContext('2d', { willReadFrequently: true });
        capCtx.save();
        if (mirrorCamera) {
          capCtx.translate(capW, 0);
          capCtx.scale(-1, 1);
        }
        capCtx.drawImage(video, 0, 0, capW, capH);
        capCtx.restore();

        // Path A: Prefer Python Kiosk Bridge if available (supports hardware IR + multi-threaded CPU)
        if (bridgeRef.current?.available) {
          const b64 = capCanvas.toDataURL('image/jpeg', 0.92);
          const ctxType =
            targetType === 'event'
              ? 'event_scanner'
              : targetType === 'kiosk'
                ? 'kiosk'
                : 'club_session';
          const res = await analyzeFrameViaBridge({
            imageBase64: b64,
            contextType: ctxType,
            eventId,
            mirrored: Boolean(mirrorCamera),
          });
          if (!cancelled && res?.ok) {
            setModelReady(true);
            if (Boolean(res.ir_active) !== Boolean(bridgeRef.current?.irActive)) {
              setBridgeStatus((prev) => ({ ...prev, irActive: Boolean(res.ir_active) }));
            }
            const mappedTracks = (res.faces || []).map((f, i) => ({
              id: `BR_${i + 1}`,
              bbox: f.bbox,
              status: f.status,
              wearingMask: f.wearing_mask,
              spoofReason: f.spoof_reason,
              candidate: f.match,
              statusLabel:
                f.status === 'VERIFIED' && f.match
                  ? `${f.match.fullName} (${f.match.code})`
                  : f.status === 'SPOOF'
                    ? `CHẶN GIAN LẬN: ${f.spoof_reason || 'Giả mạo'}`
                    : f.status === 'QUALITY_WAIT'
                      ? f.spoof_reason || 'Giữ yên khuôn mặt'
                      : 'Chưa nhận diện',
            }));
            drawFacepassHud(overlayCanvasRef.current, mappedTracks, capW, capH);

            const spoofTrack = mappedTracks.find((t) => t.status === 'SPOOF');
            if (spoofTrack) {
              setStatusBanner({ type: 'spoof', text: spoofTrack.statusLabel });
              onSpoofRef.current?.(spoofTrack);
            } else {
              setStatusBanner(null);
            }

            const nowMs = Date.now();
            for (const f of res.faces || []) {
              if (f.status === 'VERIFIED' && f.match) {
                const key = `${f.match.subjectType}:${f.match.subjectId}`;
                const lastOk = trackerRef.current.subjectCooldowns.get(key) || 0;
                if (nowMs - lastOk >= trackerRef.current.cooldownMs) {
                  trackerRef.current.subjectCooldowns.set(key, nowMs);
                  const matchedCand =
                    candidatesRef.current.find(
                      (c) =>
                        String(c.subjectId) === String(f.match.subjectId) ||
                        String(c.code).toUpperCase() === String(f.match.code).toUpperCase()
                    ) || f.match;
                  const thumb = captureThumbnailFromFrame(capCanvas, f.bbox);
                  onVerifiedRef.current?.({
                    candidate: matchedCand,
                    distance: f.distance ?? 0.25,
                    wearingMask: Boolean(f.wearing_mask),
                    snapshotDataUrl: thumb,
                    engineMode: bridgeRef.current.irActive ? 'bridge_ir' : 'bridge_python',
                  });
                }
              }
            }
            return;
          }
        }

        // Path B: Built-in Facepass WebAssembly Engine (YuNet + SFace 128-D + Anti-Spoof)
        const frameImgData = capCtx.getImageData(0, 0, capW, capH);
        const frameRgba = frameImgData.data;

        const detections = await detectFacesFromRgba(frameRgba, capW, capH, {
          maxFaces: 4,
          allowMaskedFaces: true,
        });
        if (cancelled) return;
        setModelReady(true);

        const nowEmbedMs = Date.now();
        const assigned = trackerRef.current.updateDetections(detections, nowEmbedMs);
        const evaluations = [];

        for (const { track, detection } of assigned) {
          const crop = extractCropRgba(frameRgba, capW, capH, detection.bbox);
          const quality = evaluateFaceQuality(crop.data, crop.width, crop.height, detection.landmarks);
          const spoof = evaluateAntiSpoof({
            frameRgba,
            frameW: capW,
            frameH: capH,
            bbox: detection.bbox,
            cropRgba: crop.data,
            cropW: crop.width,
            cropH: crop.height,
          });

          const aligned = alignAndCropFace112(frameRgba, capW, capH, detection.landmarks);
          const maskInfo = aligned
            ? detectMaskOnCrop(aligned, 112, 112)
            : detectMaskOnCrop(crop.data, crop.width, crop.height);

          let match = { matched: false, candidate: null, bestDistance: 2.0 };
          if (!spoof.isSpoof && quality.ok && aligned && candidatesRef.current.length > 0) {
            const canReuseCached =
              track.status === 'VERIFIED' &&
              track.cachedMatch &&
              nowEmbedMs - (track.lastEmbedMs || 0) < 850;
            if (canReuseCached) {
              match = track.cachedMatch;
            } else {
              const emb = await extractSFaceEmbeddingFromAligned112(aligned);
              if (emb) {
                match = matchEmbeddingAgainstCandidates(emb, candidatesRef.current);
                if (match.matched) {
                  track.cachedMatch = match;
                  track.lastEmbedMs = nowEmbedMs;
                } else {
                  track.cachedMatch = null;
                }
              }
            }
          }

          evaluations.push({
            track,
            quality,
            spoof,
            match,
            wearingMask: maskInfo.hasMask || detection.maskBoosted,
          });
        }

        const { tracks, newlyVerified } = trackerRef.current.resolveFrameDecisions(
          evaluations,
          Date.now()
        );
        if (cancelled) return;

        drawFacepassHud(overlayCanvasRef.current, tracks, capW, capH);

        const spoofed = tracks.find((t) => t.status === 'SPOOF');
        if (spoofed) {
          setStatusBanner({ type: 'spoof', text: spoofed.statusLabel });
          onSpoofRef.current?.(spoofed);
        } else {
          setStatusBanner(null);
        }

        for (const item of newlyVerified) {
          const trk = tracks.find((t) => t.id === item.trackId);
          const thumb = trk ? captureThumbnailFromFrame(capCanvas, trk.bbox) : null;
          onVerifiedRef.current?.({
            ...item,
            snapshotDataUrl: thumb,
            engineMode: 'web_wasm',
          });
        }
      } catch (err) {
        console.warn('[FacepassScannerPanel] Inference warning:', err);
      } finally {
        busyRef.current = false;
      }
    };

    const tick = () => {
      if (cancelled) return;
      runStep().finally(() => {
        if (!cancelled) {
          rafRef.current = requestAnimationFrame(tick);
        }
      });
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      busyRef.current = false;
    };
  }, [active, cameraActive, pausedByUser, mirrorCamera, targetType, eventId]);

  const noTemplatesWarning = candidates.length === 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Engine & Candidate Telemetry Strip */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
          fontSize: 12,
          padding: '6px 12px',
          borderRadius: 10,
          background: 'rgba(15, 23, 42, 0.55)',
          border: '1px solid var(--border-color)',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-primary)', fontWeight: 600 }}>
          <IconCpu size={14} color={bridgeStatus.available ? '#10b981' : '#60a5fa'} />
          {bridgeStatus.available
            ? bridgeStatus.irActive
              ? 'Facepass Kiosk IR + AI'
              : 'Facepass Python Bridge'
            : modelReady
              ? 'Facepass Web AI (YuNet + SFace)'
              : 'Đang nạp Facepass AI...'}
        </span>
        <span style={{ color: noTemplatesWarning ? '#f59e0b' : '#34d399', fontWeight: 600 }}>
          {candidates.length} hồ sơ khuôn mặt
        </span>
      </div>

      {cameraDevices.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <select
            aria-label="Chọn camera quét Facepass"
            className="form-select"
            value={selectedCameraId || cameraDevices[0]?.deviceId || ''}
            onChange={(e) => {
              const nextId = e.target.value;
              setSelectedCameraId(nextId);
              savePreferredCameraId(nextId);
              startStream(nextId);
            }}
            style={{ fontSize: 12, padding: '6px 10px', flex: 1 }}
          >
            {cameraDevices.map((d, idx) => (
              <option key={d.deviceId || idx} value={d.deviceId}>
                {d.label}{d.isVirtual ? ' (Camera ảo)' : ''}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Camera Viewport + Facepass HUD */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          minHeight: compact ? 240 : 300,
          aspectRatio: '4 / 3',
          background: '#070b14',
          borderRadius: 'var(--radius-md)',
          overflow: 'hidden',
          border: statusBanner?.type === 'spoof'
            ? '2px solid #ef4444'
            : '2px solid rgba(96, 165, 250, 0.35)',
        }}
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: mirrorCamera ? 'scaleX(-1)' : 'none',
            display: cameraActive ? 'block' : 'none',
          }}
        />
        <canvas
          ref={overlayCanvasRef}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            zIndex: 2,
          }}
        />

        {cameraActive && (
          <div
            style={{
              position: 'absolute',
              top: 10,
              right: 10,
              zIndex: 4,
              display: 'flex',
              gap: 6,
            }}
          >
            {cameraDevices.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const idx = cameraDevices.findIndex((d) => d.deviceId === selectedCameraId);
                  const next = cameraDevices[(idx + 1) % cameraDevices.length];
                  if (next?.deviceId) {
                    setSelectedCameraId(next.deviceId);
                    savePreferredCameraId(next.deviceId);
                    startStream(next.deviceId);
                  }
                }}
                className="btn btn-secondary btn-sm"
                style={{
                  background: 'rgba(15, 23, 42, 0.78)',
                  border: '1px solid rgba(148, 163, 184, 0.3)',
                  color: '#f8fafc',
                  fontSize: 11,
                  padding: '4px 10px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <IconRefresh size={12} /> Đổi cam
              </button>
            )}
            <button
              type="button"
              onClick={() => setPausedByUser(true)}
              className="btn btn-secondary btn-sm"
              style={{
                background: 'rgba(15, 23, 42, 0.78)',
                border: '1px solid rgba(148, 163, 184, 0.3)',
                color: '#fca5a5',
                fontSize: 11,
                padding: '4px 10px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <IconStop size={12} /> Tạm dừng
            </button>
          </div>
        )}

        {(!cameraActive || pausedByUser) && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'rgba(7, 11, 20, 0.86)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              padding: 20,
              textAlign: 'center',
              zIndex: 5,
            }}
          >
            {cameraError ? (
              <IconAlertTriangle size={40} color="#ef4444" />
            ) : (
              <IconScanFace size={44} color="#60a5fa" />
            )}
            <div style={{ color: '#f8fafc', fontWeight: 700, fontSize: 14 }}>
              {cameraError
                ? 'Không mở được Camera'
                : pausedByUser
                  ? 'Camera Facepass đang tạm dừng'
                  : 'Đang khởi động Facepass AI...'}
            </div>
            {cameraError && (
              <div style={{ color: 'rgba(226, 232, 240, 0.72)', fontSize: 12, maxWidth: 280 }}>
                {cameraError}
              </div>
            )}
            {(pausedByUser || cameraError) && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setPausedByUser(false);
                  startStream();
                }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <IconCamera size={14} /> Kích hoạt Camera
              </button>
            )}
          </div>
        )}
      </div>

      {/* Spoof or Enrollment Warning Banner */}
      {statusBanner?.type === 'spoof' && (
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 10,
            background: 'rgba(239, 68, 68, 0.14)',
            border: '1px solid rgba(239, 68, 68, 0.5)',
            color: '#fca5a5',
            fontSize: 13,
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <IconShieldAlert size={18} color="#ef4444" />
          <span>{statusBanner.text}</span>
        </div>
      )}

      {noTemplatesWarning && (
        <div
          style={{
            padding: '8px 12px',
            borderRadius: 10,
            background: 'rgba(245, 158, 11, 0.12)',
            border: '1px solid rgba(245, 158, 11, 0.35)',
            color: '#fcd34d',
            fontSize: 12,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <IconAlertTriangle size={15} color="#f59e0b" />
          <span>Chưa có dữ liệu khuôn mặt nào được đăng ký. Vui lòng đăng ký khuôn mặt ở mục Quản lý.</span>
        </div>
      )}
    </div>
  );
}
