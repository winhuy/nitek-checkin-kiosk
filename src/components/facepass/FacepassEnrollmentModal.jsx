import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  aligned112ToDataUrl,
  alignAndCropFace112,
  checkFacepassBridgeHealth,
  deleteFacepassProfile,
  detectFacesFromRgba,
  enrollFrameViaBridge,
  evaluateAntiSpoof,
  evaluateFaceQuality,
  extractCropRgba,
  extractSFaceEmbeddingFromAligned112,
  extractValidTemplates,
  FACEPASS_MIGRATION_SQL_SNIPPET,
  getSavedPreferredCameraId,
  getTemplateCounts,
  isDedicatedTableReady,
  matchEmbeddingAgainstCandidates,
  openPreferredRgbCamera,
  preloadFacepassWebModels,
  saveFacepassProfile,
  savePreferredCameraId,
  synthesizeMaskedAlignedFaces,
} from '../../lib/facepass';
import { copyToClipboard } from '../../lib/clipboard';
import {
  IconAlertTriangle,
  IconCamera,
  IconCheck,
  IconCheckCircle,
  IconCopy,
  IconGlasses,
  IconRefresh,
  IconSave,
  IconScanFace,
  IconShield,
  IconTrash,
  IconX,
} from '../common/CustomIcons';

const CAPTURE_ANGLES = [
  { key: 'frontal', label: '1. Nhìn thẳng' },
  { key: 'left', label: '2. Nghiêng trái nhẹ' },
  { key: 'right', label: '3. Nghiêng phải nhẹ' },
  { key: 'tilt', label: '4. Hơi ngước / cúi' },
];

const CAPTURE_MODES = [
  { key: 'normal', label: 'Chuẩn (Không phụ kiện)', icon: IconScanFace },
  { key: 'glasses', label: 'Đeo kính', icon: IconGlasses },
  { key: 'mask', label: 'Đeo khẩu trang', icon: IconShield },
];

