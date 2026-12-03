import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { useClub, checkIsLate, isTeacherMember, getMemberGenTag } from '../../contexts/ClubContext';
import { normalizeScannedMemberCode } from '../../lib/clubMemberRules';
import { decodeQrFromRgba, shouldRunFacepassFallback } from '../../lib/qrFirstDetector';
import {
  alignAndCropFace112,
  analyzeFrameViaBridge,
  buildClubFaceCandidates,
  checkFacepassBridgeHealth,
  detectFacesFromRgba,
  detectMaskOnCrop,
  evaluateAntiSpoof,
  evaluateFaceQuality,
  extractCropRgba,
  extractSFaceEmbeddingFromAligned112,
  FacepassWebTracker,
  logFacepassAudit,
  matchEmbeddingAgainstCandidates,
  openPreferredRgbCamera,
  savePreferredCameraId,
} from '../../lib/facepass';
import logoImg from '../../assets/logo.jpg';
import {
  IconScanner,
  IconScanFace,
  IconCheckCircle,
  IconAlertTriangle,
  IconClock,
  IconCalendar,
  IconMapPin,
  IconLock,
  IconRefresh,
  IconCheck,
  IconX,
  IconUser,
  IconPin,
  IconUsers,
} from '../common/CustomIcons';

// ─── Audio Chime Helper via Web Audio API ─────────────────────────────────
function playKioskChime(type = 'success') {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
      osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.08); // E5
      osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.16); // G5
      osc.frequency.setValueAtTime(1046.50, ctx.currentTime + 0.24); // C6
      gain.gain.setValueAtTime(0.4, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.6);
    } else if (type === 'late') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.setValueAtTime(440.00, ctx.currentTime + 0.15); // A4
      gain.gain.setValueAtTime(0.4, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.5);
    } else {
      // error
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220.00, ctx.currentTime); // A3
      osc.frequency.setValueAtTime(180.00, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.35, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.4);
    }
  } catch (_) {
    // ignore audio block
  }
}

