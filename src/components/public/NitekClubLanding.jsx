import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import logoImg from '../../assets/logo.jpg';
import { searchCertificates } from '../../lib/certificateClient';
import { copyToClipboard } from '../../lib/clipboard';
import {
  IconArrowUpRight,
  IconAward,
  IconCalendar,
  IconCheck,
  IconCheckCircle,
  IconChevronDown,
  IconChevronUp,
  IconClock,
  IconCopy,
  IconCpu,
  IconDot,
  IconFacebook,
  IconFileText,
  IconGithub,
  IconLayers3D,
  IconMail,
  IconMapPin,
  IconMessageSquare,
  IconPin,
  IconQrCode,
  IconRobot,
  IconSchool,
  IconSearch,
  IconSettings,
  IconShieldAlert,
  IconStar,
  IconTrash,
  IconUser,
  IconUsers,
  IconX,
} from '../common/CustomIcons';
import '../../styles/nitek-landing.css';

const FANPAGE_URL = 'https://www.facebook.com/profile.php?id=61587560369032';
const CLUB_EMAIL = 'nitekclub@gmail.com';
const GITHUB_URL = 'https://github.com/winhuy/nitek-checkin-kiosk';

const TECHNICAL_PILLARS = [
  {
    num: '01',
    title: 'Robotics',
    icon: IconRobot,
    description:
      'Lắp ráp và lập trình robot tự hành (VEX IQ Basebot 2.0), ứng dụng cảm biến quang học, cảm biến khoảng cách và thuật toán điều khiển.',
    tags: ['VEX IQ Basebot 2.0', 'Autonomous Nav', 'Optical & Distance'],
  },
  {
    num: '02',
    title: 'IoT & Điện tử ứng dụng',
    icon: IconCpu,
    description:
      'Nghiên cứu, thiết kế mạch và lập trình vi điều khiển (ESP32, Arduino) cho các hệ thống tự động hóa thông minh.',
    tags: ['ESP32 / Arduino', 'Sensor Telemetry', 'Embedded C++'],
  },
  {
    num: '03',
    title: 'Chế tạo số (Digital Fabrication)',
    icon: IconLayers3D,
    description:
      'Thiết kế mô hình 3D, in 3D đa màu, cắt/khắc Laser và gia công CNC để hoàn thiện phần cứng sản phẩm.',
    tags: ['3D CAD', 'Multi-Color 3D Print', 'Laser & CNC'],
  },
];

const FEATURED_PROJECTS = [
  {
    featured: true,
    kicker: 'WORKSHOP STEM • PHÒNG STEM THPT NGUYỄN HUỆ',
    title: 'Workshop STEM "Mở Khóa Tiềm Năng 2026"',
    description:
      'Chuỗi hoạt động trải nghiệm phòng STEM tại THPT Nguyễn Huệ, hướng dẫn học sinh lập trình robot VEX IQ tự hành và trực tiếp khắc laser trên gỗ.',
    specs: [
      { key: 'Nền tảng', value: 'VEX IQ + Laser Cutter' },
      { key: 'Địa điểm', value: 'Phòng STEM • THPT Nguyễn Huệ' },
      { key: 'Trọng tâm', value: 'Thực hành chế tạo & điều khiển' },
    ],
  },
  {
    featured: false,
    kicker: 'DỰ ÁN KHKT • HỆ THỐNG CẢNH BÁO & TỰ ĐỘNG HÓA',
    title: 'Hệ thống an toàn & tiết kiệm điện tự động cho lớp học',
    description:
      'Ứng dụng ESP32 kết hợp cảm biến chuyển động (PIR), cảm biến khói, cảm biến ánh sáng và module GSM để tự động hóa quản lý điện năng và cảnh báo cháy nổ.',
    specs: [
      { key: 'Vi điều khiển', value: 'ESP32 Dual-Core' },
      { key: 'Cảm biến', value: 'PIR • Khói MQ • Quang trở + GSM' },
    ],
  },
  {
    featured: false,
    kicker: 'SÂN CHƠI CÔNG NGHỆ • CẤP THÀNH PHỐ 2026',
    title: 'Sân chơi Robotics & STEM cấp Thành phố',
    description:
      'Tham gia giao lưu, trình diễn công nghệ tại các sự kiện STEM (sự kiện Robotics tại Đại Nội Huế, Robotics Thành Phố Huế 2026).',
    specs: [
      { key: 'Dấu ấn', value: 'Đại Nội Huế & Robotics TP. Huế' },
      { key: 'Hoạt động', value: 'Thi đấu & Trình diễn Robot' },
    ],
  },
];