export default function FacepassEnrollmentModal({
  isOpen,
  onClose,
  subject, // { type: 'club_member'|'event_attendee', id, code, fullName, subtitle, eventId, existingData, avatarUrl }
  existingCandidates = [], // Other enrolled candidates for cross-person duplicate guard
  onSaved,
}) {
  const [mode, setMode] = useState('normal'); // 'normal' | 'glasses' | 'mask'
  const [capturedByMode, setCapturedByMode] = useState({
    normal: {},
    glasses: {},
    mask: {},
  });
  const [existingTemplates, setExistingTemplates] = useState([]);
  const [autoMaskSynth, setAutoMaskSynth] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [cameraDevices, setCameraDevices] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState(() => getSavedPreferredCameraId());
  const [capturing, setCapturing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [bridgeAvailable, setBridgeAvailable] = useState(false);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const selectedCamIdRef = useRef(selectedCameraId);
  selectedCamIdRef.current = selectedCameraId;
  const bridgeAvailRef = useRef(false);
  bridgeAvailRef.current = bridgeAvailable;

  useEffect(() => {
    if (!isOpen || !subject) return;
    setMode('normal');
    setCapturedByMode({ normal: {}, glasses: {}, mask: {} });
    setExistingTemplates(extractValidTemplates(subject.existingData));
    setAutoMaskSynth(false);
    setFeedback(null);
    setCameraError(null);
    let cancelled = false;
    checkFacepassBridgeHealth().then((info) => {
      if (cancelled) return;
      const hasBridge = Boolean(info?.available);
      setBridgeAvailable(hasBridge);
      if (!hasBridge) {
        preloadFacepassWebModels().catch(() => {
          // Will load cleanly when user clicks capture
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, subject]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try { t.stop(); } catch (_e) { /* ignore */ }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(async (overrideDeviceId = null) => {
    stopCamera();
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
      setCameraReady(true);
    } catch (_err) {
      setCameraError('Không mở được webcam thật. Vui lòng chọn đúng camera bên dưới.');
    }
  }, [stopCamera]);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return undefined;
    }
    startCamera();
    return () => stopCamera();
  }, [isOpen, startCamera, stopCamera]);

  if (!isOpen || !subject || typeof document === 'undefined') return null;

  const existingCounts = getTemplateCounts(existingTemplates);
  const currentModeCaptures = capturedByMode[mode] || {};
  const nextAngle =
    CAPTURE_ANGLES.find((a) => !currentModeCaptures[a.key]) || CAPTURE_ANGLES[0];

  const handleCaptureAngle = async (targetAngleKey = nextAngle.key) => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth) {
      setFeedback({ type: 'error', text: 'Camera chưa sẵn sàng.' });
      return;
    }

    setCapturing(true);
    setFeedback(null);
    try {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const canvas = document.createElement('canvas');
      canvas.width = vw;
      canvas.height = vh;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.translate(vw, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, vw, vh);

      let vec = null;
      let aligned = null;
      let previewUrl = null;
      let precomputedAutoMask = [];

      // Đường A: Ưu tiên Python Facepass Kiosk Bridge (EnrollmentService + SFace native C++) nếu đang chạy
      if (bridgeAvailRef.current) {
        const b64 = canvas.toDataURL('image/jpeg', 0.94);
        const bridgeRes = await enrollFrameViaBridge({
          imageBase64: b64,
          targetPose: targetAngleKey,
          isMaskMode: mode === 'mask',
          autoMaskSynth: mode === 'normal' && targetAngleKey === 'frontal',
        });
        if (bridgeRes?.ok) {
          if (!bridgeRes.valid || !Array.isArray(bridgeRes.vector)) {
            setFeedback({ type: 'error', text: bridgeRes.reason || 'Mẫu chụp chưa đạt chuẩn Facepass.' });
            return;
          }
          vec = Float32Array.from(bridgeRes.vector);
          previewUrl = bridgeRes.aligned_data_url || null;
          precomputedAutoMask = Array.isArray(bridgeRes.auto_mask_templates)
            ? bridgeRes.auto_mask_templates
            : [];
        }
      }

      // Đường B: Trích xuất trực tiếp trên trình duyệt qua WebAssembly (YuNet + SFace + Anti-Spoof)
      if (!vec) {
        const frameRgba = ctx.getImageData(0, 0, vw, vh).data;
        const faces = await detectFacesFromRgba(frameRgba, vw, vh, {
          maxFaces: 2,
          allowMaskedFaces: mode === 'mask',
        });

        if (faces.length === 0) {
          setFeedback({ type: 'error', text: 'Không phát hiện khuôn mặt. Vui lòng nhìn vào camera.' });
          return;
        }
        if (faces.length > 1) {
          setFeedback({ type: 'error', text: 'Phát hiện nhiều người trong khung hình. Chỉ đứng 1 người khi đăng ký.' });
          return;
        }

        const det = faces[0];
        const crop = extractCropRgba(frameRgba, vw, vh, det.bbox);
        const quality = evaluateFaceQuality(crop.data, crop.width, crop.height, det.landmarks);
        if (!quality.ok) {
          setFeedback({ type: 'error', text: quality.reason });
          return;
        }

        const spoof = evaluateAntiSpoof({
          frameRgba,
          frameW: vw,
          frameH: vh,
          bbox: det.bbox,
          cropRgba: crop.data,
          cropW: crop.width,
          cropH: crop.height,
        });
        if (spoof.isSpoof) {
          setFeedback({ type: 'error', text: `Từ chối mẫu chụp: ${spoof.reason}` });
          return;
        }

        aligned = alignAndCropFace112(frameRgba, vw, vh, det.landmarks);
        if (!aligned) {
          setFeedback({ type: 'error', text: 'Không căn chỉnh được 5 điểm mốc khuôn mặt.' });
          return;
        }

        vec = await extractSFaceEmbeddingFromAligned112(aligned);
        if (!vec) {
          setFeedback({ type: 'error', text: 'Lỗi trích xuất đặc trưng khuôn mặt SFace.' });
          return;
        }
        previewUrl = aligned112ToDataUrl(aligned);
      }

      // Cross-person duplicate guard so person A isn't accidentally enrolled under person B
      const others = existingCandidates.filter(
        (c) => String(c.subjectId) !== String(subject.id)
      );
      if (others.length > 0) {
        const dup = matchEmbeddingAgainstCandidates(vec, others, {
          matchThreshold: 0.36,
          decisiveThreshold: 0.32,
        });
        if (dup.matched && dup.candidate) {
          setFeedback({
            type: 'error',
            text: `Khuôn mặt này khớp quá gần với "${dup.candidate.fullName}" (${dup.candidate.code}). Vui lòng kiểm tra lại!`,
          });
          return;
        }
      }

      setCapturedByMode((prev) => ({
        ...prev,
        [mode]: {
          ...prev[mode],
          [targetAngleKey]: {
            category: mode,
            angle: targetAngleKey,
            vector: Array.from(vec),
            alignedRgba: aligned,
            autoMaskTemplates: precomputedAutoMask,
            previewUrl,
            created_at: new Date().toISOString(),
          },
        },
      }));
      setFeedback({ type: 'success', text: `Đã chụp góc "${CAPTURE_ANGLES.find((a) => a.key === targetAngleKey)?.label || targetAngleKey}" thành công!` });
    } catch (err) {
      setFeedback({ type: 'error', text: `Lỗi chụp mẫu: ${err.message}` });
    } finally {
      setCapturing(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const newlyCaptured = [];
      for (const mKey of ['normal', 'glasses', 'mask']) {
        for (const item of Object.values(capturedByMode[mKey] || {})) {
          newlyCaptured.push({
            category: item.category,
            angle: item.angle,
            vector: item.vector,
            created_at: item.created_at,
          });
        }
      }

      // Optional auto-mask synthesis from captured frontal normal template (prefer bridge precomputed vectors)
      if (autoMaskSynth && capturedByMode.normal?.frontal) {
        const precomputed = capturedByMode.normal.frontal.autoMaskTemplates || [];
        if (precomputed.length > 0) {
          for (const tpl of precomputed) {
            if (Array.isArray(tpl?.vector) && tpl.vector.length === 128) {
              newlyCaptured.push({
                category: 'mask',
                angle: tpl.angle,
                vector: tpl.vector,
                created_at: new Date().toISOString(),
              });
            }
          }
        } else if (capturedByMode.normal.frontal.alignedRgba) {
          const synthCrops = synthesizeMaskedAlignedFaces(capturedByMode.normal.frontal.alignedRgba);
          for (const sCrop of synthCrops) {
            const sVec = await extractSFaceEmbeddingFromAligned112(sCrop.rgba112);
            if (sVec) {
              newlyCaptured.push({
                category: 'mask',
                angle: sCrop.angle,
                vector: Array.from(sVec),
                created_at: new Date().toISOString(),
              });
            }
          }
        }
      }

      if (newlyCaptured.length === 0) {
        setFeedback({ type: 'error', text: 'Hãy chụp ít nhất 1 góc khuôn mặt trước khi lưu.' });
        setSaving(false);
        return;
      }

      // Merge new templates with preserved existing ones (replacing overwritten category+angle slots)
      const mergedMap = new Map();
      for (const t of existingTemplates) {
        mergedMap.set(`${t.category}:${t.angle}`, t);
      }
      for (const t of newlyCaptured) {
        mergedMap.set(`${t.category}:${t.angle}`, t);
      }
      const merged = Array.from(mergedMap.values());

      const bestAvatar =
        capturedByMode.normal?.frontal?.previewUrl ||
        Object.values(capturedByMode.normal || {})[0]?.previewUrl ||
        null;

      const { error } = await saveFacepassProfile({
        subjectType: subject.type,
        subjectId: subject.id,
        subjectCode: subject.code,
        eventId: subject.eventId || null,
        fullName: subject.fullName,
        classOrCompany: subject.subtitle || null,
        templates: merged,
        avatarData: bestAvatar,
        existingMemberAvatarUrl: subject.avatarUrl || null,
      });

      if (error) {
        setFeedback({ type: 'error', text: `Lỗi lưu CSDL: ${error.message}` });
      } else {
        onSaved?.(merged);
        onClose();
      }
    } catch (err) {
      setFeedback({ type: 'error', text: `Lỗi lưu mẫu Facepass: ${err.message}` });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTemplates = async (category = null) => {
    const label = category ? `nhóm "${category}"` : 'toàn bộ mẫu khuôn mặt';
    if (!window.confirm(`Xóa ${label} của "${subject.fullName}"?`)) return;
    setSaving(true);
    try {
      const { payload } = await deleteFacepassProfile({
        subjectType: subject.type,
        subjectId: subject.id,
        category,
      });
      setExistingTemplates(payload?.templates || []);
      onSaved?.(payload?.templates || []);
      setFeedback({ type: 'success', text: `Đã xóa ${label}.` });
    } finally {
      setSaving(false);
    }
  };

  const pendingCount =
    Object.keys(capturedByMode.normal).length +
    Object.keys(capturedByMode.glasses).length +
    Object.keys(capturedByMode.mask).length;

  return createPortal(
    <div
      className="modal-overlay modal-backdrop"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(2, 6, 23, 0.82)',
        backdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: 780,
          width: '100%',
          maxHeight: '92vh',
          overflowY: 'auto',
          background: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-xl)',
          padding: 24,
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.55)',
          transition: 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        {/* Modal Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 16 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <IconScanFace size={22} color="var(--accent-primary)" />
              Đăng Ký Khuôn Mặt Facepass
            </h3>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
              <strong>{subject.fullName}</strong> • <span className="ticket-code">{subject.code}</span>
              {subject.subtitle ? ` • ${subject.subtitle}` : ''}
            </div>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} style={{ padding: '6px 10px' }}>
            <IconX size={16} />
          </button>
        </div>

        {/* Dedicated Table Hint for Event Attendees if SQL Migration hasn't been executed */}
        {subject.type === 'event_attendee' && !isDedicatedTableReady() && (
          <div
            style={{
              marginBottom: 14,
              padding: '10px 14px',
              borderRadius: 10,
              background: 'rgba(245, 158, 11, 0.1)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              fontSize: 12,
              color: '#fcd34d',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <span>
              Bảng <code>facepass_profiles</code> chưa tạo trên Supabase: mẫu khách mời đang lưu cục bộ trên trình duyệt này. Chạy <code>sql/facepass_migration.sql</code> để đồng bộ đa thiết bị.
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                await copyToClipboard(FACEPASS_MIGRATION_SQL_SNIPPET);
                setCopiedSql(true);
                setTimeout(() => setCopiedSql(false), 2000);
              }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}
            >
              {copiedSql ? <IconCheck size={12} color="#10b981" /> : <IconCopy size={12} />}
              {copiedSql ? 'Đã copy SQL' : 'Copy SQL'}
            </button>
          </div>
        )}

        {/* Mode Tabs */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
          {CAPTURE_MODES.map((m) => {
            const IconComp = m.icon;
            const activeTab = mode === m.key;
            const cnt = Object.keys(capturedByMode[m.key] || {}).length;
            return (
              <button
                key={m.key}
                type="button"
                className={`btn btn-sm ${activeTab ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setMode(m.key)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <IconComp size={14} />
                {m.label}
                {cnt > 0 && <span style={{ fontWeight: 800 }}>({cnt}/4)</span>}
              </button>
            );
          })}
        </div>

        {/* Two-column capture area */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 18 }}>
          {/* Live Camera */}
          <div>
            {cameraDevices.length > 0 && (
              <div style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'center' }}>
                <select
                  aria-label="Chọn camera RGB"
                  className="form-select"
                  value={selectedCameraId || cameraDevices[0]?.deviceId || ''}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedCameraId(nextId);
                    savePreferredCameraId(nextId);
                    startCamera(nextId);
                  }}
                  style={{ fontSize: 12, padding: '6px 10px', flex: 1 }}
                >
                  {cameraDevices.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label}{d.isVirtual ? ' (Camera ảo)' : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => startCamera(selectedCameraId)}
                  title="Tải lại camera"
                  style={{ padding: '6px 10px', flexShrink: 0 }}
                >
                  <IconRefresh size={13} />
                </button>
              </div>
            )}
            <div
              style={{
                position: 'relative',
                width: '100%',
                aspectRatio: '4 / 3',
                background: '#070b14',
                borderRadius: 'var(--radius-md)',
                overflow: 'hidden',
                border: '1px solid var(--border-color)',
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
                  transform: 'scaleX(-1)',
                  display: cameraReady ? 'block' : 'none',
                }}
              />
              {/* Face alignment guide ellipse */}
              {cameraReady && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    pointerEvents: 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <div
                    style={{
                      width: '48%',
                      height: '72%',
                      borderRadius: '50%',
                      border: '2px dashed rgba(96, 165, 250, 0.7)',
                    }}
                  />
                </div>
              )}
              {!cameraReady && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    padding: 16,
                    textAlign: 'center',
                    color: 'var(--text-secondary)',
                    fontSize: 13,
                  }}
                >
                  <IconAlertTriangle size={28} color="#f59e0b" />
                  <span>{cameraError || 'Đang mở camera...'}</span>
                  {cameraError && (
                    <button type="button" className="btn btn-primary btn-sm" onClick={startCamera}>
                      <IconRefresh size={13} /> Thử lại
                    </button>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleCaptureAngle(nextAngle.key)}
              disabled={!cameraReady || capturing}
              style={{
                marginTop: 12,
                width: '100%',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              {capturing ? <span className="loading-spinner" /> : <IconCamera size={16} />}
              {capturing ? 'Đang trích xuất Facepass...' : `Chụp ${nextAngle.label}`}
            </button>
          </div>

          {/* 4-angle checklist + existing counts */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
              Tiến độ 4 góc chụp ({CAPTURE_MODES.find((m) => m.key === mode)?.label}):
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {CAPTURE_ANGLES.map((ang) => {
                const cap = currentModeCaptures[ang.key];
                return (
                  <button
                    key={ang.key}
                    type="button"
                    onClick={() => handleCaptureAngle(ang.key)}
                    disabled={!cameraReady || capturing}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      textAlign: 'left',
                      cursor: cameraReady && !capturing ? 'pointer' : 'not-allowed',
                      background: cap ? 'rgba(16, 185, 129, 0.14)' : 'rgba(15, 23, 42, 0.45)',
                      border: cap ? '1px solid rgba(16, 185, 129, 0.5)' : '1px solid var(--border-color)',
                      color: 'var(--text-primary)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    {cap?.previewUrl ? (
                      <img
                        src={cap.previewUrl}
                        alt={ang.label}
                        style={{ width: 38, height: 38, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                      />
                    ) : (
                      <div
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 8,
                          background: 'rgba(96, 165, 250, 0.12)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <IconCamera size={16} color="#60a5fa" />
                      </div>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 700 }}>{ang.label}</div>
                      <div style={{ fontSize: 11, color: cap ? '#34d399' : 'var(--text-muted)' }}>
                        {cap ? 'Đã chụp (bấm chụp lại)' : 'Chưa chụp'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {mode === 'normal' && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'rgba(15, 23, 42, 0.4)',
                  border: '1px solid var(--border-color)',
                }}
              >
                <input
                  type="checkbox"
                  checked={autoMaskSynth}
                  onChange={(e) => setAutoMaskSynth(e.target.checked)}
                />
                <span>Tự động tạo thêm 2 mẫu đeo khẩu trang từ góc nhìn thẳng</span>
              </label>
            )}

            {/* Existing Template Summary */}
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(15, 23, 42, 0.45)',
                border: '1px solid var(--border-color)',
                fontSize: 12,
              }}
            >
              <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }}>
                Mẫu đã lưu trên hệ thống: {existingCounts.total}
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', color: 'var(--text-secondary)' }}>
                <span>Chuẩn: <strong>{existingCounts.normal}</strong></span>
                <span>Kính: <strong>{existingCounts.glasses}</strong></span>
                <span>Khẩu trang: <strong>{existingCounts.mask}</strong></span>
              </div>
              {existingCounts.total > 0 && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                  {existingCounts.mask > 0 && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => handleDeleteTemplates('mask')}
                      disabled={saving}
                      style={{ fontSize: 11, padding: '4px 8px' }}
                    >
                      Xóa mẫu khẩu trang
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => handleDeleteTemplates(null)}
                    disabled={saving}
                    style={{ fontSize: 11, padding: '4px 8px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    <IconTrash size={12} /> Xóa hết mẫu
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Feedback */}
        {feedback && (
          <div
            className={`alert ${feedback.type === 'error' ? 'alert-warning' : 'alert-info'}`}
            style={{ marginTop: 14, fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}
          >
            {feedback.type === 'error' ? <IconAlertTriangle size={16} /> : <IconCheckCircle size={16} />}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Footer Actions */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Đóng
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSave}
            disabled={saving || pendingCount === 0}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            {saving ? <span className="loading-spinner" /> : <IconSave size={15} />}
            {saving ? 'Đang lưu...' : `Lưu ${pendingCount} Mẫu Facepass`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
