import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { QRCodeSVG } from 'qrcode.react';
import { supabase } from '../lib/supabaseClient';
import { useEvents, isEventArchived, getEventStatusInfo, parseFlexibleDate } from '../contexts/EventContext';
import { useClub, calculateMemberDiligenceScore, isTeacherMember, getMemberGenTag, getAbsenceDeadline, isAbsenceDeadlinePassed } from '../contexts/ClubContext';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { attachSpotlight } from '../lib/transitions';
import EventStoryModal from './EventStoryModal';
import DefaultViewSettingsModal from './DefaultViewSettingsModal';
import LiveWelcomeOverlay from './LiveWelcomeOverlay';
import EventCountdownClock from './common/EventCountdownClock';
import NitekClubLanding from './public/NitekClubLanding';
import {
  IconTicket,
  IconBuilding,
  IconCalendar,
  IconClock,
  IconMapPin,
  IconUsers,
  IconSchool,
  IconDownload,
  IconCrown,
  IconMail,
  IconAlertTriangle,
  IconLock,
  IconX,
  IconCamera,
  IconSparkles,
  IconSettings,
} from './common/CustomIcons';

function formatTime(ts) {
  if (!ts) return '';
  const d = parseFlexibleDate(ts);
  if (!d) return String(ts);
  return d.toLocaleString('vi-VN', {
    hour: '2-digit', minute: '2-digit',
    day: '2-digit', month: '2-digit', year: 'numeric',
  });
}

// ─── QR Popup for Public Member View ──────────────────────────────────────
function PublicMemberQRPopup({ member, onClose }) {
  const cardRef = useRef(null);

  useEffect(() => {
    if (cardRef.current) {
      return attachSpotlight(cardRef.current);
    }
  }, [member]);

  if (!member) return null;
  const genTag = getMemberGenTag(member);

  const downloadQR = () => {
    const svg = document.getElementById(`qr-public-popup-${member.id}`);
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 384;
    const ctx = canvas.getContext('2d');
    const img = new Image();
    img.onload = () => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 320, 384);
      ctx.drawImage(img, 35, 20, 250, 250);
      ctx.fillStyle = '#1a1a2e';
      ctx.font = 'bold 16px Inter,sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(member.full_name, 160, 298);
      ctx.font = '13px Inter,sans-serif';
      ctx.fillStyle = '#4f9cf9';
      const subParts = [
        member.member_code ? `Mã: ${member.member_code}` : null,
        genTag || null,
        member.class_name ? `Lớp: ${member.class_name}` : null,
      ].filter(Boolean);
      ctx.fillText(subParts.length > 0 ? subParts.join(' • ') : 'Thành viên CLB', 160, 324);
      ctx.font = '11px Inter,sans-serif';
      ctx.fillStyle = '#888888';
      ctx.fillText('Mã QR Điểm Danh Cá Nhân — CLB NITEK', 160, 350);
      const a = document.createElement('a');
      a.download = `QR_DiemDanh_${member.member_code || ''}_${member.full_name}.png`;
      a.href = canvas.toDataURL('image/png');
      a.click();
    };
    img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgData)));
  };

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 9000,
        background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24,
      }}
      onClick={onClose}
    >
      <div
        ref={cardRef}
        className="spotlight-card liquid-glass"
        onClick={e => e.stopPropagation()}
        style={{
          borderRadius: 'var(--radius-xl)', padding: 32, textAlign: 'center',
          maxWidth: 360, width: '100%',
        }}
      >
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 16, textTransform: 'uppercase', letterSpacing: 1 }}>
          Mã QR Điểm Danh Cá Nhân
        </div>

        <div style={{ background: '#fff', padding: 16, borderRadius: 'var(--radius-md)', display: 'inline-block', marginBottom: 20, boxShadow: '0 8px 24px rgba(0,0,0,0.15)' }}>
          <QRCodeSVG
            id={`qr-public-popup-${member.id}`}
            value={member.member_code}
            size={200}
            level="H"
            includeMargin
          />
        </div>

        <div style={{ fontWeight: 700, fontSize: 18, color: 'var(--text-primary)', marginBottom: 8 }}>
          {member.full_name}
        </div>
        
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 20 }}>
          <span className="ticket-code" style={{ fontSize: 12 }}>{member.member_code}</span>
          {genTag && (
            <span style={{
              background: genTag === 'GEN II' ? 'rgba(16,185,129,0.16)' : 'rgba(59,130,246,0.16)',
              color: genTag === 'GEN II' ? '#10b981' : '#3b82f6',
              border: `1px solid ${genTag === 'GEN II' ? 'rgba(16,185,129,0.4)' : 'rgba(59,130,246,0.35)'}`,
              padding: '3px 10px', borderRadius: 12, fontSize: 11, fontWeight: 800,
              letterSpacing: '0.04em',
            }}>
              {genTag}
            </span>
          )}
          {member.class_name && (
            <span style={{
              background: 'rgba(79,156,249,0.15)', color: 'var(--accent-primary)',
              padding: '3px 10px', borderRadius: 12, fontSize: 12, fontWeight: 700,
              border: '1px solid rgba(79,156,249,0.3)',
              display: 'inline-flex', alignItems: 'center', gap: 5,
            }}>
              <IconSchool size={13} /> Lớp {member.class_name}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          <button
            id="btn-download-public-qr"
            className="btn btn-primary"
            onClick={downloadQR}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <IconDownload size={15} /> Tải Mã QR Về Máy
          </button>
          <button className="btn btn-secondary" onClick={onClose}>Đóng</button>
        </div>
      </div>
    </div>
  );
}