const DEPARTMENTS = [
  {
    code: 'DEPT-01',
    name: 'Ban Chuyên môn',
    lead: 'Hoàng',
    membersText: 'Tuấn Anh, Hoàng Minh, Nhật Minh',
    subteams: null,
    mission:
      'Nghiên cứu kỹ thuật, lập trình Robotics, phát triển hệ thống IoT và chế tạo sản phẩm.',
  },
  {
    code: 'DEPT-02',
    name: 'Ban Hậu cần',
    lead: 'Kiệt',
    membersText: 'Thiên, Nhân, Duyên, Chi',
    subteams: null,
    mission:
      'Điều phối tổ chức, chuẩn bị thiết bị/vật tư và hỗ trợ vận hành các buổi workshop, sự kiện.',
  },
  {
    code: 'DEPT-03',
    name: 'Ban Truyền thông',
    lead: 'Quốc Huy',
    membersText: 'Bảo, Nam Huy (Thành viên chung)',
    subteams: [
      { name: 'Tiểu ban Nội dung', lead: 'Quỳnh', members: 'Châu' },
      { name: 'Tiểu ban Hình ảnh', lead: 'An', members: 'Khôi' },
      { name: 'Tiểu ban Thiết kế', lead: 'Thắng', members: 'Khôi' },
    ],
    mission:
      'Xây dựng hình ảnh CLB, sáng tạo nội dung, quay chụp tư liệu và thiết kế ấn phẩm truyền thông.',
  },
];