// ─── Welcome Overlay for Kiosk ───────────────────────────────────────────
function KioskWelcomeOverlay({ overlay, onClose }) {
  useEffect(() => {
    const t = setTimeout(onClose, 4500);
    return () => clearTimeout(t);
  }, [onClose]);

  if (!overlay) return null;
  const { member, isLate, lateMinutes, startTime } = overlay;
  const firstName = member?.full_name ? member.full_name.split(' ').pop() : 'Bạn';
  const genTag = getMemberGenTag(member);
  const themeColor = isLate ? '#f59e0b' : '#10b981';

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        background: 'rgba(7, 11, 20, 0.95)',
        backdropFilter: 'blur(20px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        cursor: 'pointer',
        animation: 'fadeIn 0.2s ease-out',
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: 'linear-gradient(180deg, #131d35 0%, #0d1424 100%)',
          border: `2px solid ${themeColor}`,
          boxShadow: `0 0 80px ${isLate ? 'rgba(245,158,11,0.3)' : 'rgba(16,185,129,0.35)'}`,
          borderRadius: 32,
          padding: '40px 48px',
          maxWidth: 680,
          width: '100%',
          textAlign: 'center',
          color: '#ffffff',
        }}
      >
        <div
          style={{
            width: 100,
            height: 100,
            borderRadius: '50%',
            background: isLate
              ? 'linear-gradient(135deg, #f59e0b, #d97706)'
              : 'linear-gradient(135deg, #10b981, #059669)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 20px',
            boxShadow: `0 0 40px ${themeColor}`,
          }}
        >
          {isLate ? <IconAlertTriangle size={52} color="#ffffff" /> : <IconCheck size={52} color="#ffffff" />}
        </div>

        <div style={{ fontSize: 16, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 2, color: themeColor, marginBottom: 8 }}>
          {isLate ? 'ĐIỂM DANH ĐẾN TRỄ' : 'ĐIỂM DANH THÀNH CÔNG'}
        </div>

        <h1 style={{ fontSize: 38, fontWeight: 900, margin: '0 0 12px 0', letterSpacing: '-0.02em' }}>
          Chào mừng, {firstName}!
        </h1>

        <div style={{ fontSize: 22, fontWeight: 600, color: 'rgba(255,255,255,0.9)', marginBottom: 16 }}>
          {member?.full_name}
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, background: 'rgba(255,255,255,0.08)', padding: '8px 20px', borderRadius: 20, fontSize: 16, fontWeight: 600, marginBottom: 24 }}>
          <IconPin size={16} color={themeColor} />
          <span>Mã: <strong>{member?.member_code}</strong></span>
          {genTag && (
            <span style={{
              background: genTag === 'GEN II' ? 'rgba(16,185,129,0.22)' : 'rgba(59,130,246,0.22)',
              color: genTag === 'GEN II' ? '#6ee7b7' : '#93c5fd',
              border: `1px solid ${genTag === 'GEN II' ? 'rgba(16,185,129,0.5)' : 'rgba(59,130,246,0.5)'}`,
              padding: '2px 10px', borderRadius: 12, fontSize: 13, fontWeight: 800,
            }}>
              {genTag}
            </span>
          )}
          {member?.class_name && <span>• Lớp: {member.class_name}</span>}
        </div>

        {isLate ? (
          <div style={{ background: 'rgba(245,158,11,0.15)', border: '1px solid rgba(245,158,11,0.4)', borderRadius: 16, padding: '14px 20px', fontSize: 15, color: '#fcd34d', fontWeight: 600 }}>
            ⚠️ Trễ {lateMinutes} phút so với giờ bắt đầu ({startTime || '08:00'})
          </div>
        ) : (
          <div style={{ background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.4)', borderRadius: 16, padding: '14px 20px', fontSize: 15, color: '#6ee7b7', fontWeight: 600 }}>
            ✓ Đã ghi nhận đúng giờ! Chúc bạn buổi sinh hoạt hiệu quả!
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Admin PIN Unlock Modal ───────────────────────────────────────────────
function AdminPinModal({ isOpen, onClose, onUnlock }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);

  if (!isOpen) return null;

  const handleDigit = (digit) => {
    if (pin.length < 4) {
      const next = pin + digit;
      setPin(next);
      setError(false);
      if (next.length === 4) {
        if (next === '1234' || next === '0000' || next === '9999') {
          onUnlock();
        } else {
          setError(true);
          setTimeout(() => setPin(''), 600);
        }
      }
    }
  };

  const handleBackspace = () => {
    setPin(p => p.slice(0, -1));
    setError(false);
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        background: 'rgba(5, 8, 16, 0.92)',
        backdropFilter: 'blur(16px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: '#0d1424',
          border: '1px solid rgba(255,255,255,0.15)',
          borderRadius: 28,
          padding: '32px 28px',
          maxWidth: 380,
          width: '100%',
          textAlign: 'center',
          color: '#fff',
          boxShadow: '0 25px 60px rgba(0,0,0,0.8)',
        }}
      >
        <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgba(79,156,249,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
          <IconLock size={28} color="var(--accent-primary, #4f9cf9)" />
        </div>
        <h3 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 6px 0' }}>Mở Khóa Quản Trị</h3>
        <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.6)', margin: '0 0 20px 0' }}>
          Nhập mã PIN 4 số (Mặc định: 1234)
        </p>

        {/* PIN Dots */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: 14, marginBottom: 24 }}>
          {[0, 1, 2, 3].map(idx => (
            <div
              key={idx}
              style={{
                width: 18,
                height: 18,
                borderRadius: '50%',
                border: `2px solid ${error ? '#ef4444' : pin.length > idx ? '#4f9cf9' : 'rgba(255,255,255,0.3)'}`,
                background: error ? '#ef4444' : pin.length > idx ? '#4f9cf9' : 'transparent',
                transition: 'all 0.15s ease',
              }}
            />
          ))}
        </div>

        {error && (
          <div style={{ color: '#ef4444', fontSize: 13, fontWeight: 600, marginBottom: 16 }}>
            Sai mã PIN! Vui lòng thử lại.
          </div>
        )}

        {/* Numpad */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, maxWidth: 280, margin: '0 auto 20px' }}>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => (
            <button
              key={n}
              type="button"
              onClick={() => handleDigit(String(n))}
              style={{
                height: 58,
                borderRadius: 16,
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.1)',
                color: '#fff',
                fontSize: 22,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setPin('')}
            style={{
              height: 58,
              borderRadius: 16,
              background: 'rgba(239,68,68,0.1)',
              border: '1px solid rgba(239,68,68,0.2)',
              color: '#ef4444',
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Xóa
          </button>
          <button
            key={0}
            type="button"
            onClick={() => handleDigit('0')}
            style={{
              height: 58,
              borderRadius: 16,
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.1)',
              color: '#fff',
              fontSize: 22,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            style={{
              height: 58,
              borderRadius: 16,
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.1)',
              color: '#fff',
              fontSize: 18,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            ⌫
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'rgba(255,255,255,0.6)',
            fontSize: 14,
            fontWeight: 600,
            cursor: 'pointer',
            padding: '8px 16px',
          }}
        >
          Đóng
        </button>
      </div>
    </div>
  );
}

export default function KioskScanner({ onExitKiosk }) {
  const {
    activeSession,
    sessions,
    members,
    openSession,
    recordAttendance,
    fetchAttendanceForSession,
  } = useClub();

  const [currentTime, setCurrentTime] = useState(new Date());
  const [attendanceCount, setAttendanceCount] = useState(0);
  const [recentAttendees, setRecentAttendees] = useState([]);
  const [overlay, setOverlay] = useState(null);
  const [alertMsg, setAlertMsg] = useState(null);
  const [manualCode, setManualCode] = useState('');
  const [showPinModal, setShowPinModal] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [useNativeMjpeg, setUseNativeMjpeg] = useState(false);
  const [cameraList, setCameraList] = useState([]);
  const [cameraIndex, setCameraIndex] = useState(0);
  const [cameraError, setCameraError] = useState(null);
  const [scanMode, setScanMode] = useState(() => {
    try {
      return localStorage.getItem('nitek_kiosk_scan_mode_v2') || 'hybrid';
    } catch (_e) {
      return 'hybrid';
    }
  }); // 'hybrid' (QR-first + Face) | 'qr' | 'facepass'
  const [faceCandidates, setFaceCandidates] = useState([]);
  const [bridgeAvailable, setBridgeAvailable] = useState(false);

  const videoRef = useRef(null);
  const mjpegImgRef = useRef(null);
  const canvasRef = useRef(null);
  const faceHudCanvasRef = useRef(null);
  const faceCapCanvasRef = useRef(null);
  const faceBusyRef = useRef(false);
  const lastFaceTickRef = useRef(0);
  const faceTrackerRef = useRef(new FacepassWebTracker({ maxLostFrames: 6, cooldownMs: 4500 }));
  const streamRef = useRef(null);
  const animFrameRef = useRef(null);
  const cooldownRef = useRef(false);
  const barcodeBufferRef = useRef('');
  const lastKeyTimeRef = useRef(0);
  const lastScanTimeRef = useRef(0);
  const qrLockUntilRef = useRef(0);
  const qrMirrorScratchRef = useRef(null);
  const scanCtxRef = useRef(null);
  const scanFrameCountRef = useRef(0);
  const overlayRef = useRef(null);
  overlayRef.current = overlay;

  // ── Digital Clock Interval ──────────────────────────────────────────────
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // ── Load Session Attendance Count & Recent Attendees ────────────────────
  const loadAttendance = useCallback(async () => {
    if (!activeSession) return;
    const { data } = await fetchAttendanceForSession(activeSession.id);
    if (data) {
      setAttendanceCount(data.length);
      // Sort strictly newest first by checked_in_at or created_at descending
      const sorted = [...data].sort((a, b) => {
        const timeA = new Date(a.checked_in_at || a.created_at || 0).getTime();
        const timeB = new Date(b.checked_in_at || b.created_at || 0).getTime();
        return timeB - timeA;
      });

      const recent = sorted
        .slice(0, 6)
        .map(rec => {
          const m = rec.club_members || members.find(mem => mem.id === rec.member_id);
          const rawTime = rec.checked_in_at || rec.created_at;
          return {
            id: rec.id,
            name: m?.full_name || 'Thành viên',
            code: m?.member_code || '',
            time: rawTime
              ? new Date(rawTime).toLocaleTimeString('vi-VN', {
                  timeZone: 'Asia/Ho_Chi_Minh',
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })
              : '--:--',
            status: rec.checkin_status,
          };
        });
      setRecentAttendees(recent);
    }
  }, [activeSession, fetchAttendanceForSession, members]);

  useEffect(() => {
    loadAttendance();
    const interval = setInterval(loadAttendance, 5000);
    return () => clearInterval(interval);
  }, [loadAttendance]);

  // ── Process Scan Code ───────────────────────────────────────────────────
  const handleProcessCode = useCallback(async (scannedCode, { facePhotoData = null, noteOverride = null } = {}) => {
    if (!scannedCode || cooldownRef.current) return;
    const cleanCode = normalizeScannedMemberCode(scannedCode);
    if (!cleanCode) return;

    if (!activeSession) {
      playKioskChime('error');
      setAlertMsg({ type: 'error', text: 'Chưa có buổi sinh hoạt nào đang mở!' });
      setTimeout(() => setAlertMsg(null), 3500);
      return;
    }

    cooldownRef.current = true;
    setTimeout(() => { cooldownRef.current = false; }, 2500);

    // 1. Find member by code, id, or phone (with live Supabase fallback for newly added GEN II members)
    let member = members.find(m =>
      m.member_code?.toUpperCase() === cleanCode ||
      m.id === cleanCode ||
      m.phone === cleanCode
    );

    if (!member && supabase) {
      const { data: liveMembers } = await supabase
        .from('club_members')
        .select('*')
        .or(`member_code.eq.${cleanCode},phone.eq.${cleanCode}`)
        .eq('status', 'active')
        .limit(1);
      if (liveMembers && liveMembers.length > 0) {
        member = liveMembers[0];
      }
    }

    if (!member) {
      playKioskChime('error');
      setAlertMsg({ type: 'error', text: `Không tìm thấy thành viên có mã "${cleanCode}"` });
      setTimeout(() => setAlertMsg(null), 3500);
      return;
    }

    if (isTeacherMember(member)) {
      playKioskChime('error');
      setAlertMsg({ type: 'warning', text: `${member.full_name} là Giáo viên — không lấy dữ liệu điểm danh.` });
      setTimeout(() => setAlertMsg(null), 3500);
      return;
    }

    // 2. Check duplicate attendance
    const { data: existingRec } = await supabase
      .from('club_attendance_records')
      .select('id')
      .eq('member_id', member.id)
      .eq('session_id', activeSession.id)
      .limit(1);

    if (existingRec && existingRec.length > 0) {
      playKioskChime('error');
      setAlertMsg({ type: 'warning', text: `${member.full_name} (${member.member_code}) đã điểm danh rồi!` });
      setTimeout(() => setAlertMsg(null), 3500);
      return;
    }

    // 3. Determine on_time vs late
    const { isLate, lateMinutes, status: checkinStatus } = checkIsLate(activeSession, new Date());

    // 4. Save record
    const { error: recError } = await recordAttendance({
      memberId: member.id,
      sessionId: activeSession.id,
      checkinStatus,
      lateMinutes,
      facePhotoData,
      notes: noteOverride || 'Điểm danh Kiosk reTerminal DM',
    });

    if (recError) {
      playKioskChime('error');
      setAlertMsg({ type: 'error', text: `Lỗi ghi nhận: ${recError.message}` });
      setTimeout(() => setAlertMsg(null), 3500);
      return;
    }

    // Immediately update local recent attendees & count for instantaneous UI feedback
    const nowTimeStr = new Date().toLocaleTimeString('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setRecentAttendees(prev => [
      {
        id: `temp-${Date.now()}`,
        name: member.full_name,
        code: member.member_code,
        time: nowTimeStr,
        status: checkinStatus,
      },
      ...prev.filter(p => p.code !== member.member_code)
    ].slice(0, 6));
    setAttendanceCount(prev => prev + 1);

    // 5. Trigger Success Overlay and Chime
    playKioskChime(isLate ? 'late' : 'success');
    setOverlay({
      member,
      isLate,
      lateMinutes,
      startTime: activeSession.start_time,
    });
    setManualCode('');
    await loadAttendance();
  }, [activeSession, members, recordAttendance, loadAttendance]);

  const handleProcessCodeRef = useRef(null);
  handleProcessCodeRef.current = handleProcessCode;
  const scanModeRef = useRef(scanMode);
  scanModeRef.current = scanMode;
  const faceCandidatesRef = useRef(faceCandidates);
  faceCandidatesRef.current = faceCandidates;
  const bridgeAvailRef = useRef(bridgeAvailable);
  bridgeAvailRef.current = bridgeAvailable;

  useEffect(() => {
    try {
      localStorage.setItem('nitek_kiosk_scan_mode_v2', scanMode);
    } catch (_e) { /* ignore */ }
    if (scanMode === 'qr' && faceHudCanvasRef.current) {
      const ctx = faceHudCanvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, faceHudCanvasRef.current.width, faceHudCanvasRef.current.height);
    }
  }, [scanMode]);

  useEffect(() => {
    let cancelled = false;
    buildClubFaceCandidates(members).then((list) => {
      if (!cancelled) setFaceCandidates(list);
    });
    checkFacepassBridgeHealth().then((info) => {
      if (!cancelled) setBridgeAvailable(Boolean(info?.available));
    });
    return () => {
      cancelled = true;
    };
  }, [members]);

  // ── Hardware Barcode / USB Scanner Global Key Listener ───────────────────
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Ignore when user is actively focused on an input
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;

      const now = Date.now();
      const timeDiff = now - lastKeyTimeRef.current;
      lastKeyTimeRef.current = now;

      // Barcode scanners type very rapidly (< 60ms between keys)
      if (timeDiff > 100) {
        barcodeBufferRef.current = '';
      }

      if (e.key === 'Enter') {
        if (barcodeBufferRef.current.length >= 2) {
          const code = barcodeBufferRef.current;
          barcodeBufferRef.current = '';
          if (handleProcessCodeRef.current) {
            handleProcessCodeRef.current(code);
          }
        }
      } else if (e.key.length === 1) {
        barcodeBufferRef.current += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // ── Continuous QR Scan Loop via Canvas and jsQR ──────────────────────────
  const stopScanner = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const scanLoop = useCallback(() => {
    // If modal overlay or cooldown is active, skip decoding to free CPU
    if (overlayRef.current || cooldownRef.current) {
      animFrameRef.current = requestAnimationFrame(scanLoop);
      return;
    }

    const now = performance.now();
    // Ultra-fast QR sampling (interval 25ms, matching camera frame rate for instant recognition)
    if (now - lastScanTimeRef.current < 25) {
      animFrameRef.current = requestAnimationFrame(scanLoop);
      return;
    }
    lastScanTimeRef.current = now;

    const canvas = canvasRef.current;
    const img = mjpegImgRef.current;
    const video = videoRef.current;

    let source = null;
    let srcW = 0;
    let srcH = 0;

    if (img && img.naturalWidth > 0 && img.style.display !== 'none') {
      source = img;
      srcW = img.naturalWidth;
      srcH = img.naturalHeight;
    } else if (video && video.readyState >= 2 && video.style.display !== 'none') {
      source = video;
      srcW = video.videoWidth || 640;
      srcH = video.videoHeight || 480;
    }

    if (source && canvas && srcW > 0 && srcH > 0) {
      let qrFoundThisFrame = false;

      // 1. PRIORITY 1: QR decoding FIRST (active in 'hybrid' and 'qr' modes)
      if (scanModeRef.current !== 'facepass') {
        const SCAN_W = 480;
        const SCAN_H = Math.max(1, Math.round((srcH / srcW) * SCAN_W));

        if (canvas.width !== SCAN_W) canvas.width = SCAN_W;
        if (canvas.height !== SCAN_H) canvas.height = SCAN_H;

        if (!scanCtxRef.current) {
          scanCtxRef.current = canvas.getContext('2d', { willReadFrequently: true });
        }
        const ctx = scanCtxRef.current;
        if (ctx) {
          ctx.drawImage(source, 0, 0, SCAN_W, SCAN_H);
          try {
            scanFrameCountRef.current++;
            const tryMirrored = scanFrameCountRef.current % 4 === 0;
            const needed = SCAN_W * SCAN_H * 4;
            if (tryMirrored && (!qrMirrorScratchRef.current || qrMirrorScratchRef.current.length !== needed)) {
              qrMirrorScratchRef.current = new Uint8ClampedArray(needed);
            }
            const imageData = ctx.getImageData(0, 0, SCAN_W, SCAN_H);
            const qrRes = decodeQrFromRgba(imageData.data, SCAN_W, SCAN_H, {
              attemptBoth: scanFrameCountRef.current % 3 === 0,
              tryMirrored,
              mirrorScratch: tryMirrored ? qrMirrorScratchRef.current : null,
            });
            if (qrRes.found && qrRes.rawValue && handleProcessCodeRef.current) {
              qrFoundThisFrame = true;
              qrLockUntilRef.current = performance.now() + 1400;
              faceTrackerRef.current.reset();
              setAlertMsg(null);
              if (faceHudCanvasRef.current) {
                const hctx = faceHudCanvasRef.current.getContext('2d');
                hctx?.clearRect(0, 0, faceHudCanvasRef.current.width, faceHudCanvasRef.current.height);
              }
              handleProcessCodeRef.current(qrRes.rawValue);
            }
          } catch (_) { /* ignore frame dropped */ }
        }
      }

      // 2. PRIORITY 2: Facepass AI fallback ONLY when NO QR is in frame & outside QR lockout window
      const canRunKioskFace = shouldRunFacepassFallback({
        enableFace: scanModeRef.current === 'facepass' || scanModeRef.current === 'hybrid',
        qrFound: qrFoundThisFrame,
        nowMs: now,
        qrLockUntilMs: qrLockUntilRef.current,
        candidateCount: bridgeAvailRef.current ? 1 : faceCandidatesRef.current.length,
      });

      if (
        canRunKioskFace &&
        !faceBusyRef.current &&
        now - lastFaceTickRef.current >= 140
      ) {
        lastFaceTickRef.current = now;
        faceBusyRef.current = true;
        (async () => {
          try {
            if (!faceCapCanvasRef.current) {
              faceCapCanvasRef.current = document.createElement('canvas');
            }
            const fCanvas = faceCapCanvasRef.current;
            if (fCanvas.width !== srcW || fCanvas.height !== srcH) {
              fCanvas.width = srcW;
              fCanvas.height = srcH;
            }
            const fCtx = fCanvas.getContext('2d', { willReadFrequently: true });
            fCtx.drawImage(source, 0, 0, srcW, srcH);

            let hudTracks = [];
            if (bridgeAvailRef.current) {
              const b64 = fCanvas.toDataURL('image/jpeg', 0.8);
              const res = await analyzeFrameViaBridge({
                imageBase64: b64,
                contextType: 'kiosk',
              });
              if (res?.ok) {
                hudTracks = (res.faces || []).map((f, idx) => ({
                  id: `KBR_${idx}`,
                  bbox: f.bbox,
                  status: f.status,
                  wearingMask: f.wearing_mask,
                  label:
                    f.status === 'VERIFIED' && f.match
                      ? `${f.match.fullName}${f.wearing_mask ? ' [Khẩu trang]' : ''}`
                      : f.status === 'SPOOF'
                        ? `CHẶN GIAN LẬN: ${f.spoof_reason || 'Giả mạo'}`
                        : f.status === 'QUALITY_WAIT'
                          ? 'Giữ yên khuôn mặt'
                          : 'Chưa nhận diện',
                  match: f.match,
                  distance: f.distance,
                }));
              }
            } else {
              const frameRgba = fCtx.getImageData(0, 0, srcW, srcH).data;
              const dets = await detectFacesFromRgba(frameRgba, srcW, srcH, {
                maxFaces: 4,
                allowMaskedFaces: true,
              });
              const assigned = faceTrackerRef.current.updateDetections(dets, Date.now());
              const evals = [];
              for (const { track, detection } of assigned) {
                const crop = extractCropRgba(frameRgba, srcW, srcH, detection.bbox);
                const quality = evaluateFaceQuality(crop.data, crop.width, crop.height, detection.landmarks);
                const spoof = evaluateAntiSpoof({
                  frameRgba,
                  frameW: srcW,
                  frameH: srcH,
                  bbox: detection.bbox,
                  cropRgba: crop.data,
                  cropW: crop.width,
                  cropH: crop.height,
                });
                const aligned = alignAndCropFace112(frameRgba, srcW, srcH, detection.landmarks);
                const maskInfo = aligned
                  ? detectMaskOnCrop(aligned, 112, 112)
                  : detectMaskOnCrop(crop.data, crop.width, crop.height);
                let match = { matched: false, candidate: null, bestDistance: 2.0 };
                if (!spoof.isSpoof && quality.ok && aligned && faceCandidatesRef.current.length > 0) {
                  const emb = await extractSFaceEmbeddingFromAligned112(aligned);
                  if (emb) match = matchEmbeddingAgainstCandidates(emb, faceCandidatesRef.current);
                }
                evals.push({
                  track,
                  quality,
                  spoof,
                  match,
                  wearingMask: maskInfo.hasMask || detection.maskBoosted,
                });
              }
              const { tracks, newlyVerified } = faceTrackerRef.current.resolveFrameDecisions(evals, Date.now());
              hudTracks = tracks.map((t) => ({
                bbox: t.bbox,
                status: t.status,
                label: `${t.statusLabel}${t.wearingMask ? ' [Khẩu trang]' : ''}`,
              }));
              if (performance.now() < qrLockUntilRef.current) return;
              for (const nv of newlyVerified) {
                const thumbCanvas = document.createElement('canvas');
                thumbCanvas.width = 160;
                thumbCanvas.height = 160;
                const trk = tracks.find((t) => t.id === nv.trackId);
                let thumb = null;
                if (trk) {
                  const [bx, by, bw, bh] = trk.bbox;
                  thumbCanvas.getContext('2d').drawImage(fCanvas, bx, by, bw, bh, 0, 0, 160, 160);
                  thumb = thumbCanvas.toDataURL('image/jpeg', 0.8);
                }
                logFacepassAudit({
                  contextType: 'kiosk',
                  matchedSubjectId: nv.candidate.subjectId,
                  matchedCode: nv.candidate.code,
                  decision: 'VERIFIED',
                  cosineDistance: nv.distance,
                });
                handleProcessCodeRef.current?.(nv.candidate.code, {
                  facePhotoData: thumb,
                  noteOverride: 'Điểm danh Kiosk Facepass AI',
                });
              }
            }

            if (performance.now() < qrLockUntilRef.current) return;

            // Handle Bridge verified faces
            if (bridgeAvailRef.current) {
              for (const ht of hudTracks) {
                if (ht.status === 'VERIFIED' && ht.match?.code) {
                  const nowMs = Date.now();
                  const key = `BR:${ht.match.code}`;
                  const prev = faceTrackerRef.current.subjectCooldowns.get(key) || 0;
                  if (nowMs - prev >= 4500) {
                    faceTrackerRef.current.subjectCooldowns.set(key, nowMs);
                    handleProcessCodeRef.current?.(ht.match.code, {
                      noteOverride: 'Điểm danh Kiosk Facepass Bridge',
                    });
                  }
                }
              }
            }

            const spoofHit = hudTracks.find((h) => h.status === 'SPOOF');
            if (spoofHit) {
              setAlertMsg({ type: 'error', text: spoofHit.label });
            }

            // Render Kiosk Facepass HUD boxes
            const hud = faceHudCanvasRef.current;
            if (hud) {
              const rect = hud.getBoundingClientRect();
              const dw = Math.max(1, Math.round(rect.width || srcW));
              const dh = Math.max(1, Math.round(rect.height || srcH));
              if (hud.width !== dw || hud.height !== dh) {
                hud.width = dw;
                hud.height = dh;
              }
              const hctx = hud.getContext('2d');
              hctx.clearRect(0, 0, dw, dh);
              const sc = Math.max(dw / srcW, dh / srcH);
              const ox = (dw - srcW * sc) / 2;
              const oy = (dh - srcH * sc) / 2;
              for (const trk of hudTracks) {
                const [bx, by, bw, bh] = trk.bbox;
                const x = bx * sc + ox;
                const y = by * sc + oy;
                const w = bw * sc;
                const h = bh * sc;
                const col =
                  trk.status === 'VERIFIED'
                    ? '#10b981'
                    : trk.status === 'SPOOF'
                      ? '#ef4444'
                      : trk.status === 'QUALITY_WAIT'
                        ? '#f59e0b'
                        : '#60a5fa';
                hctx.strokeStyle = col;
                hctx.lineWidth = 3;
                hctx.strokeRect(x, y, w, h);
                hctx.font = '700 12px Inter, sans-serif';
                const tw = hctx.measureText(trk.label).width;
                hctx.fillStyle = 'rgba(7, 11, 20, 0.86)';
                hctx.fillRect(Math.max(4, x), Math.max(4, y - 24), Math.min(dw - 8, tw + 14), 22);
                hctx.fillStyle = '#f8fafc';
                hctx.fillText(trk.label, Math.max(10, x + 6), Math.max(19, y - 9));
              }
            }
          } catch (_faceErr) {
            // Non-blocking frame error
          } finally {
            faceBusyRef.current = false;
          }
        })();
      }
    }
    animFrameRef.current = requestAnimationFrame(scanLoop);
  }, []);

  // ── Start Camera Stream (Native MJPEG or WebRTC) ──────────────────────────
  const startScanner = useCallback(async () => {
    try {
      setCameraError(null);
      stopScanner();

      // 1. Probe local native MJPEG streamer first (port 5001)
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 800);
        const res = await fetch('http://127.0.0.1:5001/health', { signal: controller.signal }).catch(() => null);
        clearTimeout(timeoutId);
        if (res && res.ok) {
          console.log('[Kiosk] Connected to local native libcamera MJPEG stream.');
          setUseNativeMjpeg(true);
          setCameraActive(true);
          if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
          animFrameRef.current = requestAnimationFrame(scanLoop);
          return;
        }
      } catch (_) {
        // Fallback to WebRTC
      }

      setUseNativeMjpeg(false);

      // 2. Smart RGB WebRTC Camera Selection (bypasses Windows Phone Link `Ween` & IR sensors)
      const preferredDevId = cameraList[cameraIndex]?.deviceId || null;
      const { stream, activeDeviceId, devices } = await openPreferredRgbCamera({
        preferredDeviceId: preferredDevId,
        width: 640,
        height: 480,
        facingMode: 'user',
      });
      setCameraList(devices || []);
      if (activeDeviceId) savePreferredCameraId(activeDeviceId);

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(e => {
          if (e.name !== 'AbortError') throw e;
        });
        setCameraActive(true);
        if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = requestAnimationFrame(scanLoop);
      }
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('Kiosk camera start failed:', err);
      setCameraError(err.name ? `${err.name}: ${err.message}` : (err.message || 'Không thể mở camera. Vui lòng thử lại.'));
      setCameraActive(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraIndex, scanLoop, stopScanner]);

  const handleNextCamera = () => {
    if (useNativeMjpeg) {
      // Toggle to WebRTC or retry
      setUseNativeMjpeg(false);
      startScanner();
    } else if (cameraList.length > 1) {
      setCameraIndex(i => (i + 1) % cameraList.length);
    } else {
      startScanner();
    }
  };

  useEffect(() => {
    let mounted = true;
    const t = setTimeout(() => {
      if (mounted) startScanner();
    }, 300);
    return () => {
      mounted = false;
      clearTimeout(t);
      stopScanner();
    };
  }, [cameraIndex, startScanner, stopScanner]);

  // ── Touch Numpad Handlers ───────────────────────────────────────────────
  const handleNumpadPress = (val) => {
    if (val === 'CLEAR') {
      setManualCode('');
    } else if (val === 'BACK') {
      setManualCode(c => c.slice(0, -1));
    } else if (val === 'SUBMIT') {
      if (manualCode.trim()) {
        handleProcessCode(manualCode.trim());
      }
    } else {
      if (manualCode.length < 15) {
        setManualCode(c => c + val);
      }
    }
  };

  const totalMembersCount = members.filter(m => m.status !== 'inactive' && !isTeacherMember(m)).length;
  const attendanceRate = totalMembersCount > 0 ? Math.round((attendanceCount / totalMembersCount) * 100) : 0;

  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        background: '#070b14',
        color: '#ffffff',
        fontFamily: 'Inter, system-ui, sans-serif',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      {/* ── TOP HEADER BAR (Height ~64px) ─────────────────────────── */}
      <header
        style={{
          height: 64,
          background: '#0d1424',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          padding: '0 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexShrink: 0,
        }}
      >
        {/* Brand & Mode */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <img
            src={logoImg}
            alt="NITEK Logo"
            style={{ width: 38, height: 38, borderRadius: '50%', objectFit: 'cover', border: '1px solid rgba(255,255,255,0.2)' }}
          />
          <div>
            <div style={{ fontSize: 16, fontWeight: 900, letterSpacing: -0.5, color: '#ffffff' }}>
              NITEK CHECKIN
            </div>
            <div style={{ fontSize: 11, color: '#4f9cf9', fontWeight: 600 }}>
              Kiosk reTerminal DM
            </div>
          </div>
        </div>

        {/* Active Session Info */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {activeSession ? (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: 'rgba(16,185,129,0.12)',
              border: '1px solid rgba(16,185,129,0.3)',
              padding: '6px 14px',
              borderRadius: 20,
              fontSize: 13,
              fontWeight: 700,
              color: '#10b981',
            }}>
              <IconCalendar size={14} color="#10b981" />
              <span>{activeSession.title}</span>
              {activeSession.start_time && (
                <span style={{ color: 'rgba(255,255,255,0.7)', fontWeight: 500 }}>
                  ({activeSession.start_time})
                </span>
              )}
            </div>
          ) : (
            <div style={{
              background: 'rgba(245,158,11,0.12)',
              border: '1px solid rgba(245,158,11,0.3)',
              padding: '6px 14px',
              borderRadius: 20,
              fontSize: 12,
              fontWeight: 700,
              color: '#f59e0b',
            }}>
              Chưa kích hoạt buổi sinh hoạt
            </div>
          )}
        </div>

        {/* Live Clock & Exit Lock Button */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          {/* Clock */}
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 18, fontWeight: 800, color: '#ffffff', letterSpacing: 0.5, fontVariantNumeric: 'tabular-nums' }}>
              {currentTime.toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', fontWeight: 500 }}>
              {currentTime.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', weekday: 'short', day: '2-digit', month: '2-digit' })}
            </div>
          </div>

          {/* Admin Exit Pin Button */}
          <button
            type="button"
            onClick={() => setShowPinModal(true)}
            title="Thoát chế độ Kiosk (Yêu cầu mã PIN)"
            style={{
              width: 42,
              height: 42,
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.12)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <IconLock size={18} />
          </button>
        </div>
      </header>

      {/* ── MAIN 2-COLUMN VIEWPORT (1280x736 remaining) ──────────── */}
      <div
        style={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: '1.15fr 1fr',
          gap: 16,
          padding: 16,
          overflow: 'hidden',
        }}
      >
        {/* ── LEFT COLUMN: CAMERA QR SCANNER (55% width) ─────────── */}
        <div
          style={{
            background: '#0d1424',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 24,
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {/* Viewfinder Box */}
          <div
            style={{
              flex: 1,
              position: 'relative',
              background: '#000000',
              borderRadius: 18,
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '2px solid rgba(79,156,249,0.3)',
            }}
          >
            {/* Native MJPEG Stream (for Raspberry Pi / reTerminal DM) */}
            <img
              ref={mjpegImgRef}
              src={useNativeMjpeg ? "http://127.0.0.1:5001/stream.mjpg" : undefined}
              alt="Live Scanner Stream"
              crossOrigin="anonymous"
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                display: (useNativeMjpeg && cameraActive) ? 'block' : 'none',
              }}
              onLoad={() => setCameraActive(true)}
              onError={() => {
                if (useNativeMjpeg) {
                  console.warn('MJPEG stream unreachable, falling back to WebRTC');
                  setUseNativeMjpeg(false);
                  startScanner();
                }
              }}
            />

            {/* WebRTC Video Element (Fallback for Desktop/Laptop/Cloud) */}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                display: (!useNativeMjpeg && cameraActive) ? 'block' : 'none',
              }}
            />
            <canvas ref={canvasRef} style={{ display: 'none' }} />
            <canvas
              ref={faceHudCanvasRef}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                pointerEvents: 'none',
                zIndex: 3,
              }}
            />

            {/* Touch Mode Switcher inside Kiosk Camera Header */}
            <div
              style={{
                position: 'absolute',
                top: 12,
                left: 12,
                zIndex: 5,
                display: 'flex',
                gap: 6,
                background: 'rgba(7, 11, 20, 0.82)',
                border: '1px solid rgba(255,255,255,0.14)',
                borderRadius: 18,
                padding: 4,
              }}
            >
              {[
                { id: 'hybrid', label: 'Ưu tiên QR + Mặt', icon: IconUsers },
                { id: 'qr', label: 'Chỉ QR', icon: IconScanner },
                { id: 'facepass', label: 'Chỉ Mặt', icon: IconScanFace },
              ].map((mOpt) => {
                const MIcon = mOpt.icon;
                const active = scanMode === mOpt.id;
                return (
                  <button
                    key={mOpt.id}
                    id={`btn-kiosk-mode-${mOpt.id}`}
                    type="button"
                    onClick={() => setScanMode(mOpt.id)}
                    style={{
                      background: active ? '#3b82f6' : 'transparent',
                      border: 'none',
                      color: active ? '#ffffff' : 'rgba(255,255,255,0.75)',
                      padding: '5px 10px',
                      borderRadius: 14,
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <MIcon size={13} /> {mOpt.label}
                  </button>
                );
              })}
            </div>

            {/* Target Reticle Overlay (only in QR / Hybrid mode) */}
            {scanMode !== 'facepass' && (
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
                  width: 240,
                  height: 240,
                  border: '2px dashed rgba(79,156,249,0.6)',
                  borderRadius: 20,
                  boxShadow: '0 0 20px rgba(79,156,249,0.2)',
                  position: 'relative',
                }}
              >
                {/* Laser Sweep Line */}
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    height: 2,
                    background: 'linear-gradient(90deg, transparent, #4f9cf9, transparent)',
                    boxShadow: '0 0 8px #4f9cf9',
                    animation: 'pulse 1.5s infinite ease-in-out',
                  }}
                />
              </div>
            </div>
            )}

            {/* Error or Retry Overlay */}
            {!cameraActive && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: 'rgba(7,11,20,0.85)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 20,
                  textAlign: 'center',
                  zIndex: 4,
                }}
              >
                <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'rgba(239,68,68,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
                  <IconAlertTriangle size={32} color="#ef4444" />
                </div>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#fff', marginBottom: 6 }}>
                  {cameraError ? 'Không thể mở Camera' : 'Đang kết nối camera...'}
                </div>
                <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.6)', maxWidth: 300, marginBottom: 16 }}>
                  {cameraError || 'Đang tìm kiếm thiết bị camera tích hợp / USB...'}
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => startScanner()}
                    className="btn btn-primary btn-sm"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  >
                    <IconRefresh size={15} /> Thử Lại
                  </button>
                  {cameraList.length > 1 && (
                    <button
                      type="button"
                      onClick={handleNextCamera}
                      className="btn btn-secondary btn-sm"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                    >
                      Đổi Camera ({cameraIndex + 1}/{cameraList.length})
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Camera Switch / Cycle Button */}
            {cameraActive && (
              <button
                type="button"
                onClick={handleNextCamera}
                title={cameraList.length > 1 ? `Đổi camera (${cameraIndex + 1}/${cameraList.length})` : 'Khởi động lại camera'}
                style={{
                  position: 'absolute',
                  top: 12,
                  right: 12,
                  background: 'rgba(0,0,0,0.7)',
                  border: '1px solid rgba(255,255,255,0.2)',
                  color: '#fff',
                  padding: '6px 12px',
                  borderRadius: 20,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  zIndex: 5,
                }}
              >
                <IconRefresh size={14} />
                {cameraList.length > 1 ? `Cam ${cameraIndex + 1}/${cameraList.length}` : 'Lật cam'}
              </button>
            )}
          </div>

          {/* Scanner Instructions & Alert Banner */}
          <div style={{ marginTop: 12 }}>
            {alertMsg ? (
              <div
                style={{
                  padding: '10px 16px',
                  borderRadius: 14,
                  background: alertMsg.type === 'error' ? 'rgba(239,68,68,0.15)' : 'rgba(245,158,11,0.15)',
                  border: `1px solid ${alertMsg.type === 'error' ? '#ef4444' : '#f59e0b'}`,
                  color: alertMsg.type === 'error' ? '#fca5a5' : '#fcd34d',
                  fontSize: 14,
                  fontWeight: 700,
                  textAlign: 'center',
                }}
              >
                {alertMsg.text}
              </div>
            ) : (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  fontSize: 14,
                  fontWeight: 700,
                  color: '#4f9cf9',
                  background: 'rgba(79,156,249,0.08)',
                  padding: '10px 16px',
                  borderRadius: 14,
                  border: '1px solid rgba(79,156,249,0.2)',
                }}
              >
                {scanMode === 'qr' ? (
                  <IconScanner size={18} color="#4f9cf9" />
                ) : (
                  <IconScanFace size={18} color="#4f9cf9" />
                )}
                <span>
                  {scanMode === 'facepass'
                    ? `Nhìn thẳng vào camera để điểm danh Facepass (${faceCandidates.length} hồ sơ)`
                    : scanMode === 'hybrid'
                      ? `Quét mã QR hoặc nhìn camera Facepass để điểm danh (${faceCandidates.length} hồ sơ)`
                      : 'Hướng mã QR vào camera để điểm danh tự động'}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* ── RIGHT COLUMN: TOUCH NUMPAD & RECENT FEED (45% width) ─ */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            overflow: 'hidden',
          }}
        >
          {/* Quick Stats Pill */}
          <div
            style={{
              background: '#0d1424',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 20,
              padding: '12px 18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ width: 34, height: 34, borderRadius: '50%', background: 'rgba(16,185,129,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <IconCheckCircle size={18} color="#10b981" />
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)', fontWeight: 600 }}>ĐÃ ĐIỂM DANH</div>
                <div style={{ fontSize: 18, fontWeight: 900, color: '#10b981' }}>
                  {attendanceCount} / {totalMembersCount} ({attendanceRate}%)
                </div>
              </div>
            </div>

            {/* Quick Session Picker */}
            {sessions.length > 1 && (
              <select
                value={activeSession?.id || ''}
                onChange={e => openSession(e.target.value)}
                style={{
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.15)',
                  color: '#fff',
                  borderRadius: 12,
                  padding: '6px 10px',
                  fontSize: 12,
                  fontWeight: 600,
                  maxWidth: 160,
                }}
              >
                {sessions.map(s => (
                  <option key={s.id} value={s.id} style={{ background: '#0d1424', color: '#fff' }}>
                    {s.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Touch Numpad for Manual Code Input */}
          <div
            style={{
              background: '#0d1424',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 20,
              padding: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            {/* Input Display */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                background: '#070b14',
                border: '1px solid rgba(79,156,249,0.3)',
                borderRadius: 14,
                padding: '8px 14px',
                gap: 8,
              }}
            >
              <span style={{ fontSize: 13, fontWeight: 700, color: '#4f9cf9' }}>MÃ:</span>
              <input
                type="text"
                value={manualCode}
                onChange={e => setManualCode(e.target.value.toUpperCase())}
                placeholder="VD: CLB-001 hoặc số thẻ..."
                style={{
                  flex: 1,
                  background: 'transparent',
                  border: 'none',
                  outline: 'none',
                  color: '#fff',
                  fontSize: 16,
                  fontWeight: 800,
                  letterSpacing: 1,
                }}
              />
              {manualCode && (
                <button
                  type="button"
                  onClick={() => setManualCode('')}
                  style={{ background: 'transparent', border: 'none', color: 'rgba(255,255,255,0.4)', cursor: 'pointer' }}
                >
                  <IconX size={16} />
                </button>
              )}
            </div>

            {/* Touch Keypad Grid */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: 6,
              }}
            >
              {['1', '2', '3', 'CLB-'].map(k => (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleNumpadPress(k)}
                  style={{
                    height: 44,
                    borderRadius: 12,
                    background: k === 'CLB-' ? 'rgba(79,156,249,0.15)' : 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    color: k === 'CLB-' ? '#4f9cf9' : '#fff',
                    fontSize: k === 'CLB-' ? 13 : 18,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {k}
                </button>
              ))}
              {['4', '5', '6', 'CLEAR'].map(k => (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleNumpadPress(k)}
                  style={{
                    height: 44,
                    borderRadius: 12,
                    background: k === 'CLEAR' ? 'rgba(239,68,68,0.12)' : 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    color: k === 'CLEAR' ? '#ef4444' : '#fff',
                    fontSize: k === 'CLEAR' ? 12 : 18,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {k === 'CLEAR' ? 'XÓA' : k}
                </button>
              ))}
              {['7', '8', '9', 'BACK'].map(k => (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleNumpadPress(k)}
                  style={{
                    height: 44,
                    borderRadius: 12,
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    color: '#fff',
                    fontSize: k === 'BACK' ? 16 : 18,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {k === 'BACK' ? '⌫' : k}
                </button>
              ))}
              {['0', '-', '.', 'SUBMIT'].map(k => (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleNumpadPress(k)}
                  style={{
                    height: 44,
                    borderRadius: 12,
                    background: k === 'SUBMIT'
                      ? 'linear-gradient(135deg, #10b981, #059669)'
                      : 'rgba(255,255,255,0.06)',
                    border: k === 'SUBMIT' ? 'none' : '1px solid rgba(255,255,255,0.1)',
                    color: '#fff',
                    fontSize: k === 'SUBMIT' ? 13 : 18,
                    fontWeight: 800,
                    cursor: 'pointer',
                    boxShadow: k === 'SUBMIT' ? '0 2px 12px rgba(16,185,129,0.3)' : 'none',
                  }}
                >
                  {k === 'SUBMIT' ? '✓ NHẬP' : k}
                </button>
              ))}
            </div>
          </div>

          {/* Recent Checked-in List */}
          <div
            style={{
              flex: 1,
              background: '#0d1424',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 20,
              padding: '10px 14px',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase', marginBottom: 6 }}>
              Vừa Điểm Danh Gần Đây
            </div>
            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {recentAttendees.length === 0 ? (
                <div style={{ textAlign: 'center', color: 'rgba(255,255,255,0.3)', fontSize: 12, padding: '16px 0' }}>
                  Chưa có thành viên điểm danh trong buổi này
                </div>
              ) : (
                recentAttendees.map(rec => (
                  <div
                    key={rec.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: 'rgba(255,255,255,0.03)',
                      padding: '6px 10px',
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={{ width: 6, height: 6, borderRadius: '50%', background: rec.status === 'on_time' ? '#10b981' : '#f59e0b' }} />
                      <strong style={{ color: '#fff' }}>{rec.name}</strong>
                      <span style={{ color: 'rgba(255,255,255,0.5)' }}>({rec.code})</span>
                    </div>
                    <div style={{ color: 'rgba(255,255,255,0.6)', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                      {rec.time}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── CELEBRATORY WELCOME POPUP ──────────────────────────────── */}
      <KioskWelcomeOverlay overlay={overlay} onClose={() => setOverlay(null)} />

      {/* ── ADMIN PIN UNLOCK MODAL ─────────────────────────────────── */}
      <AdminPinModal
        isOpen={showPinModal}
        onClose={() => setShowPinModal(false)}
        onUnlock={() => {
          setShowPinModal(false);
          onExitKiosk();
        }}
      />
    </div>
  );
}