// ─── Absence Request Modal for Public View ────────────────────────────────
function AbsenceRequestModal({ isOpen, onClose, members, sessions, onSubmit }) {
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState(null);

  if (!isOpen) return null;

  // Filter ONLY sessions that are open, scheduled, or upcoming (not closed / not past)
  const now = new Date();
  now.setHours(0, 0, 0, 0);

  const activeOrUpcomingSessions = (sessions || []).filter(s => {
    if (s.status === 'closed') return false;
    if (s.session_date) {
      const d = new Date(s.session_date);
      d.setHours(23, 59, 59, 999);
      if (d < now) return false;
    }
    return true;
  });

  const selectedSession = activeOrUpcomingSessions.find(s => s.id === selectedSessionId);
  const selectedDeadline = selectedSession ? getAbsenceDeadline(selectedSession) : null;
  const isSelectedExpired = selectedSession ? isAbsenceDeadlinePassed(selectedSession) : false;
  const deadlineStr = selectedDeadline
    ? selectedDeadline.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })
    : '';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedMemberId) {
      setMsg({ type: 'error', text: 'Vui lòng chọn thành viên xin vắng' });
      return;
    }
    if (!selectedSessionId) {
      setMsg({ type: 'error', text: 'Vui lòng chọn buổi sinh hoạt cần xin vắng' });
      return;
    }
    if (isSelectedExpired) {
      setMsg({
        type: 'error',
        text: `Buổi sinh hoạt này đã ngưng nhận đơn báo vắng (Hạn chót: ${deadlineStr}). Vui lòng liên hệ Admin.`
      });
      return;
    }

    setLoading(true);
    setMsg(null);
    const { error } = await onSubmit({
      memberId: selectedMemberId,
      sessionId: selectedSessionId,
      reason,
    });
    setLoading(false);

    if (error) {
      setMsg({ type: 'error', text: 'Lỗi gửi đơn: ' + error.message });
    } else {
      setMsg({ type: 'success', text: 'Đã gửi đơn báo vắng thành công! Đơn của bạn đang chờ Admin duyệt.' });
      setTimeout(() => {
        onClose();
        setMsg(null);
        setSelectedMemberId('');
        setSelectedSessionId('');
        setReason('');
      }, 2000);
    }
  };

  if (!isOpen) return null;
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="modal-backdrop modal-overlay"
      onClick={onClose}
      style={{
        position: 'fixed',
        top: 0, left: 0, right: 0, bottom: 0,
        width: '100vw', height: '100vh',
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 99999,
        padding: 16,
      }}
    >
      <div
        className="modal-content"
        onClick={e => e.stopPropagation()}
        style={{
          maxWidth: 480,
          width: '100%',
          background: 'var(--bg-card, #1e293b)',
          border: '1px solid var(--border-color, rgba(255,255,255,0.1))',
          borderRadius: 'var(--radius-lg, 16px)',
          padding: 24,
          boxShadow: '0 20px 50px rgba(0,0,0,0.5)',
          maxHeight: '90vh',
          overflowY: 'auto',
          position: 'relative',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ fontSize: 18, fontWeight: 800, margin: 0, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconMail size={20} color="var(--accent-primary)" />
            Gửi Đơn Báo Vắng Sinh Hoạt
          </h3>
          <button className="btn btn-secondary btn-sm" onClick={onClose} style={{ padding: '6px 10px' }}><IconX size={16} /></button>
        </div>

        {msg && (
          <div className={`alert ${msg.type === 'error' ? 'alert-warning' : 'alert-info'}`} style={{ marginBottom: 16, fontSize: 13 }}>
            {msg.text}
          </div>
        )}

        {activeOrUpcomingSessions.length === 0 && (
          <div className="alert alert-warning" style={{ marginBottom: 16, fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconAlertTriangle size={16} color="#f59e0b" />
            Hiện tại chưa có buổi sinh hoạt nào đang hoặc sắp diễn ra để báo vắng (Các buổi cũ đã kết thúc không thể báo vắng).
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="form-group">
            <label className="form-label" style={{ fontWeight: 700 }}>Chọn thành viên xin vắng *</label>
            <select
              className="form-select"
              value={selectedMemberId}
              onChange={e => setSelectedMemberId(e.target.value)}
              required
            >
              <option value="">-- Chọn thành viên (Tên / Mã TV) --</option>
              {members.filter(m => !isTeacherMember(m)).map(m => {
                const genTag = getMemberGenTag(m);
                return (
                  <option key={m.id} value={m.id}>
                    {m.full_name} ({m.member_code}){genTag ? ` [${genTag}]` : ''} {m.class_name ? `- Lớp ${m.class_name}` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label" style={{ fontWeight: 700 }}>Chọn buổi sinh hoạt vắng *</label>
            <select
              className="form-select"
              value={selectedSessionId}
              onChange={e => setSelectedSessionId(e.target.value)}
              required
              disabled={activeOrUpcomingSessions.length === 0}
            >
              {activeOrUpcomingSessions.length === 0 ? (
                <option value="">-- Không có buổi sinh hoạt đang/sắp diễn ra --</option>
              ) : (
                <>
                  <option value="">-- Chọn buổi sinh hoạt (Đang / Sắp diễn ra) --</option>
                  {activeOrUpcomingSessions.map(s => {
                    const sDeadline = getAbsenceDeadline(s);
                    const sExpired = isAbsenceDeadlinePassed(s);
                    const dText = sDeadline
                      ? sDeadline.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
                      : '';
                    const dateStr = s.session_date ? new Date(s.session_date).toLocaleDateString('vi-VN') : 'Sắp tới';
                    const timeStr = s.start_time || '08:00';
                    return (
                      <option key={s.id} value={s.id}>
                        {s.title} ({dateStr} lúc {timeStr}) {s.is_mandatory === false ? '[Tự nguyện]' : '[Bắt buộc]'} {sExpired ? `[HẠN BÁO VẮNG ĐÃ QUA - ${dText}]` : `(Hạn: ${dText})`}
                      </option>
                    );
                  })}
                </>
              )}
            </select>
          </div>

          {selectedSession && (
            <div className={`alert ${isSelectedExpired ? 'alert-warning' : 'alert-info'}`} style={{ fontSize: 12, marginBottom: 4, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                {isSelectedExpired ? <IconLock size={15} color="#ef4444" /> : <IconClock size={15} color="var(--accent-primary)" />}
                {isSelectedExpired ? 'Đã Quá Thời Hạn Gửi Đơn Báo Vắng' : 'Thời Hạn Nộp Đơn Báo Vắng'}
              </div>
              <div style={{ lineHeight: 1.5 }}>
                <div>• Giờ sinh hoạt: <strong>{selectedSession.start_time || '08:00'}</strong> ({selectedSession.session_date ? new Date(selectedSession.session_date).toLocaleDateString('vi-VN') : '—'})</div>
                <div>
                  • Hạn chót báo vắng: <strong style={{ color: isSelectedExpired ? '#ef4444' : 'var(--accent-primary)' }}>{deadlineStr}</strong>
                  <span style={{ color: 'var(--text-muted)', marginLeft: 4 }}>
                    ({(selectedSession.absence_cutoff_hours ?? 2) === 0 ? 'Báo vắng đến khi buổi sinh hoạt bắt đầu' : `Trước giờ sinh hoạt ${selectedSession.absence_cutoff_hours ?? 2} tiếng`})
                  </span>
                </div>
                {isSelectedExpired && (
                  <div style={{ color: '#ef4444', marginTop: 3 }}>
                    Buổi sinh hoạt này đã ngưng nhận đơn xin báo vắng. Vui lòng liên hệ Admin để được hỗ trợ trực tiếp.
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="form-group">
            <label className="form-label" style={{ fontWeight: 700 }}>Lý do xin vắng</label>
            <textarea
              className="form-input"
              rows={3}
              placeholder="Nhập lý do chi tiết (VD: Bị ốm, Trùng lịch học/thi, Có việc gia đình...)"
              value={reason}
              onChange={e => setReason(e.target.value)}
              disabled={isSelectedExpired}
            />
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
            <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={onClose}>
              Hủy Bỏ
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              disabled={loading || activeOrUpcomingSessions.length === 0 || isSelectedExpired}
            >
              {loading ? <><span className="loading-spinner" /> Đang gửi…</> : isSelectedExpired ? <><IconLock size={15} /> Đã Quá Hạn Báo Vắng</> : <><IconMail size={15} /> Gửi Đơn Xin Vắng</>}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

export default function PublicView({
  isGuest = false,
  isClub = false,
  isPublicEditMode = false,
  onTogglePublicEditMode,
}) {
  const { isGuest: authIsGuest, isAdmin, isReception } = useAuth();
  const effectiveIsGuest = isGuest || authIsGuest;
  const { selectedEventId, selectedEvent, events = [] } = useEvents();
  const { defaultLandingView, webMode } = useSettings();
  const isBasicMode = webMode === 'basic';
  const { members: clubMembers = [], sessions: clubSessions = [], allAttendanceRecords = [], activeSession, submitAbsenceRequest, reviewAbsenceRequest, revokeAbsence } = useClub();

  const safeEvents = (Array.isArray(events) ? events : []).filter(e => !isEventArchived(e));
  const safeClubMembers = Array.isArray(clubMembers) ? clubMembers : [];
  const safeClubSessions = Array.isArray(clubSessions) ? clubSessions : [];

  const [activeSubTab, setActiveSubTab] = useState(() => {
    if (isClub || isBasicMode) return 'club';
    if (defaultLandingView === 'club') return 'club';
    if (defaultLandingView === 'event') {
      const nonArchived = (Array.isArray(events) ? events : []).filter(e => !isEventArchived(e));
      return nonArchived.length === 0 ? 'club' : 'event';
    }
    const nonArchived = (Array.isArray(events) ? events : []).filter(e => !isEventArchived(e));
    return nonArchived.length === 0 ? 'club' : 'event';
  });

  // Automatically adjust if webMode, defaultLandingView or safeEvents changes
  useEffect(() => {
    if (isBasicMode) {
      setActiveSubTab('club');
      return;
    }
    if (defaultLandingView === 'club') {
      setActiveSubTab('club');
    } else if (defaultLandingView === 'event') {
      if (safeEvents.length > 0) {
        setActiveSubTab('event');
      } else {
        setActiveSubTab('club');
      }
    } else {
      // 'auto'
      if (safeEvents.length === 0) {
        setActiveSubTab('club');
      }
    }
  }, [isBasicMode, defaultLandingView, safeEvents.length]);

  useEffect(() => {
    if (isAdmin && isPublicEditMode && activeSubTab !== 'club') {
      setActiveSubTab('club');
    }
  }, [isAdmin, isPublicEditMode, activeSubTab]);

  const [showSettingsModal, setShowSettingsModal] = useState(false);

  const [attendees, setAttendees] = useState([]);
  const [loadingAttendees, setLoadingAttendees] = useState(true);
  const [eventSearch, setEventSearch] = useState('');
  const [eventFilter, setEventFilter] = useState('all'); // 'all' | 'checked_in' | 'pending'
  const [vipCategoryFilter, setVipCategoryFilter] = useState('regular'); // 'regular' | 'vip' | 'all'
  const [qrMember, setQrMember] = useState(null);
  const [storyEvt, setStoryEvt] = useState(null);
  const [showAbsenceModal, setShowAbsenceModal] = useState(false);
  const [welcomingGuests, setWelcomingGuests] = useState([]);
  const [isStageMode, setIsStageMode] = useState(false);
  const channelRef = useRef(null);

  // ── Find Next / Active Event ─────────────
  const nextEvent = selectedEvent || 
    safeEvents.find(e => getEventStatusInfo(e).isOngoing) || 
    safeEvents.find(e => getEventStatusInfo(e).isUpcoming) || 
    safeEvents.find(e => !getEventStatusInfo(e).isCompleted && !getEventStatusInfo(e).isArchived) || 
    safeEvents[0];

  // ── Find Next / Active Club Session ──────
  const nextSession = activeSession || safeClubSessions.find(s => s.status === 'open') || safeClubSessions.find(s => s.status === 'scheduled') || safeClubSessions[0];

  const getSessionDisplayStatus = (session) => {
    if (!session) {
      return {
        label: 'CHƯA CÓ BUỔI SINH HOẠT',
        subLabel: 'Chưa có buổi sinh hoạt',
        isOpen: false,
        isClosed: false,
        isScheduled: false,
        color: '#9ca3af',
        bg: 'rgba(156, 163, 175, 0.15)',
        border: 'rgba(156, 163, 175, 0.3)',
      };
    }
    const now = new Date();
    const sDate = session.session_date ? new Date(session.session_date) : null;
    const isFuture = sDate && !isNaN(sDate.getTime()) && sDate > now;

    if (session.status === 'open') {
      return {
        label: 'ĐANG MỞ ĐIỂM DANH',
        subLabel: 'Đang mở điểm danh trực tiếp',
        isOpen: true,
        isClosed: false,
        isScheduled: false,
        color: '#10b981',
        bg: 'rgba(16, 185, 129, 0.15)',
        border: 'rgba(16, 185, 129, 0.3)',
      };
    }

    if (isFuture) {
      return {
        label: 'BUỔI SINH HOẠT TIẾP THEO',
        subLabel: 'Chưa bắt đầu • Sắp diễn ra',
        isOpen: false,
        isClosed: false,
        isScheduled: true,
        color: '#60a5fa',
        bg: 'rgba(59, 130, 246, 0.15)',
        border: 'rgba(59, 130, 246, 0.3)',
      };
    }

    if (session.status === 'closed') {
      return {
        label: 'ĐÃ KẾT THÚC',
        subLabel: 'Buổi đã kết thúc',
        isOpen: false,
        isClosed: true,
        isScheduled: false,
        color: '#94a3b8',
        bg: 'rgba(148, 163, 184, 0.15)',
        border: 'rgba(148, 163, 184, 0.3)',
      };
    }

    return {
      label: 'BUỔI SINH HOẠT TIẾP THEO',
      subLabel: 'Chưa bắt đầu • Sắp diễn ra',
      isOpen: false,
      isClosed: false,
      isScheduled: true,
      color: '#60a5fa',
      bg: 'rgba(59, 130, 246, 0.15)',
      border: 'rgba(59, 130, 246, 0.3)',
    };
  };

  // ── Fetch Event Attendees ───────────────
  const fetchAttendees = async () => {
    if (safeEvents.length === 0) {
      setAttendees([]);
      setLoadingAttendees(false);
      return;
    }

    let query = supabase
      .from('attendees')
      .select('*, checkin_logs(checked_in_at)')
      .order('created_at', { ascending: true });

    const targetEventId = nextEvent?.id || (selectedEventId !== 'all' ? selectedEventId : null);
    if (targetEventId) {
      query = query.eq('event_id', targetEventId);
    } else {
      const activeIds = safeEvents.map(e => e.id);
      if (activeIds.length === 0) {
        setAttendees([]);
        setLoadingAttendees(false);
        return;
      }
      query = query.in('event_id', activeIds);
    }

    const { data } = await query;
    if (data) setAttendees(data);
    setLoadingAttendees(false);
  };

  useEffect(() => {
    fetchAttendees();

    if (!supabase) return;

    channelRef.current = supabase
      .channel('public-view-realtime-all')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendees' }, (payload) => {
        fetchAttendees();

        // Check if an attendee was checked in
        if (payload.eventType === 'UPDATE' || payload.eventType === 'INSERT') {
          const isNowCheckedIn = payload.new?.status === 'checked_in';
          const wasNotCheckedIn = payload.eventType === 'INSERT' || payload.old?.status !== 'checked_in';

          if (isNowCheckedIn && wasNotCheckedIn && payload.new) {
            const matchingEvt = safeEvents.find(e => e.id === payload.new.event_id) || nextEvent;
            const guestItem = {
              id: payload.new.id,
              name: payload.new.full_name || 'Khách Mời',
              eventName: matchingEvt?.name || (nextEvent?.name || 'Sự Kiện'),
              company: payload.new.company || '',
              is_vip: !!payload.new.is_vip,
              ticket_code: payload.new.ticket_code || '',
              logoUrl: matchingEvt?.logo_url || '',
              wish: matchingEvt?.welcome_wish || '',
              wishVip: matchingEvt?.welcome_wish_vip || '',
              timestamp: Date.now(),
              expiresAt: Date.now() + 60000, // 60 seconds (1 minute)
            };

            setWelcomingGuests(prev => {
              const now = Date.now();
              const filtered = prev.filter(g => g.id !== guestItem.id && g.expiresAt > now);
              return [guestItem, ...filtered].slice(0, 4);
            });
          }
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events' }, fetchAttendees)
      .subscribe();

    return () => {
      if (channelRef.current) supabase.removeChannel(channelRef.current);
    };
  }, [nextEvent?.id, selectedEventId, safeEvents.length]);

  // Event stats
  const checkedInCount = attendees.filter(a => a.status === 'checked_in').length;
  const totalAttendees = attendees.length;
  const regularAttendeesCount = attendees.filter(a => !a.is_vip).length;
  const vipAttendeesCount = attendees.filter(a => a.is_vip).length;
  const pct = totalAttendees > 0 ? Math.round((checkedInCount / totalAttendees) * 100) : 0;

  // Filtered Attendees
  const filteredAttendees = attendees.filter(a => {
    if (vipCategoryFilter === 'regular' && a.is_vip) return false;
    if (vipCategoryFilter === 'vip' && !a.is_vip) return false;
    if (eventFilter === 'checked_in' && a.status !== 'checked_in') return false;
    if (eventFilter === 'pending' && a.status === 'checked_in') return false;
    const q = eventSearch.toLowerCase();
    return !q || a.full_name.toLowerCase().includes(q) || a.ticket_code.toLowerCase().includes(q) || (a.company || '').toLowerCase().includes(q);
  });

  const evtStatus = getEventStatusInfo(nextEvent);

  return (
    <div style={{ paddingBottom: 32 }}>
      {/* ── Sub Navigation Tabs (Shown only in Event Mode with active events) ── */}
      {!isBasicMode && safeEvents.length > 0 && (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 20, flexWrap: 'wrap'
        }}>
          <div className="section-tabs" style={{
            display: 'flex', gap: 8,
            padding: 4, borderRadius: 'var(--radius-lg)', maxWidth: 480, width: '100%',
          }}>
            <button
              id="btn-public-tab-event"
              className={`btn ${activeSubTab === 'event' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ flex: 1, borderRadius: 'var(--radius-md)', padding: '8px 10px', fontSize: 13, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              onClick={() => setActiveSubTab('event')}
            >
              <IconTicket size={15} /> <span className="desktop-only">Sự Kiện & Khách Mời</span><span className="mobile-only">Sự Kiện</span> ({totalAttendees})
              {defaultLandingView === 'event' && (
                <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 6, background: activeSubTab === 'event' ? 'rgba(255,255,255,0.25)' : 'var(--border-color)', marginLeft: 4, fontWeight: 700 }}>
                  Mặc định
                </span>
              )}
            </button>
            <button
              id="btn-public-tab-club"
              className={`btn ${activeSubTab === 'club' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ flex: 1, borderRadius: 'var(--radius-md)', padding: '8px 10px', fontSize: 13, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              onClick={() => setActiveSubTab('club')}
            >
              <IconUsers size={15} /> <span className="desktop-only">CLB NITEK</span><span className="mobile-only">CLB</span> ({safeClubMembers.length})
              {defaultLandingView === 'club' && (
                <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 6, background: activeSubTab === 'club' ? 'rgba(255,255,255,0.25)' : 'var(--border-color)', marginLeft: 4, fontWeight: 700 }}>
                  Mặc định
                </span>
              )}
            </button>
          </div>

          {(isAdmin || isReception) && (
            <button
              id="btn-open-default-view-settings"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowSettingsModal(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 12px',
                fontSize: 12,
                borderRadius: 'var(--radius-md)',
              }}
              title="Cài đặt chế độ web và giao diện mặc định"
            >
              <IconSettings size={14} color="var(--accent-primary)" />
              <span>Chế độ: <strong style={{ color: 'var(--text-primary)' }}>Sự Kiện ({defaultLandingView === 'event' ? 'Ưu tiên Event' : defaultLandingView === 'club' ? 'Ưu tiên CLB' : 'Tự động'})</strong></span>
            </button>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════ */}
      {/* TAB 1: SỰ KIỆN & KHÁCH MỜI (Chỉ hiển thị ở Chế độ Có Sự Kiện)    */}
      {/* ════════════════════════════════════════════════════════════════ */}
      {!isBasicMode && safeEvents.length > 0 && activeSubTab === 'event' && (
        <div>
          {/* Card Buổi/Event tiếp theo */}
          <div className="hero-session-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
                  <span
                    className="badge"
                    style={{
                      fontSize: 11,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      background: evtStatus.bg,
                      color: evtStatus.color,
                      border: `1px solid ${evtStatus.border}`,
                      padding: '3px 10px',
                      borderRadius: 12,
                      fontWeight: 700,
                    }}
                  >
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        backgroundColor: evtStatus.color,
                        display: 'inline-block',
                        ...(evtStatus.isOngoing ? { animation: 'pulse 1.5s infinite', boxShadow: `0 0 8px ${evtStatus.color}` } : {})
                      }}
                    />
                    {evtStatus.badgeLabel}
                  </span>
                  {evtStatus.isOngoing && <span className="realtime-dot" style={{ fontSize: 11 }}>LIVE REALTIME</span>}
                  {evtStatus.isCompleted && (
                    <span style={{ fontSize: 11, color: '#94a3b8', background: 'rgba(148, 163, 184, 0.1)', border: '1px solid rgba(148, 163, 184, 0.25)', padding: '2px 8px', borderRadius: 8, fontWeight: 600 }}>
                      Sự kiện đã kết thúc
                    </span>
                  )}
                  {evtStatus.isUpcoming && (
                    <span style={{ fontSize: 11, color: '#60a5fa', background: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.25)', padding: '2px 8px', borderRadius: 8, fontWeight: 600 }}>
                      Chưa bắt đầu • Sắp diễn ra
                    </span>
                  )}
                </div>

                <h2 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px' }}>
                  {nextEvent ? nextEvent.name : 'Chưa có sự kiện nào'}
                </h2>

                {nextEvent && (
                  <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', fontSize: 13, color: 'var(--text-secondary)', marginTop: 8 }}>
                    {nextEvent.event_date && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <IconCalendar size={14} color="var(--accent-primary)" /> <strong>Thời gian:</strong> {formatTime(nextEvent.event_date)}
                      </span>
                    )}
                    {nextEvent.location && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <IconMapPin size={14} color="var(--accent-primary)" /> <strong>Địa điểm:</strong> {nextEvent.location}
                      </span>
                    )}
                    {nextEvent.event_date && (
                      <EventCountdownClock targetDate={nextEvent.event_date} />
                    )}
                  </div>
                )}
              </div>

              {/* Progress bar info */}
              <div style={{ textAlign: 'right', minWidth: 200 }}>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 4 }}>Tiến độ Check-in</div>
                <div style={{ fontSize: 24, fontWeight: 900, color: 'var(--accent-success)' }}>
                  {checkedInCount} <span style={{ fontSize: 15, color: 'var(--text-secondary)', fontWeight: 400 }}>/ {totalAttendees} đã đến ({pct}%)</span>
                </div>
                <div className="progress-bar-track" style={{ marginTop: 8, height: 8 }}>
                  <div className="progress-bar-fill" style={{ width: `${pct}%` }} />
                </div>
                {nextEvent && (
                  <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    <button
                      id="btn-public-story-image"
                      type="button"
                      className="btn btn-sm"
                      style={{
                        background: 'linear-gradient(135deg, #ec4899, #8b5cf6)',
                        border: 'none',
                        color: '#fff',
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '6px 14px',
                        borderRadius: 20,
                        boxShadow: '0 4px 12px rgba(236,72,153,0.3)',
                        cursor: 'pointer',
                        fontSize: 12,
                      }}
                      onClick={() => setStoryEvt(nextEvent)}
                      title="Xuất ảnh Story 9:16 tổng kết sự kiện để đăng Facebook/Instagram/TikTok"
                    >
                      <IconCamera size={13} /> Xuất Ảnh Story 9:16
                    </button>

                    <button
                      id="btn-public-live-stage"
                      type="button"
                      className="btn btn-sm"
                      style={{
                        background: 'linear-gradient(135deg, #2563eb, #38bdf8)',
                        border: 'none',
                        color: '#fff',
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '6px 14px',
                        borderRadius: 20,
                        boxShadow: '0 4px 12px rgba(37, 99, 235, 0.3)',
                        cursor: 'pointer',
                        fontSize: 12,
                      }}
                      onClick={() => setIsStageMode(true)}
                      title="Mở màn hình chào mừng toàn màn hình để chiếu lên TV/Máy chiếu/Màn hình LED"
                    >
                      <IconSparkles size={13} /> Màn Chiếu Chào Mừng
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Sub-tabs for Khách thường vs Khách VIP */}
          <div className="section-tabs" style={{ marginBottom: 16 }}>
            <button
              id="public-cat-regular"
              type="button"
              className={`section-tab ${vipCategoryFilter === 'regular' ? 'active' : ''}`}
              onClick={() => setVipCategoryFilter('regular')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <IconUsers size={14} /> Khách thường ({regularAttendeesCount})
            </button>
            <button
              id="public-cat-vip"
              type="button"
              className={`section-tab ${vipCategoryFilter === 'vip' ? 'active' : ''}`}
              onClick={() => setVipCategoryFilter('vip')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                borderColor: vipCategoryFilter === 'vip' ? '#f59e0b' : 'transparent',
                color: vipCategoryFilter === 'vip' ? '#fbbf24' : 'var(--text-secondary)',
              }}
            >
              <IconCrown size={14} color="#fbbf24" /> Khách VIP ({vipAttendeesCount})
            </button>
            <button
              id="public-cat-all"
              type="button"
              className={`section-tab ${vipCategoryFilter === 'all' ? 'active' : ''}`}
              onClick={() => setVipCategoryFilter('all')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <IconTicket size={14} /> Tất cả ({totalAttendees})
            </button>
          </div>

          {/* Search + Filter toolbar */}
          <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: 1, maxWidth: 320 }}>
              <input
                id="search-public-guests"
                className="form-input"
                placeholder={isGuest ? "Tìm theo tên khách mời, đơn vị..." : "Tìm theo tên khách mời, mã vé, đơn vị..."}
                value={eventSearch}
                onChange={e => setEventSearch(e.target.value)}
              />
            </div>
            <select
              id="filter-public-guest-status"
              className="form-select"
              value={eventFilter}
              onChange={e => setEventFilter(e.target.value)}
              style={{ width: 'auto' }}
            >
              <option value="all">Tất cả trạng thái ({totalAttendees})</option>
              <option value="checked_in">Đã Check-in ({checkedInCount})</option>
              <option value="pending">Chờ Check-in ({totalAttendees - checkedInCount})</option>
            </select>
          </div>

          {/* Guest list */}
          {loadingAttendees ? (
            <div style={{ textAlign: 'center', padding: 48 }}><span className="loading-spinner" /></div>
          ) : filteredAttendees.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon" style={{ opacity: 0.5 }}><IconTicket size={40} color="var(--accent-primary)" /></div>
              <div className="empty-state-title">Chưa có dữ liệu khách mời</div>
              <div className="empty-state-desc">Thử chọn danh mục Khách Thường / Khách VIP khác</div>
            </div>
          ) : (
            <div className="table-wrapper">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Khách mời</th>
                    <th>Đơn vị / Công ty</th>
                    <th>Trạng thái Check-in</th>
                    <th>Thời gian check-in</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAttendees.map((a, i) => {
                    const isCheckedIn = a.status === 'checked_in';
                    const checkinTime = a.checkin_logs?.[0]?.checked_in_at;

                    return (
                      <tr key={a.id} className={a.is_vip ? 'row-vip' : ''}>
                        <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>{i + 1}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: a.is_vip ? 700 : 600, fontSize: 14, color: a.is_vip ? 'var(--vip-text)' : 'var(--text-primary)' }}>
                              {a.full_name}
                            </span>
                            {a.is_vip && (
                              <span className="badge badge-vip" style={{ fontSize: 10, padding: '2px 8px' }}>
                                <IconCrown size={12} color="currentColor" /> VIP
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                          {a.company ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <IconBuilding size={14} color="var(--text-muted)" /> {a.company}
                            </span>
                          ) : '—'}
                        </td>
                        <td>
                          {isCheckedIn ? (
                            <span className="badge badge-checked-in"><span className="badge-dot" />Đã Check-in</span>
                          ) : (
                            <span className="badge badge-pending"><span className="badge-dot" />Chờ Check-in</span>
                          )}
                        </td>
                        <td style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                          {isCheckedIn && checkinTime ? (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <IconClock size={12} /> {formatTime(checkinTime)}
                              </span>
                          ) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════ */}
      {/* TAB 2: LANDING PAGE CLB NITEK & DANH SÁCH THÀNH VIÊN CLB         */}
      {/* ════════════════════════════════════════════════════════════════ */}
      {(isBasicMode || activeSubTab === 'club' || safeEvents.length === 0) && (
        <NitekClubLanding
          members={safeClubMembers}
          sessions={safeClubSessions}
          allAttendanceRecords={allAttendanceRecords}
          nextSession={nextSession}
          getSessionDisplayStatus={getSessionDisplayStatus}
          calculateMemberDiligenceScore={calculateMemberDiligenceScore}
          isTeacherMember={isTeacherMember}
          effectiveIsGuest={effectiveIsGuest}
          isAdmin={isAdmin}
          isAdminOrReception={isAdmin || isReception}
          isPublicEditMode={Boolean(isAdmin && isPublicEditMode)}
          onTogglePublicEditMode={onTogglePublicEditMode}
          onOpenModeSettings={() => setShowSettingsModal(true)}
          onSelectQrMember={(member) => setQrMember(member)}
          onOpenAbsenceModal={() => setShowAbsenceModal(true)}
          onReviewAbsence={reviewAbsenceRequest}
          onRevokeAbsence={revokeAbsence}
          hasActiveEvents={!isBasicMode && safeEvents.length > 0}
          onSwitchToEvents={() => setActiveSubTab('event')}
        />
      )}

      {/* QR Code Modal for Public View */}
      {qrMember && (
        <PublicMemberQRPopup member={qrMember} onClose={() => setQrMember(null)} />
      )}

      {/* Story 9:16 Marketing Modal */}
      <EventStoryModal
        isOpen={!!storyEvt}
        onClose={() => setStoryEvt(null)}
        event={storyEvt}
      />

      {/* Absence Request Modal */}
      <AbsenceRequestModal
        isOpen={showAbsenceModal}
        onClose={() => setShowAbsenceModal(false)}
        members={safeClubMembers}
        sessions={safeClubSessions}
        onSubmit={submitAbsenceRequest}
      />

      {/* Default View Settings Modal (Admin / Reception) */}
      <DefaultViewSettingsModal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
      />

      {/* Live Check-in Welcome Announcement & Split-Screen Stage Display */}
      <LiveWelcomeOverlay
        welcomingGuests={welcomingGuests}
        onDismissGuest={(guestId) => setWelcomingGuests(prev => prev.filter(g => g.id !== guestId))}
        isStageMode={isStageMode}
        onCloseStageMode={() => setIsStageMode(false)}
        currentEvent={nextEvent}
        totalCheckedIn={checkedInCount}
        totalAttendees={totalAttendees}
        isAdmin={isAdmin}
        onOpenEventSettings={() => setShowEventModal(true)}
      />
    </div>
  );
}