function JoinClubModal({ isOpen, onClose }) {
  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="modal-overlay"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        background: 'rgba(2, 6, 23, 0.82)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          maxWidth: 500,
          width: '100%',
          background: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          borderRadius: 16,
          padding: 26,
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.5)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--accent-primary)' }}>
              CLB ROBOTICS & IOT • THPT NGUYỄN HUỆ
            </div>
            <h3 style={{ margin: '4px 0 0', fontSize: 20, fontWeight: 800, color: 'var(--text-primary)' }}>
              Đăng Ký Tham Gia CLB NITEK
            </h3>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            aria-label="Đóng thông tin đăng ký"
            style={{ width: 34, height: 34, padding: 0, borderRadius: '50%' }}
          >
            <IconX size={16} />
          </button>
        </div>

        <p style={{ fontSize: 14, lineHeight: 1.65, color: 'var(--text-secondary)', marginBottom: 16 }}>
          NITEK đón nhận học sinh yêu thích Robotics, lập trình vi điều khiển (ESP32/Arduino), in 3D và truyền thông công nghệ. Theo dõi lịch tuyển thành viên và nhắn tin trực tiếp qua Fanpage chính thức của CLB.
        </p>

        <div
          style={{
            border: '1px solid var(--border-color)',
            borderRadius: 12,
            padding: 14,
            background: 'var(--bg-secondary)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            fontSize: 13,
            marginBottom: 18,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-primary)' }}>
            <IconMapPin size={15} color="var(--accent-primary)" />
            <span>Phòng STEM — Trường THPT Nguyễn Huệ, TP. Huế</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-primary)' }}>
            <IconMail size={15} color="var(--accent-primary)" />
            <span>{CLUB_EMAIL}</span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <a
            href={FANPAGE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary"
            style={{ flex: 1, minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, textDecoration: 'none' }}
          >
            <IconFacebook size={16} /> Mở Fanpage Facebook NITEK <IconArrowUpRight size={15} />
          </a>
          <button type="button" className="btn btn-secondary" onClick={onClose} style={{ minHeight: 44 }}>
            Đóng
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function NitekClubLanding({
  members = [],
  sessions = [],
  allAttendanceRecords = [],
  nextSession = null,
  getSessionDisplayStatus,
  calculateMemberDiligenceScore,
  isTeacherMember,
  effectiveIsGuest = true,
  isAdminOrReception = false,
  onOpenModeSettings,
  onSelectQrMember,
  onOpenAbsenceModal,
  onReviewAbsence,
  onRevokeAbsence,
  hasActiveEvents = false,
  onSwitchToEvents,
}) {
  const [showJoinModal, setShowJoinModal] = useState(false);

  // Certificate Search States
  const certInputRef = useRef(null);
  const [certQuery, setCertQuery] = useState('');
  const [certLoading, setCertLoading] = useState(false);
  const [certSearched, setCertSearched] = useState(false);
  const [certError, setCertError] = useState(null);
  const [certResults, setCertResults] = useState([]);
  const [copiedCertCode, setCopiedCertCode] = useState(null);

  // Member Roster & Absence States
  const [memberSearch, setMemberSearch] = useState('');
  const [absenceFilterTab, setAbsenceFilterTab] = useState('all');
  const [isAbsenceSectionOpen, setIsAbsenceSectionOpen] = useState(false);

  const scrollToSection = (sectionId, focusCert = false) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (focusCert) {
      setTimeout(() => certInputRef.current?.focus(), 320);
    }
  };

  const handleCertSearch = async (overrideQuery = null) => {
    const targetQ = (overrideQuery !== null ? overrideQuery : certQuery).trim();
    if (!targetQ) {
      setCertResults([]);
      setCertSearched(false);
      setCertError('Vui lòng nhập Mã chứng nhận hoặc Họ và tên.');
      return;
    }
    if (overrideQuery !== null) setCertQuery(overrideQuery);
    setCertLoading(true);
    setCertError(null);
    const { results, error } = await searchCertificates(targetQ);
    setCertLoading(false);
    setCertSearched(true);
    if (error) {
      setCertError('Không thể kết nối máy chủ chứng nhận lúc này. Vui lòng thử lại.');
      setCertResults([]);
    } else {
      setCertResults(results || []);
    }
  };

  const filteredMembers = (members || []).filter((m) => {
    const q = memberSearch.toLowerCase();
    return (
      !q ||
      (m.full_name || '').toLowerCase().includes(q) ||
      (m.class_name || '').toLowerCase().includes(q) ||
      (m.member_code || '').toLowerCase().includes(q)
    );
  });

  const sessionStatus = getSessionDisplayStatus ? getSessionDisplayStatus(nextSession) : null;

  // Build Absence Requests list from nextSession
  const allAbsenceRequests = [];
  if (nextSession) {
    const records = nextSession.club_attendance_records || [];
    records.forEach((r) => {
      const isPending = r.checkin_status === 'pending_excuse';
      const isAbsenceNote = (r.notes || '').includes('[ĐƠN XIN BÁO VẮNG]');
      if (isPending || isAbsenceNote) {
        const member = members.find((m) => m.id === r.member_id) || r.club_members;
        const cleanReason =
          (r.notes || '').replace(/\[ĐƠN XIN BÁO VẮNG\]:?\s*/gi, '').trim() ||
          'Gửi đơn xin vắng sinh hoạt';
        let statusKey = 'pending';
        if (r.checkin_status === 'excused') statusKey = 'approved';
        else if (r.checkin_status === 'unexcused') statusKey = 'rejected';

        allAbsenceRequests.push({
          id: r.id,
          member,
          session: nextSession,
          statusKey,
          reason: cleanReason,
        });
      }
    });
  }

  const pendingCount = allAbsenceRequests.filter((r) => r.statusKey === 'pending').length;
  const approvedCount = allAbsenceRequests.filter((r) => r.statusKey === 'approved').length;
  const rejectedCount = allAbsenceRequests.filter((r) => r.statusKey === 'rejected').length;
  const filteredAbsenceRequests = allAbsenceRequests.filter((r) =>
    absenceFilterTab === 'all' ? true : r.statusKey === absenceFilterTab
  );

  return (
    <div className="nitek-landing">
      {/* Quick Navigation Bar */}
      <nav className="nitek-anchor-bar" aria-label="Điều hướng trang CLB NITEK">
        <div className="nitek-anchor-links">
          <button type="button" className="nitek-anchor-btn" onClick={() => scrollToSection('nitek-pillars')}>
            Lĩnh vực
          </button>
          <button type="button" className="nitek-anchor-btn" onClick={() => scrollToSection('nitek-projects')}>
            Dự án
          </button>
          <button type="button" className="nitek-anchor-btn" onClick={() => scrollToSection('nitek-team')}>
            Tổ chức
          </button>
          <button type="button" className="nitek-anchor-btn" onClick={() => scrollToSection('nitek-certificates', true)}>
            <IconAward size={14} color="var(--accent-primary)" /> Chứng nhận
          </button>
          <button type="button" className="nitek-anchor-btn" onClick={() => scrollToSection('nitek-members')}>
            <IconUsers size={14} /> Thành viên ({members.length})
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {hasActiveEvents && onSwitchToEvents && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onSwitchToEvents}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}
            >
              Cổng Sự Kiện & Check-in <IconArrowUpRight size={13} />
            </button>
          )}
          {isAdminOrReception && onOpenModeSettings && (
            <button
              id="btn-landing-mode-settings"
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onOpenModeSettings}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}
            >
              <IconSettings size={14} color="var(--accent-primary)" /> Cài đặt chế độ
            </button>
          )}
        </div>
      </nav>

      {/* 1. HERO SECTION */}
      <section className="nitek-hero" aria-labelledby="nitek-hero-heading">
        <div className="nitek-hero-grid">
          <div>
            <div className="nitek-hero-badge">
              <span className="nitek-hero-dot" aria-hidden="true" />
              CLB ROBOTICS &amp; IOT • THPT NGUYỄN HUỆ
            </div>

            <h1 id="nitek-hero-heading" className="nitek-hero-title">
              NITEK
            </h1>
            <p className="nitek-hero-slogan">“Nơi những đam mê công nghệ được đánh thức”</p>
            <p className="nitek-hero-desc">
              Không gian học thuật và thực hành kỹ thuật dành cho học sinh yêu thích lập trình, Robotics, Internet vạn vật (IoT) và chế tạo số — nơi biến ý tưởng trên giấy thành sản phẩm công nghệ thực tế.
            </p>

            <div className="nitek-cta-row">
              <button
                id="btn-hero-join-nitek"
                type="button"
                className="nitek-btn-primary"
                onClick={() => setShowJoinModal(true)}
              >
                <IconUsers size={16} /> Đăng ký tham gia
              </button>
              <button
                id="btn-hero-explore-projects"
                type="button"
                className="nitek-btn-outline"
                onClick={() => scrollToSection('nitek-projects')}
              >
                Khám phá dự án
              </button>
              <button
                id="btn-hero-verify-cert"
                type="button"
                className="nitek-btn-amber"
                onClick={() => scrollToSection('nitek-certificates', true)}
              >
                <IconAward size={16} /> Tra cứu chứng nhận
              </button>
            </div>
          </div>

          {/* Technical Spec Sheet Panel (Right Column) */}
          <aside className="nitek-spec-panel" aria-label="Thông số CLB NITEK">
            <div className="nitek-spec-header">
              <div className="nitek-spec-brand">
                <img src={logoImg} alt="Logo NITEK Robotics & IoT" className="nitek-spec-logo" />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary)' }}>
                    NITEK STEM LAB
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    Phòng STEM • TP. Huế
                  </div>
                </div>
              </div>
              <span className="nitek-spec-code">NH-HS / 2026</span>
            </div>

            <div className="nitek-spec-metrics">
              <div className="nitek-spec-cell">
                <div className="nitek-spec-num">{members.length || 20}</div>
                <div className="nitek-spec-label">Thành viên CLB</div>
              </div>
              <div className="nitek-spec-cell">
                <div className="nitek-spec-num">03</div>
                <div className="nitek-spec-label">Trụ cột công nghệ</div>
              </div>
              <div className="nitek-spec-cell">
                <div className="nitek-spec-num">03</div>
                <div className="nitek-spec-label">Ban chuyên trách</div>
              </div>
            </div>

            <div className="nitek-spec-live">
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: sessionStatus?.color || 'var(--text-muted)' }}>
                  {sessionStatus?.label || 'SINH HOẠT CLB'}
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)', marginTop: 2 }}>
                  {nextSession ? nextSession.title : 'Cập nhật lịch sinh hoạt định kỳ'}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => scrollToSection('nitek-members')}
                style={{ fontSize: 12, minHeight: 36 }}
              >
                Lấy mã QR <IconQrCode size={13} />
              </button>
            </div>
          </aside>
        </div>
      </section>

      {/* 2. MISSION & 3 PILLARS */}
      <section id="nitek-pillars" aria-labelledby="nitek-pillars-heading">
        <div className="nitek-section-head">
          <div>
            <div className="nitek-section-index">01 // SỨ MỆNH &amp; LĨNH VỰC TRỌNG TÂM</div>
            <h2 id="nitek-pillars-heading" className="nitek-section-title">
              Từ nguyên lý trên giấy đến phần cứng vận hành
            </h2>
          </div>
          <p className="nitek-section-sub">
            Kết hợp kiến thức lập trình, điện tử và gia công cơ khí để giải quyết bài toán thực tế ngay tại trường học.
          </p>
        </div>

        <blockquote className="nitek-mission-quote">
          “Tạo môi trường thực chiến để học sinh tiếp cận công nghệ mới, rèn luyện tư duy logic, kỹ năng làm việc nhóm và ứng dụng kỹ thuật giải quyết các vấn đề thực tiễn trong trường học và đời sống.”
        </blockquote>

        <div className="nitek-pillars-grid">
          {TECHNICAL_PILLARS.map((pillar) => {
            const IconComp = pillar.icon;
            return (
              <article key={pillar.num} className="nitek-pillar-col">
                <div className="nitek-pillar-top">
                  <div className="nitek-pillar-icon">
                    <IconComp size={20} />
                  </div>
                  <span className="nitek-pillar-num">SPEC // {pillar.num}</span>
                </div>
                <h3 className="nitek-pillar-title">{pillar.title}</h3>
                <p className="nitek-pillar-desc">{pillar.description}</p>
                <div className="nitek-spec-tags">
                  {pillar.tags.map((tag) => (
                    <span key={tag} className="nitek-tag">
                      {tag}
                    </span>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 3. FEATURED PROJECTS & MILESTONES */}
      <section id="nitek-projects" aria-labelledby="nitek-projects-heading">
        <div className="nitek-section-head">
          <div>
            <div className="nitek-section-index">02 // DỰ ÁN &amp; DẤU ẤN NỔI BẬT</div>
            <h2 id="nitek-projects-heading" className="nitek-section-title">
              Sản phẩm thực nghiệm &amp; hoạt động cộng đồng
            </h2>
          </div>
          <p className="nitek-section-sub">
            Những chương trình workshop, đề tài KHKT và sân chơi công nghệ tiêu biểu của CLB NITEK.
          </p>
        </div>

        <div className="nitek-projects-grid">
          {FEATURED_PROJECTS.map((proj) => (
            <article
              key={proj.title}
              className={`nitek-project-item ${proj.featured ? 'nitek-project-item--featured' : ''}`}
            >
              <div>
                <div className="nitek-project-kicker">{proj.kicker}</div>
                <h3 className="nitek-project-title">{proj.title}</h3>
                <p className="nitek-project-desc">{proj.description}</p>
              </div>
              <div className={proj.featured ? 'nitek-project-meta-box' : ''}>
                {proj.specs.map((sp) => (
                  <div key={sp.key} className="nitek-meta-row">
                    <span className="nitek-meta-key">{sp.key}</span>
                    <span className="nitek-meta-val">{sp.value}</span>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 4. ORGANIZATION STRUCTURE */}
      <section id="nitek-team" aria-labelledby="nitek-team-heading">
        <div className="nitek-section-head">
          <div>
            <div className="nitek-section-index">03 // CƠ CẤU TỔ CHỨC</div>
            <h2 id="nitek-team-heading" className="nitek-section-title">
              Điều phối bởi 3 ban chuyên trách
            </h2>
          </div>
          <p className="nitek-section-sub">
            Phối hợp nhịp nhàng từ nghiên cứu kỹ thuật, hậu cần thiết bị đến sáng tạo nội dung truyền thông.
          </p>
        </div>

        <div className="nitek-org-grid">
          {DEPARTMENTS.map((dept) => (
            <article key={dept.code} className="nitek-org-dept">
              <div className="nitek-org-head">
                <div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-muted)', marginBottom: 4 }}>
                    {dept.code}
                  </div>
                  <h3 className="nitek-org-name">{dept.name}</h3>
                </div>
                <span className="nitek-lead-pill">
                  <IconUser size={13} /> Trưởng ban: {dept.lead}
                </span>
              </div>

              <div style={{ fontSize: 13.5, color: 'var(--text-primary)', lineHeight: 1.55 }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Thành viên: </span>
                <strong>{dept.membersText}</strong>
              </div>

              {dept.subteams && (
                <div className="nitek-subteam-list">
                  {dept.subteams.map((st) => (
                    <div key={st.name} className="nitek-subteam-row">
                      <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{st.name}</span>
                      <span style={{ color: 'var(--text-secondary)', textAlign: 'right' }}>
                        <strong>{st.lead}</strong> <em>(Trưởng tiểu ban)</em>, {st.members}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="nitek-org-mission">
                <strong style={{ color: 'var(--text-primary)' }}>Nhiệm vụ: </strong>
                {dept.mission}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 5A. CERTIFICATE VERIFICATION PORTAL */}
      <section id="nitek-certificates" aria-labelledby="nitek-cert-heading">
        <div className="nitek-cert-shell">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
            <div>
              <div className="nitek-section-index">04 // NITEK CERTIFICATES</div>
              <h2 id="nitek-cert-heading" className="nitek-section-title" style={{ fontSize: 'clamp(22px, 2.6vw, 28px)' }}>
                Tra cứu &amp; Xác thực Chứng nhận Điện tử
              </h2>
              <p className="nitek-section-sub" style={{ marginTop: 8 }}>
                Nhập mã chứng nhận (ví dụ <code style={{ fontFamily: 'var(--font-mono)' }}>N26-UTP1-5EEG</code>) hoặc họ và tên người nhận để đối chiếu trực tiếp với cơ sở dữ liệu NITEK.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => handleCertSearch('N26-UTP1-5EEG')}
              style={{ fontFamily: 'var(--font-mono)', fontSize: 12, minHeight: 36 }}
            >
              Thử mã mẫu: N26-UTP1-5EEG
            </button>
          </div>

          <form
            className="nitek-cert-form"
            onSubmit={(e) => {
              e.preventDefault();
              handleCertSearch();
            }}
          >
            <input
              ref={certInputRef}
              id="input-cert-search"
              type="text"
              className="nitek-cert-input"
              placeholder="Nhập mã chứng nhận (VD: N26-UTP1-5EEG) hoặc họ tên..."
              value={certQuery}
              onChange={(e) => setCertQuery(e.target.value)}
            />
            <button
              id="btn-cert-search"
              type="submit"
              className="nitek-btn-primary"
              disabled={certLoading}
            >
              {certLoading ? <span className="loading-spinner" /> : <IconSearch size={16} />}
              {certLoading ? 'Đang xác thực...' : 'Xác thực ngay'}
            </button>
          </form>

          {certError && (
            <div className="alert alert-warning" style={{ marginTop: 14, fontSize: 13 }}>
              {certError}
            </div>
          )}

          {certSearched && !certLoading && !certError && certResults.length === 0 && (
            <div style={{ marginTop: 18, padding: 18, border: '1px dashed var(--nitek-line-strong)', borderRadius: 12, textAlign: 'center', color: 'var(--text-secondary)', fontSize: 13.5 }}>
              Không tìm thấy chứng nhận phù hợp với từ khóa “<strong>{certQuery}</strong>”. Hãy kiểm tra lại mã chứng nhận hoặc họ tên đầy đủ.
            </div>
          )}

          {certResults.map((cert) => {
            const isValid = String(cert.status || 'VALID').toUpperCase() === 'VALID';
            const docUrl = cert.drive_url || cert.certificate_pdf_url || cert.certificate_image_url;
            const meta = cert.metadata || {};
            return (
              <div key={cert.id} className="nitek-cert-result">
                <div style={{ flex: 1, minWidth: 240 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '4px 10px',
                        borderRadius: 6,
                        fontSize: 11.5,
                        fontWeight: 700,
                        background: isValid ? 'var(--nitek-emerald-soft)' : 'rgba(239, 68, 68, 0.14)',
                        color: isValid ? 'var(--nitek-emerald)' : '#f87171',
                        border: isValid ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(239, 68, 68, 0.35)',
                      }}
                    >
                      {isValid ? <IconCheckCircle size={13} /> : <IconShieldAlert size={13} />}
                      {isValid ? 'CHỨNG NHẬN HỢP LỆ (VALID)' : `TRẠNG THÁI: ${cert.status}`}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={async () => {
                        await copyToClipboard(cert.certificate_code);
                        setCopiedCertCode(cert.certificate_code);
                        setTimeout(() => setCopiedCertCode(null), 1800);
                      }}
                      style={{ fontFamily: 'var(--font-mono)', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                    >
                      {cert.certificate_code}
                      {copiedCertCode === cert.certificate_code ? <IconCheck size={12} color="#10b981" /> : <IconCopy size={12} />}
                    </button>
                  </div>

                  <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-primary)' }}>
                    {cert.recipient_name}
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--accent-primary)', marginTop: 4 }}>
                    {cert.program_name}
                  </div>
                  <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 10 }}>
                    {meta.grade && (
                      <span>
                        Xếp loại: <strong style={{ color: 'var(--text-primary)' }}>{meta.grade}</strong>
                      </span>
                    )}
                    {cert.issue_date && (
                      <span>
                        Ngày cấp: <strong style={{ color: 'var(--text-primary)' }}>{new Date(cert.issue_date).toLocaleDateString('vi-VN')}</strong>
                      </span>
                    )}
                    {cert.issuer_name && <span>Đơn vị: {cert.issuer_name}</span>}
                  </div>
                  {meta.signed_by && (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                      Ký xác thực: {meta.signed_by}
                    </div>
                  )}
                  {!isValid && cert.revocation_reason && (
                    <div style={{ fontSize: 12, color: '#f87171', marginTop: 6 }}>
                      Lý do thu hồi: {cert.revocation_reason}
                    </div>
                  )}
                </div>

                {docUrl && (
                  <a
                    href={docUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="nitek-btn-primary"
                    style={{ textDecoration: 'none', minHeight: 42, fontSize: 13 }}
                  >
                    Xem chứng nhận gốc <IconArrowUpRight size={15} />
                  </a>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 5B. CLUB LIVE SCHEDULE, ABSENCE REQUESTS & MEMBER DIRECTORY */}
      <section id="nitek-members" aria-labelledby="nitek-members-heading">
        <div className="nitek-section-head">
          <div>
            <div className="nitek-section-index">05 // CỔNG SINH HOẠT &amp; THÀNH VIÊN CLB</div>
            <h2 id="nitek-members-heading" className="nitek-section-title">
              Danh sách thành viên &amp; Lịch sinh hoạt CLB
            </h2>
          </div>
          <p className="nitek-section-sub">
            Thành viên CLB tra cứu điểm chuyên cần, gửi đơn xin báo vắng và lấy mã QR điểm danh cá nhân.
          </p>
        </div>

        {/* Next / Active Club Session Card */}
        <div className="hero-session-card">
          {sessionStatus && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
              <span
                className="badge"
                style={{
                  fontSize: 11,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  background: sessionStatus.bg,
                  color: sessionStatus.color,
                  border: `1px solid ${sessionStatus.border}`,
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
                    backgroundColor: sessionStatus.color,
                    display: 'inline-block',
                  }}
                />
                {sessionStatus.label}
              </span>
              {sessionStatus.isOpen && <span className="realtime-dot" style={{ fontSize: 11 }}>LIVE REALTIME</span>}
              {nextSession && (
                nextSession.is_mandatory === false ? (
                  <span style={{ background: 'rgba(245,158,11,0.15)', color: '#f59e0b', border: '1px solid rgba(245,158,11,0.3)', padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <IconStar size={12} color="#f59e0b" /> Buổi Tự Nguyện
                  </span>
                ) : (
                  <span style={{ background: 'rgba(59,130,246,0.15)', color: '#60a5fa', border: '1px solid rgba(59,130,246,0.3)', padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <IconPin size={12} color="#60a5fa" /> Buổi Bắt Buộc
                  </span>
                )
              )}
            </div>
          )}

          <h3 style={{ fontSize: 21, fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 8px' }}>
            {nextSession ? nextSession.title : 'Chưa có lịch sinh hoạt được lên trước'}
          </h3>

          {nextSession && (
            <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 13, color: 'var(--text-secondary)', marginTop: 8 }}>
              {nextSession.session_date && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <IconCalendar size={14} color="var(--accent-primary)" /> <strong>Ngày sinh hoạt:</strong> {new Date(nextSession.session_date).toLocaleDateString('vi-VN')}
                </span>
              )}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <IconClock size={14} color="var(--accent-primary)" /> <strong>Giờ sinh hoạt:</strong> <strong style={{ color: 'var(--accent-primary)' }}>{nextSession.start_time || '08:00'}</strong> (Trễ tối đa: {nextSession.grace_period_minutes ?? 15} phút)
              </span>
              {nextSession.location && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <IconMapPin size={14} color="var(--accent-primary)" /> <strong>Địa điểm:</strong> {nextSession.location}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Absence Requests Accordion */}
        <div className="hero-session-card" style={{ padding: '14px 20px', marginBottom: 22 }}>
          <div
            onClick={() => setIsAbsenceSectionOpen(!isAbsenceSectionOpen)}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', userSelect: 'none', flexWrap: 'wrap', gap: 12 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h3 style={{ fontSize: 15, fontWeight: 800, margin: 0, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <IconFileText size={16} /> Trạng Thái Các Đơn Xin Báo Vắng Sinh Hoạt ({allAbsenceRequests.length})
              </h3>
              <div style={{ display: 'flex', gap: 8, fontSize: 12, alignItems: 'center' }}>
                {pendingCount > 0 && <span style={{ color: '#fbbf24', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}><IconDot size={8} color="#fbbf24" /> {pendingCount} chờ duyệt</span>}
                {approvedCount > 0 && <span style={{ color: '#34d399', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}><IconDot size={8} color="#34d399" /> {approvedCount} đã duyệt</span>}
                {rejectedCount > 0 && <span style={{ color: '#f87171', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}><IconDot size={8} color="#f87171" /> {rejectedCount} không chấp nhận</span>}
              </div>
            </div>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, pointerEvents: 'none', fontSize: 12, padding: '4px 12px', fontWeight: 700 }}
            >
              {isAbsenceSectionOpen ? <>Thu gọn <IconChevronUp size={14} /></> : <>Xem chi tiết <IconChevronDown size={14} /></>}
            </button>
          </div>

          {isAbsenceSectionOpen && (
            <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
                {[
                  { id: 'all', label: `Tất cả (${allAbsenceRequests.length})` },
                  { id: 'pending', label: `Chờ duyệt (${pendingCount})` },
                  { id: 'approved', label: `Đã duyệt (${approvedCount})` },
                  { id: 'rejected', label: `Không chấp nhận (${rejectedCount})` },
                ].map((tabItem) => (
                  <button
                    key={tabItem.id}
                    type="button"
                    className={`btn btn-sm ${absenceFilterTab === tabItem.id ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setAbsenceFilterTab(tabItem.id);
                    }}
                  >
                    {tabItem.label}
                  </button>
                ))}
              </div>

              {filteredAbsenceRequests.length === 0 ? (
                <div style={{ padding: '16px 12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                  Chưa có đơn báo vắng nào cho buổi tiếp theo ở danh mục đã chọn
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {filteredAbsenceRequests.map((req) => (
                    <div
                      key={req.id}
                      style={{
                        background: 'var(--nitek-surface-alt)',
                        border: '1px solid var(--border-color)',
                        borderRadius: 'var(--radius-md)',
                        padding: '12px 14px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 10,
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <IconUser size={13} color="var(--accent-primary)" /> {req.member?.full_name || 'Thành viên'} ({req.member?.member_code || '—'})
                          {req.statusKey === 'pending' && <span style={{ color: '#fbbf24', fontSize: 11 }}>• Chờ duyệt</span>}
                          {req.statusKey === 'approved' && <span style={{ color: '#34d399', fontSize: 11 }}>• Đã duyệt</span>}
                          {req.statusKey === 'rejected' && <span style={{ color: '#f87171', fontSize: 11 }}>• Không chấp nhận</span>}
                        </div>
                        <div style={{ fontSize: 12, color: '#f59e0b', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                          <IconMessageSquare size={12} /> Lý do: {req.reason}
                        </div>
                      </div>

                      {!effectiveIsGuest && (
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                          {req.statusKey === 'pending' && (
                            <>
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{ background: '#10b981', color: '#fff', border: 'none', padding: '5px 10px', fontSize: 11, fontWeight: 700, borderRadius: 6 }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onReviewAbsence?.({ recordId: req.id, statusKey: 'excused' });
                                }}
                              >
                                <IconCheck size={12} /> Duyệt
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{ background: '#ef4444', color: '#fff', border: 'none', padding: '5px 10px', fontSize: 11, fontWeight: 700, borderRadius: 6 }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onReviewAbsence?.({ recordId: req.id, statusKey: 'unexcused' });
                                }}
                              >
                                <IconX size={12} /> Từ Chối
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ background: 'rgba(239,68,68,0.12)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.3)', padding: '5px 10px', fontSize: 11, fontWeight: 700, borderRadius: 6 }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (window.confirm(`Xác nhận GỠ PHÉP / XÓA đơn xin vắng của "${req.member?.full_name || 'thành viên'}"?`)) {
                                onRevokeAbsence?.({ recordId: req.id });
                              }
                            }}
                          >
                            <IconTrash size={12} /> Gỡ Phép
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Search & Absence Toolbar */}
        <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            id="search-public-club-members"
            className="form-input"
            placeholder="Tìm thành viên theo tên, lớp..."
            value={memberSearch}
            onChange={(e) => setMemberSearch(e.target.value)}
            style={{ maxWidth: 340, minHeight: 42 }}
          />
          <button
            id="btn-public-absence-request"
            type="button"
            className="btn btn-sm"
            onClick={onOpenAbsenceModal}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              minHeight: 42,
              background: '#d97706',
              border: 'none',
              color: '#fff',
              fontWeight: 700,
              padding: '8px 16px',
              borderRadius: 'var(--radius-md)',
              cursor: 'pointer',
            }}
          >
            <IconFileText size={15} /> Báo Vắng Sinh Hoạt
          </button>
          <span style={{ fontSize: 13, color: 'var(--text-muted)', marginLeft: 'auto' }}>
            Tổng số thành viên CLB: <strong>{members.length}</strong>
          </span>
        </div>

        {/* Member Directory */}
        {filteredMembers.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon" style={{ opacity: 0.5 }}>
              <IconUsers size={40} color="var(--accent-primary)" />
            </div>
            <div className="empty-state-title">Chưa có dữ liệu thành viên CLB</div>
            <div className="empty-state-desc">Danh sách thành viên sẽ hiển thị khi quản trị viên cập nhật</div>
          </div>
        ) : (
          <div className="public-member-list">
            {filteredMembers.map((m) => {
              const isTeacher = isTeacherMember(m);
              const score = isTeacher
                ? null
                : calculateMemberDiligenceScore(m, sessions, allAttendanceRecords);
              const scoreBg =
                score < 0
                  ? 'rgba(239,68,68,0.15)'
                  : score < 5
                    ? 'rgba(245,158,11,0.15)'
                    : 'rgba(16,185,129,0.15)';
              const scoreColor = score < 0 ? '#ef4444' : score < 5 ? '#f59e0b' : '#10b981';
              const scoreBorder =
                score < 0
                  ? 'rgba(239,68,68,0.4)'
                  : score < 5
                    ? 'rgba(245,158,11,0.3)'
                    : 'rgba(16,185,129,0.3)';

              return (
                <div key={m.id} className="public-member-row">
                  <div className="public-member-avatar">
                    {(m.full_name || 'N').split(' ').pop().charAt(0)}
                  </div>
                  <div className="public-member-info">
                    <div className="public-member-name">{m.full_name}</div>
                    {m.class_name && (
                      <span className="public-member-class">
                        <IconSchool size={11} color="var(--accent-primary)" /> {m.class_name}
                      </span>
                    )}
                  </div>

                  {isTeacher ? (
                    <span
                      style={{
                        background: 'rgba(59,130,246,0.15)',
                        color: '#60a5fa',
                        border: '1px solid rgba(59,130,246,0.3)',
                        padding: '3px 10px',
                        borderRadius: 12,
                        fontSize: 12,
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        marginLeft: 'auto',
                        marginRight: 10,
                      }}
                    >
                      <IconSchool size={14} /> Giáo Viên
                    </span>
                  ) : (
                    <span
                      style={{
                        background: scoreBg,
                        color: scoreColor,
                        border: `1px solid ${scoreBorder}`,
                        padding: '3px 10px',
                        borderRadius: 12,
                        fontSize: 12,
                        fontWeight: 800,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        marginLeft: 'auto',
                        marginRight: 10,
                      }}
                    >
                      <IconStar size={13} /> {score > 0 ? `+${score}` : score}đ
                    </span>
                  )}

                  <button
                    id={`btn-public-get-qr-${m.id}`}
                    type="button"
                    className="btn btn-primary btn-sm public-member-qr-btn"
                    onClick={() => onSelectQrMember(m)}
                    title="Bấm để lấy mã QR điểm danh cá nhân"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 38 }}
                  >
                    <IconQrCode size={14} /> Lấy Mã QR
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 5C. FOOTER */}
      <footer className="nitek-footer" aria-label="Thông tin liên hệ CLB NITEK">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <img src={logoImg} alt="NITEK" className="nitek-spec-logo" style={{ width: 38, height: 38 }} />
            <div>
              <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 17, color: 'var(--text-primary)' }}>
                NITEK Robotics &amp; IoT Club
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                Nơi những đam mê công nghệ được đánh thức
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 12 }}>
            <IconMapPin size={15} color="var(--accent-primary)" />
            <span>Phòng STEM — Trường THPT Nguyễn Huệ, TP. Huế</span>
          </div>
        </div>

        <div>
          <div className="nitek-footer-title">Cổng tiện ích số</div>
          <div className="nitek-footer-links">
            <button
              type="button"
              className="nitek-footer-link"
              onClick={() => scrollToSection('nitek-certificates', true)}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}
            >
              <IconAward size={15} color="var(--accent-primary)" /> Tra cứu chứng nhận (NITEK Certificates)
            </button>
            <button
              type="button"
              className="nitek-footer-link"
              onClick={() => scrollToSection('nitek-members')}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}
            >
              <IconQrCode size={15} color="var(--accent-primary)" /> Danh sách thành viên &amp; Lấy mã QR
            </button>
            {hasActiveEvents && onSwitchToEvents && (
              <button
                type="button"
                className="nitek-footer-link"
                onClick={onSwitchToEvents}
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}
              >
                <IconCalendar size={15} color="var(--accent-primary)" /> Cổng sự kiện &amp; Check-in
              </button>
            )}
          </div>
        </div>

        <div>
          <div className="nitek-footer-title">Liên kết &amp; Ban Chủ nhiệm</div>
          <div className="nitek-footer-links">
            <a className="nitek-footer-link" href={FANPAGE_URL} target="_blank" rel="noopener noreferrer">
              <IconFacebook size={15} color="var(--accent-primary)" /> Fanpage Facebook NITEK
            </a>
            <a className="nitek-footer-link" href={`mailto:${CLUB_EMAIL}`}>
              <IconMail size={15} color="var(--accent-primary)" /> {CLUB_EMAIL}
            </a>
            <a className="nitek-footer-link" href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
              <IconGithub size={15} color="var(--accent-primary)" /> GitHub Dự án NITEK
            </a>
          </div>
        </div>
      </footer>

      <JoinClubModal isOpen={showJoinModal} onClose={() => setShowJoinModal(false)} />
    </div>
  );
}
