import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';
import logoImg from '../../assets/logo.jpg';
import kitAssemblyImg from '../../assets/gallery/kit-assembly.jpg';
import mentorCodingImg from '../../assets/gallery/mentor-coding.jpg';
import nguyenHueStemTeamImg from '../../assets/gallery/nguyen-hue-stem-team.jpg';
import nitekFullTeamImg from '../../assets/gallery/nitek-full-team.jpg';
import facepassCheckinRealImg from '../../assets/gallery/facepass-checkin-real.jpg';
import roboticsFinalsImg from '../../assets/gallery/robotics-finals-2026.jpg';
import stemLabLectureImg from '../../assets/gallery/stem-lab-lecture.jpg';
import teamDoiMoiImg from '../../assets/gallery/team-doi-moi.jpg';
import vexFieldMatchImg from '../../assets/gallery/vex-field-match.jpg';
import vexRobotCloseupImg from '../../assets/gallery/vex-robot-closeup.jpg';
import workshopCertificatesImg from '../../assets/gallery/workshop-certificates.jpg';
import banCoVanImg from '../../assets/leadership/ban-co-van.jpg';
import hoLeHoangMinhImg from '../../assets/leadership/ho-le-hoang-minh.jpg';
import huynhQuocHuyImg from '../../assets/leadership/huynh-quoc-huy.jpg';
import phanCongHoangImg from '../../assets/leadership/phan-cong-hoang.jpg';
import phungHoangNhuQuynhImg from '../../assets/leadership/phung-hoang-nhu-quynh.jpg';
import {
  buildCertificateVerifyUrl,
  fetchPublicCertificateStats,
  searchCertificates,
} from '../../lib/certificateClient';
import { copyToClipboard } from '../../lib/clipboard';
import { supabase } from '../../lib/supabaseClient';
import {
  IconArrowUpRight,
  IconAward,
  IconCalendar,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconClock,
  IconCopy,
  IconDot,
  IconFacebook,
  IconFileText,
  IconMapPin,
  IconMail,
  IconMessageSquare,
  IconPin,
  IconPlus,
  IconQrCode,
  IconSchool,
  IconSearch,
  IconSettings,
  IconStar,
  IconTrash,
  IconUpload,
  IconUser,
  IconUsers,
  IconX,
} from '../common/CustomIcons';
import '../../styles/nitek-landing.css';

const FANPAGE_URL = 'https://www.facebook.com/profile.php?id=61587560369032';
const CLUB_EMAIL = 'nitekclub@gmail.com';
const FACEPASS_SETTING_KEY = 'facepass_project_images';
const FACEPASS_STORAGE_KEY = 'nitek_facepass_project_images_v1';
const MAX_FACEPASS_IMAGES = 8;
const HERO_SLIDES_SETTING_KEY = 'hero_background_slides';
const HERO_SLIDES_STORAGE_KEY = 'nitek_hero_background_slides_v1';
const HERO_AUTO_INTERVAL_MS = 7000;
const HONOREES_SETTING_KEY = 'honored_member_posters';
const HONOREES_STORAGE_KEY = 'nitek_honored_member_posters_v1';
const MAX_HONOREE_POSTERS = 4;
const EASE_OUT = [0.16, 1, 0.3, 1];
const EASE_SETTLE = [0.22, 1, 0.36, 1];

const SECTION_NAV_ITEMS = [
  { id: 'nitek-pillars', label: 'Lĩnh vực' },
  { id: 'nitek-projects', label: 'Dự án' },
  { id: 'nitek-achievements', label: 'Thành tích' },
  { id: 'nitek-honorees', label: 'Vinh danh' },
  { id: 'nitek-gallery', label: 'Tư liệu ảnh' },
  { id: 'nitek-team', label: 'Tổ chức' },
  { id: 'nitek-certificates', label: 'Chứng nhận', isCert: true },
  { id: 'nitek-members', label: 'Thành viên', isMembers: true },
];

const DEFAULT_HERO_SLIDES = [
  {
    id: 'hero-slide-1',
    src: nitekFullTeamImg,
    alt: 'Tập thể thành viên và Ban Cố vấn CLB Robotics & IoT NITEK tại Phòng STEM THPT Nguyễn Huệ',
    caption: 'Tập thể CLB NITEK',
  },
  {
    id: 'hero-slide-2',
    src: vexRobotCloseupImg,
    alt: 'Robot VEX IQ do CLB NITEK chế tạo và lập trình trên sân thi đấu',
    caption: 'VEX IQ Basebot tự hành',
  },
  {
    id: 'hero-slide-3',
    src: stemLabLectureImg,
    alt: 'Hướng dẫn lập trình Robotics VEXcode tại CLB NITEK',
    caption: 'Thực hành VEXcode IQ',
  },
];

const DEFAULT_FACEPASS_IMAGES = [
  {
    id: 'default-facepass-checkin',
    src: facepassCheckinRealImg,
    label: 'Học sinh điểm danh thực tế qua thiết bị Facepass (reTerminal DM)',
  },
];

const GALLERY_ITEMS = [
  {
    id: 'workshop-cert',
    context: 'Workshop STEM · THPT Nguyễn Huệ',
    title: 'Trao chứng nhận hoàn thành Workshop giáo dục STEM tại THPT Nguyễn Huệ',
    caption:
      'Khoảnh khắc học sinh THPT Nguyễn Huệ nhận chứng nhận trải nghiệm sau buổi thực hành Robotics & IoT cùng đội ngũ NITEK.',
    src: workshopCertificatesImg,
    alt: 'Học sinh THPT Nguyễn Huệ nhận chứng nhận hoàn thành Workshop STEM cùng CLB NITEK',
  },
  {
    id: 'mo-khoa-tiem-nang',
    context: 'Mở Khóa Tiềm Năng · Phòng STEM',
    title: 'Chuỗi hoạt động trải nghiệm STEM "Mở Khóa Tiềm Năng"',
    caption:
      'Học sinh THPT Nguyễn Huệ làm việc nhóm và thực hành trên laptop trong chuỗi hoạt động Mở Khóa Tiềm Năng tại Phòng STEM.',
    src: teamDoiMoiImg,
    alt: 'Học sinh tham gia chuỗi hoạt động Mở Khóa Tiềm Năng tại Phòng STEM THPT Nguyễn Huệ',
  },
  {
    id: 'vex-closeup',
    context: 'Robotics · Sân thực nghiệm VEX IQ',
    title: 'Cận cảnh Robot VEX IQ vận hành trên sân thực nghiệm',
    caption:
      'Thử nghiệm kết cấu tay gắp, bánh đa hướng và thuật toán điều khiển tự hành trên sân đấu chuẩn VEX IQ.',
    src: vexRobotCloseupImg,
    alt: 'Cận cảnh robot VEX IQ với bánh đa hướng và tay gắp trên sân đấu',
  },
  {
    id: 'mentor-coding',
    context: 'Mentoring · Thành viên Gen I',
    title: 'Mentor NITEK hướng dẫn lập trình và thiết kế trực tiếp',
    caption:
      'Thành viên NITEK GEN I đồng hành 1-1 cùng học sinh xây dựng chương trình điều khiển robot.',
    src: mentorCodingImg,
    alt: 'Mentor NITEK GEN I hướng dẫn học sinh lập trình trên laptop',
  },
  {
    id: 'kit-assembly',
    context: 'Chế tạo · Cơ khí truyền động',
    title: 'Thực hành lắp ráp cơ khí theo mô hình hướng dẫn 3D',
    caption:
      'Học sinh tự tay phân loại linh kiện, lắp đặt truyền động và hoàn thiện khung robot VEX IQ.',
    src: kitAssemblyImg,
    alt: 'Học sinh thực hành lắp ráp robot từ bộ kit VEX IQ cùng mentor NITEK',
  },
  {
    id: 'stem-team',
    context: 'Không gian Lab · THPT Nguyễn Huệ',
    title: 'Không gian Phòng STEM Innovation — THPT Nguyễn Huệ',
    caption:
      'Tập thể CLB Robotics & IoT NITEK cùng học sinh nhà trường trong các hoạt động gắn kết cộng đồng STEM.',
    src: nguyenHueStemTeamImg,
    alt: 'Tập thể học sinh THPT Nguyễn Huệ tại Phòng STEM Innovation Petrovietnam',
  },
];

const TECHNICAL_PILLARS = [
  {
    title: 'Robotics',
    description:
      'Lắp ráp và lập trình robot tự hành (VEX IQ Basebot 2.0), ứng dụng cảm biến quang học, cảm biến khoảng cách và thuật toán điều\u00A0khiển.',
    tags: ['VEX IQ Basebot 2.0', 'Cảm biến quang học', 'Điều khiển tự hành'],
  },
  {
    title: 'IoT & Điện tử ứng dụng',
    description:
      'Nghiên cứu, thiết kế mạch và lập trình vi điều khiển (ESP32, Arduino) cho các hệ thống tự động hóa thông\u00A0minh.',
    tags: ['ESP32 & Arduino', 'Mạch cảm biến', 'Tự động hóa'],
  },
  {
    title: 'Chế tạo số',
    description:
      'Thiết kế mô hình 3D, in 3D đa màu, cắt hoặc khắc Laser và gia công CNC để hoàn thiện phần cứng sản\u00A0phẩm.',
    tags: ['Thiết kế 3D CAD', 'In 3D đa màu', 'Laser & CNC'],
  },
];

const FEATURED_PROJECTS = [
  {
    context: 'Workshop STEM · Phòng STEM THPT Nguyễn Huệ',
    title: 'Workshop STEM "Mở Khóa Tiềm Năng 2026"',
    description:
      'Chuỗi hoạt động trải nghiệm phòng STEM tại THPT Nguyễn Huệ, hướng dẫn học sinh lập trình robot VEX IQ tự hành và trực tiếp khắc laser trên\u00A0gỗ.',
    image: stemLabLectureImg,
    imageAlt: 'Buổi hướng dẫn lập trình VEXcode IQ trong Workshop STEM tại THPT Nguyễn Huệ',
    specs: [
      { key: 'Nền tảng', value: 'VEX IQ + Laser Cutter' },
      { key: 'Địa điểm', value: 'Phòng STEM · THPT Nguyễn Huệ' },
      { key: 'Trọng tâm', value: 'Thực hành chế tạo & điều khiển' },
    ],
  },
  {
    context: 'Thị giác máy tính & Sinh trắc học · Phòng STEM & Lớp học',
    title: 'Hệ thống điểm danh nhận diện khuôn mặt Facepass',
    description:
      'Giải pháp điểm danh tự động thời gian thực do CLB NITEK phát triển, kết hợp phát hiện khuôn mặt YuNet, đối sánh đặc trưng SFace 128 chiều và kiểm tra chống giả mạo đa tầng (ảnh in, màn hình điện thoại) trên thiết bị biên reTerminal DM và nền tảng\u00A0web.',
    image: null,
    isFacepassShowcase: true,
    specs: [
      { key: 'Nhận diện', value: 'YuNet + SFace 128-D (< 200 ms)' },
      { key: 'Chống giả mạo', value: 'Phổ 2D FFT Moiré & Hồng ngoại NIR' },
      { key: 'Triển khai', value: 'reTerminal DM · Web & Kiosk Điểm danh' },
    ],
  },
  {
    context: 'Sân chơi công nghệ · THPT Nguyễn Huệ',
    title: 'Sân chơi công nghệ & Workshop giáo dục STEM',
    description:
      'Tổ chức những buổi workshop về giáo dục STEM ở trường THPT Nguyễn Huệ, mang đến không gian trải nghiệm thực tế để học sinh trực tiếp lắp ráp robot, lập trình và khám phá khoa học kỹ\u00A0thuật.',
    image: vexFieldMatchImg,
    imageAlt: 'Hoạt động sân chơi công nghệ và workshop giáo dục STEM tại trường THPT Nguyễn Huệ',
    specs: [
      { key: 'Hoạt động', value: 'Workshop giáo dục STEM' },
      { key: 'Địa điểm', value: 'Trường THPT Nguyễn Huệ' },
    ],
  },
];

const ADVISORY_BOARD = {
  poster: banCoVanImg,
  posterAlt: 'Ban Cố vấn CLB Robotics & IoT NITEK — Thầy Trần Thiện Lân và Cô Hoàng Thanh Đạm',
  title: 'Ban Cố vấn chuyên môn',
  description:
    'Với năng lực chuyên môn vững vàng và sự nhiệt huyết, các thầy cô là điểm tựa định hướng giúp NITEK phát triển đúng hướng và bền\u00A0vững.',
  members: [
    {
      name: 'Thầy Trần Thiện Lân',
      role: 'Cố vấn CLB',
      detail: 'Định hướng chuyên môn & phát triển CLB NITEK',
    },
    {
      name: 'Cô Hoàng Thanh Đạm',
      role: 'Cố vấn CLB',
      detail: 'Đồng hành, cố vấn hoạt động & phong trào STEM',
    },
  ],
};

const ADVISORY_LIGHTBOX_ITEMS = [
  {
    src: ADVISORY_BOARD.poster,
    alt: ADVISORY_BOARD.posterAlt,
    context: 'Ban Cố vấn · CLB Robotics & IoT NITEK',
    title: ADVISORY_BOARD.title,
    caption: 'Thầy Trần Thiện Lân & Cô Hoàng Thanh Đạm — Ban Cố vấn CLB Robotics & IoT NITEK.',
  },
];

const EXECUTIVE_BOARD = [
  {
    id: 'ho-le-hoang-minh',
    name: 'Hồ Lê Hoàng Minh',
    role: 'Chủ nhiệm',
    isPresident: true,
    term: 'Nhiệm kỳ 2025–2026',
    detail: 'Điều phối chung CLB · Lớp 12/5',
    src: hoLeHoangMinhImg,
    alt: 'Chủ nhiệm CLB NITEK nhiệm kỳ 2025-2026 — Hồ Lê Hoàng Minh',
  },
  {
    id: 'huynh-quoc-huy',
    name: 'Huỳnh Quốc Huy',
    role: 'Phó Chủ nhiệm',
    isPresident: false,
    term: 'Nhiệm kỳ 2025–2026',
    detail: 'Trưởng ban Truyền thông',
    src: huynhQuocHuyImg,
    alt: 'Phó Chủ nhiệm CLB NITEK nhiệm kỳ 2025-2026 — Huỳnh Quốc Huy',
  },
  {
    id: 'phan-cong-hoang',
    name: 'Phan Công Hoàng',
    role: 'Phó Chủ nhiệm',
    isPresident: false,
    term: 'Nhiệm kỳ 2025–2026',
    detail: 'Trưởng ban Chuyên môn',
    src: phanCongHoangImg,
    alt: 'Phó Chủ nhiệm CLB NITEK nhiệm kỳ 2025-2026 — Phan Công Hoàng',
  },
  {
    id: 'phung-hoang-nhu-quynh',
    name: 'Phùng Hoàng Như Quỳnh',
    role: 'Phó Chủ nhiệm',
    isPresident: false,
    term: 'Nhiệm kỳ 2025–2026',
    detail: 'Trưởng tiểu ban Nội dung',
    src: phungHoangNhuQuynhImg,
    alt: 'Phó Chủ nhiệm CLB NITEK nhiệm kỳ 2025-2026 — Phùng Hoàng Như Quỳnh',
  },
];

const EXECUTIVE_LIGHTBOX_ITEMS = EXECUTIVE_BOARD.map((leader) => ({
  src: leader.src,
  alt: leader.alt,
  context: `${leader.role} · ${leader.term}`,
  title: leader.name,
  caption: `${leader.role} CLB Robotics & IoT NITEK (${leader.term}) — ${leader.detail}.`,
}));

const DEPARTMENTS = [
  {
    code: 'DEPT-01',
    name: 'Ban Chuyên môn',
    lead: 'Hoàng',
    summary: 'Nghiên cứu kỹ thuật, lập trình Robotics & phát triển hệ thống IoT',
    groups: [
      { label: 'Thành viên chuyên môn', lead: null, members: 'Tuấn Anh · Hoàng Minh · Nhật Minh' },
    ],
  },
  {
    code: 'DEPT-02',
    name: 'Ban Hậu cần',
    lead: 'Kiệt',
    summary: 'Điều phối tổ chức, chuẩn bị thiết bị vật tư & vận hành sự kiện',
    groups: [
      { label: 'Thành viên hậu cần', lead: null, members: 'Thiên · Nhân · Duyên · Chi' },
    ],
  },
  {
    code: 'DEPT-03',
    name: 'Ban Truyền thông',
    lead: 'Quốc Huy',
    summary: 'Xây dựng hình ảnh, sáng tạo nội dung, quay chụp & thiết kế ấn phẩm',
    groups: [
      { label: 'Tiểu ban Nội dung', lead: 'Quỳnh', members: 'Châu' },
      { label: 'Tiểu ban Hình ảnh', lead: 'An', members: 'Khôi' },
      { label: 'Tiểu ban Thiết kế', lead: 'Thắng', members: 'Khôi' },
      { label: 'Phối hợp chung', lead: null, members: 'Bảo · Nam Huy' },
    ],
  },
];

const FACEPASS_PIPELINE_STAGES = [
  {
    title: 'YuNet Face Detector',
    role: 'Phát hiện khuôn mặt',
    sub: 'Định vị tọa độ khuôn mặt và 5 điểm mốc quang học theo thời gian thực.',
    isCore: false,
  },
  {
    title: 'SFace 128-D Engine',
    role: 'Đối sánh đặc trưng',
    sub: 'Trích xuất vector sinh trắc học 128 chiều và khớp danh tính dưới 200 ms.',
    isCore: true,
  },
  {
    title: 'Multi-Tier Anti-Spoof',
    role: 'Chống giả mạo & Điểm danh',
    sub: 'Phân tích phổ tần số 2D FFT Moiré và hồng ngoại chặn ảnh in, màn hình điện thoại.',
    isCore: false,
  },
];

function parseFacepassImages(raw) {
  if (raw === null || raw === undefined || raw === '') return DEFAULT_FACEPASS_IMAGES;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return DEFAULT_FACEPASS_IMAGES;
    if (parsed.length === 0) return [];
    return parsed
      .filter((item) => item && typeof item.src === 'string' && item.src.trim())
      .slice(0, MAX_FACEPASS_IMAGES)
      .map((item, idx) => ({
        id: item.id || `fp-${idx}`,
        src: item.src.trim(),
        label: String(item.label || '').trim() || `Hình ảnh Facepass ${idx + 1}`,
      }));
  } catch {
    return DEFAULT_FACEPASS_IMAGES;
  }
}

function parseHonorees(raw) {
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.src === 'string' && item.src.trim())
      .slice(0, MAX_HONOREE_POSTERS)
      .map((item, idx) => ({
        id: item.id || `honoree-${idx}`,
        src: item.src.trim(),
        name: String(item.name || '').trim(),
        achievement: String(item.achievement || '').trim(),
      }));
  } catch {
    return [];
  }
}

function parseHeroSlides(raw) {
  if (!raw) return DEFAULT_HERO_SLIDES;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_HERO_SLIDES;
    return DEFAULT_HERO_SLIDES.map((fallback, idx) => {
      const item = parsed[idx];
      if (!item || typeof item !== 'object') return fallback;
      const src = typeof item.src === 'string' ? item.src.trim() : '';
      const isValidSrc =
        src.startsWith('https://') ||
        src.startsWith('http://') ||
        src.startsWith('/') ||
        src.startsWith('data:image/');
      const caption = String(item.caption || '').trim() || fallback.caption;
      const alt = String(item.alt || '').trim() || fallback.alt;
      return {
        id: fallback.id,
        src: isValidSrc ? src : fallback.src,
        caption,
        alt,
      };
    });
  } catch {
    return DEFAULT_HERO_SLIDES;
  }
}

async function compressFacepassImageFile(
  file,
  maxDim = 1280,
  quality = 0.82,
  defaultLabel = 'Ảnh thực tế Facepass'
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

function ScrollScrubWord({ word, progress, range }) {
  const lit = useTransform(progress, range, ['0%', '100%']);
  return (
    <motion.span className="nitek-scrub-word" style={{ '--lit': lit }}>
      {word}{' '}
    </motion.span>
  );
}

function ScrollScrubText({ text, className = '', style }) {
  const prefersReduced = useReducedMotion();
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start 88%', 'end 48%'],
  });

  if (prefersReduced) {
    return (
      <p className={className} style={style}>
        {text}
      </p>
    );
  }

  const words = String(text || '').trim().split(/\s+/);
  const total = Math.max(1, words.length);

  return (
    <p ref={ref} className={`${className} nitek-scrub-paragraph`.trim()} style={style}>
      {words.map((word, idx) => {
        const start = (idx / total) * 0.78;
        const end = Math.min(1, start + 0.24);
        return (
          <ScrollScrubWord
            key={`${idx}-${word}`}
            word={word}
            progress={scrollYProgress}
            range={[start, end]}
          />
        );
      })}
    </p>
  );
}

function ScrollParallaxMedia({
  src,
  alt,
  className = '',
  imgClassName = '',
  parallaxPct = 4,
  eager = false,
  children,
}) {
  const prefersReduced = useReducedMotion();
  const frameRef = useRef(null);
  const { scrollYProgress } = useScroll({
    target: frameRef,
    offset: ['start 96%', 'end 4%'],
  });
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 210,
    damping: 30,
    mass: 0.2,
  });
  const y = useTransform(smoothProgress, [0, 1], [`-${parallaxPct}%`, `${parallaxPct}%`]);
  const morphClip = useTransform(
    smoothProgress,
    [0, 0.34, 0.7, 1],
    [
      'inset(8.5% 5.5% 8.5% 5.5% round 20px)',
      'inset(0% 0% 0% 0% round 2px)',
      'inset(0% 0% 0% 0% round 2px)',
      'inset(3.5% 2.2% 3.5% 2.2% round 12px)',
    ]
  );
  const innerScale = useTransform(smoothProgress, [0, 0.36, 0.72, 1], [1.1, 1.01, 1.01, 1.06]);

  if (prefersReduced) {
    return (
      <div className={className}>
        {children || (
          <img
            src={src}
            alt={alt}
            className={imgClassName}
            loading={eager ? undefined : 'lazy'}
          />
        )}
      </div>
    );
  }

  return (
    <motion.div
      ref={frameRef}
      className={`${className} nitek-morph-frame`.trim()}
      style={{ clipPath: morphClip }}
    >
      <motion.div className="nitek-parallax-inner" style={{ y, scale: innerScale }}>
        {children || (
          <img
            src={src}
            alt={alt}
            className={imgClassName}
            loading={eager ? undefined : 'lazy'}
          />
        )}
      </motion.div>
    </motion.div>
  );
}

function FacepassProjectMedia({
  images = [],
  slideIndex = 0,
  onSelectSlide,
  onOpenLightbox,
  prefersReduced = false,
  isAdminOrReception = false,
  saving = false,
  statusMsg = '',
  onUploadFiles,
  onAddUrl,
  onRemoveCurrent,
}) {
  const [activeStage, setActiveStage] = useState(1);
  const [showUrlForm, setShowUrlForm] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const hasBootedRef = useRef(false);
  const timersRef = useRef([]);
  const fileInputRef = useRef(null);
  const touchRef = useRef(null);
  const photoFrameRef = useRef(null);

  const { scrollYProgress: fpScrollProgress } = useScroll({
    target: photoFrameRef,
    offset: ['start 96%', 'end 4%'],
  });
  const smoothFpProgress = useSpring(fpScrollProgress, {
    stiffness: 210,
    damping: 30,
    mass: 0.2,
  });
  const fpMorphClip = useTransform(
    smoothFpProgress,
    [0, 0.34, 0.7, 1],
    [
      'inset(8.5% 5.5% 8.5% 5.5% round 20px)',
      'inset(0% 0% 0% 0% round 2px)',
      'inset(0% 0% 0% 0% round 2px)',
      'inset(3.5% 2.2% 3.5% 2.2% round 12px)',
    ]
  );
  const fpInnerScale = useTransform(smoothFpProgress, [0, 0.36, 0.72, 1], [1.09, 1, 1, 1.05]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => clearTimeout(id));
      timersRef.current = [];
    };
  }, []);

  const triggerBootSequence = () => {
    if (prefersReduced || hasBootedRef.current) return;
    hasBootedRef.current = true;
    setActiveStage(0);
    const t1 = setTimeout(() => setActiveStage(1), 280);
    const t2 = setTimeout(() => setActiveStage(2), 560);
    const t3 = setTimeout(() => setActiveStage(1), 840);
    timersRef.current = [t1, t2, t3];
  };

  const hasImages = images.length > 0;
  const safeIndex = hasImages ? Math.min(slideIndex, images.length - 1) : 0;
  const currentImg = hasImages ? images[safeIndex] : null;

  const handleTouchStart = (e) => {
    const touch = e.touches?.[0];
    if (!touch) return;
    touchRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e) => {
    const start = touchRef.current;
    touchRef.current = null;
    const touch = e.changedTouches?.[0];
    if (!start || !touch || images.length <= 1) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) > 38 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      onSelectSlide(
        dx < 0 ? (safeIndex + 1) % images.length : (safeIndex - 1 + images.length) % images.length
      );
    }
  };

  const handleUrlSubmit = async (e) => {
    e.preventDefault();
    const ok = await onAddUrl?.(urlInput, labelInput);
    if (ok) {
      setUrlInput('');
      setLabelInput('');
      setShowUrlForm(false);
    }
  };

  return (
    <div className="nitek-facepass-wrap">
      {hasImages && currentImg ? (
        <>
          <motion.button
            ref={photoFrameRef}
            type="button"
            className="nitek-facepass-photo-btn nitek-morph-frame"
            style={prefersReduced ? undefined : { clipPath: fpMorphClip }}
            onClick={() => onOpenLightbox?.(safeIndex)}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            aria-label={`Phóng to hình ảnh Facepass: ${currentImg.label}`}
          >
            <motion.span
              className="nitek-facepass-morph-inner"
              style={prefersReduced ? undefined : { scale: fpInnerScale }}
            >
              <img src={currentImg.src} alt={currentImg.label || 'Hệ thống điểm danh nhận diện khuôn mặt Facepass'} loading="lazy" />
            </motion.span>
          </motion.button>

          {images.length > 1 && (
            <div className="nitek-facepass-tabs" role="tablist" aria-label="Chọn hình ảnh hệ thống Facepass">
              {images.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={safeIndex === idx}
                  className={`nitek-facepass-tab ${safeIndex === idx ? 'is-active' : ''}`}
                  onClick={() => onSelectSlide(idx)}
                >
                  Ảnh {idx + 1}
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <motion.div
          className="nitek-project-media nitek-project-media--diagram"
          aria-label="Sơ đồ luồng xử lý hệ thống điểm danh nhận diện khuôn mặt Facepass"
          onViewportEnter={triggerBootSequence}
          viewport={{ once: true, amount: 0.25 }}
        >
          <div className="nitek-iot-head">
            <span>Luồng xử lý nhận diện sinh trắc học</span>
            <span>Thời gian thực &lt; 200 ms</span>
          </div>

          <div className="nitek-iot-stages">
            {FACEPASS_PIPELINE_STAGES.map((stage, idx) => {
              const isActive = activeStage === idx;
              return (
                <div
                  key={stage.title}
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveStage(idx)}
                  onMouseEnter={() => setActiveStage(idx)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveStage(idx);
                    }
                  }}
                  aria-pressed={isActive}
                  className={`nitek-iot-stage ${stage.isCore ? 'nitek-iot-stage--core' : ''} ${
                    isActive ? 'is-active' : ''
                  }`}
                >
                  <div className="nitek-iot-stage-title">{stage.title}</div>
                  <span className="nitek-iot-stage-label">{stage.role}</span>
                  <div className="nitek-iot-stage-sub">{stage.sub}</div>
                </div>
              );
            })}
          </div>
        </motion.div>
      )}

      {isAdminOrReception && (
        <div className="nitek-facepass-admin">
          <input
            ref={fileInputRef}
            id="input-facepass-project-images"
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              if (files.length > 0) {
                onUploadFiles?.(files);
              }
              e.target.value = '';
            }}
          />

          <button
            id="btn-add-facepass-image"
            type="button"
            className="nitek-btn-utility"
            disabled={saving || images.length >= MAX_FACEPASS_IMAGES}
            onClick={() => fileInputRef.current?.click()}
          >
            <IconUpload size={13} /> Thêm hình ảnh ({images.length}/{MAX_FACEPASS_IMAGES})
          </button>

          <button
            type="button"
            className="nitek-btn-utility"
            disabled={saving || images.length >= MAX_FACEPASS_IMAGES}
            onClick={() => setShowUrlForm((v) => !v)}
          >
            <IconPlus size={13} /> Dán link ảnh
          </button>

          {hasImages && (
            <button
              type="button"
              className="nitek-btn-utility nitek-btn-utility--danger"
              disabled={saving}
              onClick={() => onRemoveCurrent?.(safeIndex)}
            >
              <IconTrash size={13} /> Xóa ảnh đang xem
            </button>
          )}

          {(saving || statusMsg) && (
            <span className="nitek-facepass-status">
              {saving ? 'Đang lưu & đồng bộ...' : statusMsg}
            </span>
          )}

          {showUrlForm && (
            <form className="nitek-facepass-url-form" onSubmit={handleUrlSubmit}>
              <input
                type="url"
                className="nitek-facepass-url-input"
                placeholder="Dán đường dẫn ảnh (https://...)"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                required
              />
              <input
                type="text"
                className="nitek-facepass-label-input"
                placeholder="Chú thích ngắn (tùy chọn)"
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
              />
              <button type="submit" className="nitek-btn-primary nitek-btn-compact" disabled={saving}>
                Lưu ảnh
              </button>
              <button
                type="button"
                className="nitek-btn-utility"
                onClick={() => setShowUrlForm(false)}
              >
                Đóng
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

function JoinClubModal({ isOpen, onClose }) {
  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="modal-overlay"
          onClick={onClose}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10000,
            background: 'rgba(2, 6, 23, 0.78)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.24, ease: EASE_OUT }}
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: 500,
              width: '100%',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              borderRadius: 12,
              padding: 26,
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.5)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: 'var(--text-primary)' }}>
                  Đăng ký tham gia CLB NITEK
                </h3>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--accent-primary)', marginTop: 4 }}>
                  CLB Robotics &amp; IoT · Trường THPT Nguyễn Huệ
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onClose}
                aria-label="Đóng thông tin đăng ký"
                style={{ width: 36, height: 36, padding: 0, borderRadius: '50%' }}
              >
                <IconX size={16} />
              </button>
            </div>

            <p style={{ fontSize: 14, lineHeight: 1.65, color: 'var(--text-secondary)', marginBottom: 16 }}>
              NITEK đón nhận học sinh yêu thích Robotics, lập trình vi điều khiển (ESP32/Arduino), in 3D và truyền thông công nghệ. Theo dõi lịch tuyển thành viên và nhắn tin trực tiếp qua Fanpage chính thức của{'\u00A0'}CLB.
            </p>

            <div
              style={{
                borderTop: '1px solid var(--border-color)',
                borderBottom: '1px solid var(--border-color)',
                padding: '12px 0',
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
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

function DisciplineMorphRule({ progress, range }) {
  const scaleX = useTransform(progress, range, [0, 1]);
  return (
    <motion.span
      className="nitek-specimen-morph-rule"
      style={{ scaleX }}
      aria-hidden="true"
    />
  );
}

const CERT_SHADOW_ROOTS = new WeakMap();

function deepFreezeCert(raw) {
  if (!raw || typeof raw !== 'object') return raw;
  const frozenMeta =
    raw.metadata && typeof raw.metadata === 'object'
      ? Object.freeze({ ...raw.metadata })
      : Object.freeze({});
  return Object.freeze({ ...raw, metadata: frozenMeta });
}

function computeCertSealHash(cert) {
  const payload = `NITEK::${cert?.id || ''}::${cert?.certificate_code || ''}::${
    cert?.recipient_name || ''
  }::${cert?.program_name || ''}::${cert?.issue_date || ''}::${
    cert?.status || 'VALID'
  }::${cert?.metadata?.grade || ''}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x050c5d1f;
  for (let i = 0; i < payload.length; i += 1) {
    const ch = payload.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x01000193) >>> 0;
  }
  const partA = ((h1 ^ (h1 >>> 16)) & 0xffff).toString(16).toUpperCase().padStart(4, '0');
  const partB = ((h2 ^ (h2 >>> 16)) & 0xffff).toString(16).toUpperCase().padStart(4, '0');
  return `SEAL #${partA}-${partB}`;
}

function wrapCanvasLines(ctx, text, maxWidth) {
  const clean = String(text || '').trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines = [];
  let current = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const next = `${current} ${words[i]}`;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function TamperProofCertCard({ cert, prefersReduced }) {
  const [integrityEpoch, setIntegrityEpoch] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const outerRef = useRef(null);
  const guardRef = useRef(null);
  const sealHostRef = useRef(null);
  const allowInternalRef = useRef(false);
  const allowResetTimerRef = useRef(null);

  const docUrl = cert.drive_url || cert.certificate_pdf_url || cert.certificate_image_url;
  const verifyUrl = buildCertificateVerifyUrl(cert.certificate_code);

  const runAuthorizedStateUpdate = (fn) => {
    allowInternalRef.current = true;
    fn();
    if (allowResetTimerRef.current) clearTimeout(allowResetTimerRef.current);
    allowResetTimerRef.current = setTimeout(() => {
      allowInternalRef.current = false;
    }, 80);
  };

  useEffect(() => {
    return () => {
      if (allowResetTimerRef.current) clearTimeout(allowResetTimerRef.current);
    };
  }, []);

  // Render immutable certificate data into a Closed Shadow DOM HiDPI Canvas
  useEffect(() => {
    const host = sealHostRef.current;
    if (!host) return undefined;

    let entry = CERT_SHADOW_ROOTS.get(host);
    if (!entry) {
      const shadow = host.attachShadow({ mode: 'closed' });
      const styleEl = document.createElement('style');
      styleEl.textContent =
        ':host{display:block;width:100%;user-select:none;-webkit-user-select:none;}canvas{display:block;width:100%;height:auto;pointer-events:none;}';
      const canvasEl = document.createElement('canvas');
      shadow.appendChild(styleEl);
      shadow.appendChild(canvasEl);
      entry = { shadow, canvas: canvasEl };
      CERT_SHADOW_ROOTS.set(host, entry);
    }

    const { canvas } = entry;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const isValid = String(cert.status || 'VALID').toUpperCase() === 'VALID';
    const meta = cert.metadata || {};
    const sealHash = computeCertSealHash(cert);

    const renderSeal = () => {
      if (!host.isConnected) return;
      const cs = getComputedStyle(host);
      if (
        cs.display === 'none' ||
        cs.visibility === 'hidden' ||
        Number(cs.opacity) < 0.9
      ) {
        setIntegrityEpoch((v) => v + 1);
        return;
      }

      const inkStrong = cs.getPropertyValue('--nitek-ink-strong').trim() || '#f4f2ed';
      const inkMuted = cs.getPropertyValue('--nitek-ink-muted').trim() || '#9a9890';
      const blueInk = cs.getPropertyValue('--nitek-blue-ink').trim() || '#8ab4ff';
      const blueSoft = cs.getPropertyValue('--nitek-blue-soft').trim() || '#131d33';
      const blueBorder = cs.getPropertyValue('--nitek-blue-border').trim() || '#283c66';
      const dangerBg = cs.getPropertyValue('--nitek-danger-bg').trim() || '#2a1215';
      const dangerInk = cs.getPropertyValue('--nitek-danger-ink').trim() || '#fca5a5';
      const dangerBorder = cs.getPropertyValue('--nitek-danger-border').trim() || '#5c1f24';
      const lineCol = cs.getPropertyValue('--nitek-line').trim() || '#23262e';

      const w = Math.max(240, Math.floor(host.clientWidth || 440));
      const dpr = Math.max(2, Math.min(window.devicePixelRatio || 2, 3));
      const padX = 2;

      const statusText = isValid
        ? 'CHỨNG NHẬN HỢP LỆ (VALID)'
        : `TRẠNG THÁI: ${cert.status}`;
      const codeText = String(cert.certificate_code || '').trim();

      const detailsParts = [];
      if (meta.grade) detailsParts.push(`Xếp loại: ${meta.grade}`);
      if (cert.issue_date) {
        detailsParts.push(
          `Ngày cấp: ${new Date(cert.issue_date).toLocaleDateString('vi-VN')}`
        );
      }
      if (cert.issuer_name) detailsParts.push(`Đơn vị: ${cert.issuer_name}`);
      const detailsText = detailsParts.join('   ·   ');

      const signedText = meta.signed_by ? `Ký xác thực: ${meta.signed_by}` : '';
      const revokeText =
        !isValid && cert.revocation_reason
          ? `Lý do thu hồi: ${cert.revocation_reason}`
          : '';
      const now = new Date();
      const footerText = `${sealHash}  ·  ĐỐI CHIẾU TRỰC TUYẾN ${now.toLocaleTimeString(
        'vi-VN'
      )} ${now.toLocaleDateString('vi-VN')}`;

      // Measure layout height first
      ctx.font = '700 11.5px "Be Vietnam Pro", system-ui, sans-serif';
      const statusBadgeW = ctx.measureText(statusText).width + 32;
      ctx.font = '600 11.5px "JetBrains Mono", ui-monospace, monospace';
      const codeBadgeW = codeText ? ctx.measureText(codeText).width + 18 : 0;
      const badgeWrap = codeText && statusBadgeW + 8 + codeBadgeW > w - padX * 2;
      let cursorY = badgeWrap ? 64 : 36;

      ctx.font = '700 20px "Be Vietnam Pro", system-ui, sans-serif';
      const nameLines = wrapCanvasLines(ctx, cert.recipient_name || '', w - padX * 2);
      cursorY += nameLines.length * 26 + 4;

      ctx.font = '600 14.5px "Be Vietnam Pro", system-ui, sans-serif';
      const programLines = wrapCanvasLines(ctx, cert.program_name || '', w - padX * 2);
      cursorY += programLines.length * 20 + 8;

      ctx.font = '500 13px "Be Vietnam Pro", system-ui, sans-serif';
      const detailLines = detailsText
        ? wrapCanvasLines(ctx, detailsText, w - padX * 2)
        : [];
      if (detailLines.length) cursorY += detailLines.length * 19 + 4;

      ctx.font = '500 12.5px "Be Vietnam Pro", system-ui, sans-serif';
      const signedLines = signedText ? wrapCanvasLines(ctx, signedText, w - padX * 2) : [];
      if (signedLines.length) cursorY += signedLines.length * 18 + 4;

      ctx.font = '600 12.5px "Be Vietnam Pro", system-ui, sans-serif';
      const revokeLines = revokeText ? wrapCanvasLines(ctx, revokeText, w - padX * 2) : [];
      if (revokeLines.length) cursorY += revokeLines.length * 18 + 6;

      ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace';
      const footerLines = wrapCanvasLines(ctx, footerText, w - padX * 2);
      const totalHeight = Math.ceil(cursorY + 12 + footerLines.length * 16 + 4);

      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(totalHeight * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${totalHeight}px`;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, totalHeight);

      // Subtle anti-screenshot guilloche diagonal watermark
      ctx.save();
      ctx.globalAlpha = 0.04;
      ctx.strokeStyle = blueInk;
      ctx.lineWidth = 1;
      for (let x = -totalHeight; x < w + totalHeight; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, totalHeight);
        ctx.lineTo(x + totalHeight, 0);
        ctx.stroke();
      }
      ctx.fillStyle = inkStrong;
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.translate(w * 0.52, totalHeight * 0.56);
      ctx.rotate(-0.18);
      ctx.fillText('NITEK OFFICIAL VERIFIED RECORD', -95, 0);
      ctx.restore();

      // Status Pill
      const badgeH = 26;
      drawRoundRect(ctx, padX, 2, statusBadgeW, badgeH, 4);
      ctx.fillStyle = isValid ? blueSoft : dangerBg;
      ctx.fill();
      ctx.strokeStyle = isValid ? blueBorder : dangerBorder;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Draw tiny check / alert icon inside pill
      ctx.save();
      ctx.strokeStyle = isValid ? blueInk : dangerInk;
      ctx.lineWidth = 1.7;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      if (isValid) {
        ctx.moveTo(padX + 9, 15.5);
        ctx.lineTo(padX + 12.2, 18.7);
        ctx.lineTo(padX + 18, 12.2);
      } else {
        ctx.moveTo(padX + 13.5, 10.5);
        ctx.lineTo(padX + 13.5, 16);
        ctx.moveTo(padX + 13.5, 19);
        ctx.lineTo(padX + 13.5, 19.3);
      }
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = isValid ? blueInk : dangerInk;
      ctx.font = '700 11.5px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(statusText, padX + 24, 15.5);

      // Monospace Code Badge
      if (codeText) {
        const cx = badgeWrap ? padX : padX + statusBadgeW + 8;
        const cy = badgeWrap ? 34 : 2;
        drawRoundRect(ctx, cx, cy, codeBadgeW, badgeH, 4);
        ctx.strokeStyle = lineCol;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = inkStrong;
        ctx.font = '600 11.5px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillText(codeText, cx + 9, cy + 13.5);
      }

      // Recipient Name
      let y = badgeWrap ? 72 : 44;
      ctx.textBaseline = 'top';
      ctx.fillStyle = inkStrong;
      ctx.font = '700 20px "Be Vietnam Pro", system-ui, sans-serif';
      nameLines.forEach((line) => {
        ctx.fillText(line, padX, y);
        y += 26;
      });
      y += 4;

      // Program Name
      ctx.fillStyle = blueInk;
      ctx.font = '600 14.5px "Be Vietnam Pro", system-ui, sans-serif';
      programLines.forEach((line) => {
        ctx.fillText(line, padX, y);
        y += 20;
      });
      y += 8;

      // Metadata details
      if (detailLines.length) {
        ctx.fillStyle = inkMuted;
        ctx.font = '500 13px "Be Vietnam Pro", system-ui, sans-serif';
        detailLines.forEach((line) => {
          ctx.fillText(line, padX, y);
          y += 19;
        });
        y += 4;
      }

      // Signed by
      if (signedLines.length) {
        ctx.fillStyle = inkMuted;
        ctx.font = '500 12.5px "Be Vietnam Pro", system-ui, sans-serif';
        signedLines.forEach((line) => {
          ctx.fillText(line, padX, y);
          y += 18;
        });
        y += 4;
      }

      // Revocation reason
      if (revokeLines.length) {
        ctx.fillStyle = dangerInk;
        ctx.font = '600 12.5px "Be Vietnam Pro", system-ui, sans-serif';
        revokeLines.forEach((line) => {
          ctx.fillText(line, padX, y);
          y += 18;
        });
        y += 6;
      }

      // Hairline + Cryptographic Live Seal Footer
      ctx.beginPath();
      ctx.moveTo(padX, y + 4);
      ctx.lineTo(w - padX, y + 4);
      ctx.strokeStyle = lineCol;
      ctx.lineWidth = 1;
      ctx.stroke();

      y += 11;
      ctx.fillStyle = inkMuted;
      ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace';
      footerLines.forEach((line) => {
        ctx.fillText(line, padX, y);
        y += 16;
      });
    };

    renderSeal();
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(renderSeal).catch(() => {});
    }

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(renderSeal);
      resizeObserver.observe(host);
    }

    const themeObserver = new MutationObserver(renderSeal);
    if (typeof document !== 'undefined' && document.documentElement) {
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme', 'class'],
      });
    }

    const tickTimer = setInterval(renderSeal, 1000);

    return () => {
      clearInterval(tickTimer);
      themeObserver.disconnect();
      if (resizeObserver) resizeObserver.disconnect();
    };
  }, [cert, integrityEpoch]);

  // Self-healing DOM Integrity Guard against F12 HTML/attribute/node tampering
  useEffect(() => {
    const guardEl = guardRef.current;
    const outerEl = outerRef.current;
    if (!guardEl || !outerEl || typeof MutationObserver === 'undefined') return undefined;

    const triggerHeal = () => {
      if (allowInternalRef.current) return;
      setIntegrityEpoch((v) => v + 1);
    };

    const guardObserver = new MutationObserver(triggerHeal);
    guardObserver.observe(guardEl, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    });

    const outerObserver = new MutationObserver(triggerHeal);
    outerObserver.observe(outerEl, { childList: true });

    return () => {
      guardObserver.disconnect();
      outerObserver.disconnect();
    };
  }, [integrityEpoch]);

  return (
    <motion.div
      ref={outerRef}
      className="nitek-cert-result"
      onContextMenu={(e) => e.preventDefault()}
      initial={prefersReduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
      transition={{ duration: 0.28, ease: EASE_OUT }}
    >
      <div key={integrityEpoch} ref={guardRef} className="nitek-cert-guard">
        <div className="nitek-cert-main">
          <div
            ref={sealHostRef}
            className="nitek-cert-seal-host"
            role="img"
            aria-label="Bản ghi chứng nhận điện tử NITEK được bảo vệ chống chỉnh sửa mã HTML"
          />
          <div className="nitek-cert-actions">
            <button
              type="button"
              className="nitek-btn-utility"
              onClick={async () => {
                await copyToClipboard(cert.certificate_code);
                runAuthorizedStateUpdate(() => setCopiedCode(true));
                setTimeout(() => runAuthorizedStateUpdate(() => setCopiedCode(false)), 1800);
              }}
            >
              {copiedCode ? (
                <>
                  <IconCheck size={13} color="var(--nitek-blue-ink)" /> Đã sao chép mã
                </>
              ) : (
                <>
                  <IconCopy size={13} /> Sao chép mã chứng nhận
                </>
              )}
            </button>
            <button
              type="button"
              className="nitek-btn-utility"
              onClick={async () => {
                await copyToClipboard(verifyUrl);
                runAuthorizedStateUpdate(() => setCopiedLink(true));
                setTimeout(() => runAuthorizedStateUpdate(() => setCopiedLink(false)), 1800);
              }}
            >
              {copiedLink ? (
                <>
                  <IconCheck size={13} color="var(--nitek-blue-ink)" /> Đã copy link
                </>
              ) : (
                <>
                  <IconCopy size={13} /> Copy link xác thực
                </>
              )}
            </button>
          </div>
        </div>

        <div className="nitek-cert-qr-box">
          <div className="nitek-cert-qr-frame" title="Quét QR để mở trang xác thực chứng nhận này">
            <QRCodeSVG value={verifyUrl} size={84} level="M" />
          </div>
          {docUrl && (
            <a
              href={docUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="nitek-btn-primary nitek-btn-compact"
            >
              Xem chứng nhận gốc <IconArrowUpRight size={14} />
            </a>
          )}
        </div>
      </div>
    </motion.div>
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
  const prefersReduced = useReducedMotion();
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [activeNavSection, setActiveNavSection] = useState('nitek-pillars');
  const [isIndexDocked, setIsIndexDocked] = useState(false);
  const [heroSlideIndex, setHeroSlideIndex] = useState(0);
  const [lightboxState, setLightboxState] = useState(null);
  const [certStats, setCertStats] = useState({ totalCount: 0, validCount: 0 });
  const [openDeptCode, setOpenDeptCode] = useState(null);

  const navLinksRef = useRef(null);
  const indexSentinelRef = useRef(null);
  const pillarsListRef = useRef(null);
  const achievementsBandRef = useRef(null);
  const heroFrameRef = useRef(null);
  const heroTouchRef = useRef(null);
  const lightboxTouchRef = useRef(null);

  const { scrollYProgress } = useScroll();
  const smoothScrollProgress = useSpring(scrollYProgress, {
    stiffness: 260,
    damping: 34,
    mass: 0.2,
  });
  const { scrollYProgress: heroScrollProgress } = useScroll({
    target: heroFrameRef,
    offset: ['start start', 'end start'],
  });
  const smoothHeroProgress = useSpring(heroScrollProgress, {
    stiffness: 220,
    damping: 32,
    mass: 0.2,
  });
  const heroParallaxY = useTransform(smoothHeroProgress, [0, 1], ['0%', '9%']);
  const heroBgScale = useTransform(smoothHeroProgress, [0, 1], [1, 1.08]);
  const heroBannerClip = useTransform(
    smoothHeroProgress,
    [0, 0.85],
    ['inset(0% 0% 0% 0% round 0px)', 'inset(2.2% 2.8% 1.8% 2.8% round 22px)']
  );
  const heroBannerScale = useTransform(smoothHeroProgress, [0, 0.85], [1, 0.982]);
  const heroCopyY = useTransform(smoothHeroProgress, [0, 0.85], [0, -30]);
  const heroCopyScale = useTransform(smoothHeroProgress, [0, 0.85], [1, 0.968]);
  const heroCopyOpacity = useTransform(smoothHeroProgress, [0, 0.38, 0.9], [1, 1, 0.28]);

  const { scrollYProgress: pillarsScrollProgress } = useScroll({
    target: pillarsListRef,
    offset: ['start 88%', 'end 42%'],
  });
  const smoothPillarsProgress = useSpring(pillarsScrollProgress, {
    stiffness: 210,
    damping: 32,
    mass: 0.2,
  });

  const { scrollYProgress: achievementsScrollProgress } = useScroll({
    target: achievementsBandRef,
    offset: ['start 96%', 'end 4%'],
  });
  const smoothAchievementsProgress = useSpring(achievementsScrollProgress, {
    stiffness: 210,
    damping: 32,
    mass: 0.22,
  });
  const achievementsClip = useTransform(
    smoothAchievementsProgress,
    [0, 0.22, 0.78, 1],
    [
      'inset(18px 2.4% 18px 2.4% round 26px)',
      'inset(0px 0% 0px 0% round 0px)',
      'inset(0px 0% 0px 0% round 0px)',
      'inset(14px 2% 14px 2% round 20px)',
    ]
  );
  const achievementsScale = useTransform(
    smoothAchievementsProgress,
    [0, 0.22, 0.78, 1],
    [0.986, 1, 1, 0.99]
  );

  // Certificate Search States
  const certInputRef = useRef(null);
  const [certQuery, setCertQuery] = useState('');
  const [certLoading, setCertLoading] = useState(false);
  const [certSearched, setCertSearched] = useState(false);
  const [certError, setCertError] = useState(null);
  const [certResults, setCertResults] = useState([]);

  // Member Roster & Absence States
  const [memberSearch, setMemberSearch] = useState('');
  const [absenceFilterTab, setAbsenceFilterTab] = useState('all');
  const [isAbsenceSectionOpen, setIsAbsenceSectionOpen] = useState(false);

  // Facepass Showcase Images (synced with Supabase system_settings + localStorage fallback)
  const [facepassImages, setFacepassImages] = useState(() => {
    try {
      const cached = localStorage.getItem(FACEPASS_STORAGE_KEY);
      return parseFacepassImages(cached);
    } catch {
      return DEFAULT_FACEPASS_IMAGES;
    }
  });
  const [facepassSlideIndex, setFacepassSlideIndex] = useState(0);
  const [facepassSaving, setFacepassSaving] = useState(false);
  const [facepassStatusMsg, setFacepassStatusMsg] = useState('');
  const facepassStatusTimerRef = useRef(null);

  // Honored Member Posters (1-4 adaptive layout synced with Supabase system_settings)
  const [honorees, setHonorees] = useState(() => {
    try {
      return parseHonorees(localStorage.getItem(HONOREES_STORAGE_KEY));
    } catch {
      return [];
    }
  });
  const [honoreesSaving, setHonoreesSaving] = useState(false);
  const [honoreesStatusMsg, setHonoreesStatusMsg] = useState('');
  const [showHonoreeUrlForm, setShowHonoreeUrlForm] = useState(false);
  const [honoreeUrlInput, setHonoreeUrlInput] = useState('');
  const [honoreeNameInput, setHonoreeNameInput] = useState('');
  const [honoreeAchInput, setHonoreeAchInput] = useState('');
  const honoreeFileInputRef = useRef(null);
  const honoreeStatusTimerRef = useRef(null);

  // Hero Background Slides (3 slides, 7s smooth crossfade + Admin customization)
  const [heroSlides, setHeroSlides] = useState(() => {
    try {
      return parseHeroSlides(localStorage.getItem(HERO_SLIDES_STORAGE_KEY));
    } catch {
      return DEFAULT_HERO_SLIDES;
    }
  });
  const [showHeroAdminEditor, setShowHeroAdminEditor] = useState(false);
  const [heroSlidesSaving, setHeroSlidesSaving] = useState(false);
  const [heroSlidesStatusMsg, setHeroSlidesStatusMsg] = useState('');
  const [heroUrlInputs, setHeroUrlInputs] = useState(['', '', '']);
  const [openHeroUrlSlot, setOpenHeroUrlSlot] = useState(null);
  const heroFileInputRefs = useRef([]);
  const heroStatusTimerRef = useRef(null);

  const flashFacepassStatus = (msg) => {
    if (facepassStatusTimerRef.current) {
      clearTimeout(facepassStatusTimerRef.current);
    }
    setFacepassStatusMsg(msg);
    if (msg) {
      facepassStatusTimerRef.current = setTimeout(() => setFacepassStatusMsg(''), 2600);
    }
  };

  const flashHonoreesStatus = (msg) => {
    if (honoreeStatusTimerRef.current) {
      clearTimeout(honoreeStatusTimerRef.current);
    }
    setHonoreesStatusMsg(msg);
    if (msg) {
      honoreeStatusTimerRef.current = setTimeout(() => setHonoreesStatusMsg(''), 2600);
    }
  };

  const flashHeroStatus = (msg) => {
    if (heroStatusTimerRef.current) {
      clearTimeout(heroStatusTimerRef.current);
    }
    setHeroSlidesStatusMsg(msg);
    if (msg) {
      heroStatusTimerRef.current = setTimeout(() => setHeroSlidesStatusMsg(''), 2600);
    }
  };

  useEffect(() => {
    return () => {
      if (facepassStatusTimerRef.current) clearTimeout(facepassStatusTimerRef.current);
      if (honoreeStatusTimerRef.current) clearTimeout(honoreeStatusTimerRef.current);
      if (heroStatusTimerRef.current) clearTimeout(heroStatusTimerRef.current);
    };
  }, []);

  // Auto-advance the 3 hero background slides smoothly every 7s; resets after manual selection and pauses while editing
  useEffect(() => {
    if (prefersReduced || showHeroAdminEditor || heroSlides.length <= 1) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setHeroSlideIndex((prev) => (prev + 1) % heroSlides.length);
    }, HERO_AUTO_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [heroSlideIndex, heroSlides.length, prefersReduced, showHeroAdminEditor]);

  useEffect(() => {
    if (!supabase) return undefined;
    let active = true;

    supabase
      .from('system_settings')
      .select('key, value')
      .in('key', [HERO_SLIDES_SETTING_KEY, FACEPASS_SETTING_KEY, HONOREES_SETTING_KEY])
      .then(({ data, error }) => {
        if (!active || error || !Array.isArray(data)) return;
        for (const row of data) {
          if (row.key === HERO_SLIDES_SETTING_KEY && row.value) {
            const parsedSlides = parseHeroSlides(row.value);
            setHeroSlides(parsedSlides);
            try {
              localStorage.setItem(HERO_SLIDES_STORAGE_KEY, JSON.stringify(parsedSlides));
            } catch {
              // ignore quota errors
            }
          } else if (row.key === FACEPASS_SETTING_KEY && row.value) {
            const parsed = parseFacepassImages(row.value);
            setFacepassImages(parsed);
            try {
              localStorage.setItem(FACEPASS_STORAGE_KEY, JSON.stringify(parsed));
            } catch {
              // ignore quota errors
            }
          } else if (row.key === HONOREES_SETTING_KEY && row.value) {
            const parsedHonorees = parseHonorees(row.value);
            setHonorees(parsedHonorees);
            try {
              localStorage.setItem(HONOREES_STORAGE_KEY, JSON.stringify(parsedHonorees));
            } catch {
              // ignore quota errors
            }
          }
        }
      });

    const channel = supabase
      .channel('nitek-landing-media-rt')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'system_settings' },
        (payload) => {
          const key = payload?.new?.key;
          if (key === HERO_SLIDES_SETTING_KEY) {
            const parsedSlides = parseHeroSlides(payload.new.value);
            setHeroSlides(parsedSlides);
            try {
              localStorage.setItem(HERO_SLIDES_STORAGE_KEY, JSON.stringify(parsedSlides));
            } catch {
              // ignore quota errors
            }
          } else if (key === FACEPASS_SETTING_KEY) {
            const parsed = parseFacepassImages(payload.new.value);
            setFacepassImages(parsed);
            try {
              localStorage.setItem(FACEPASS_STORAGE_KEY, JSON.stringify(parsed));
            } catch {
              // ignore quota errors
            }
          } else if (key === HONOREES_SETTING_KEY) {
            const parsedHonorees = parseHonorees(payload.new.value);
            setHonorees(parsedHonorees);
            try {
              localStorage.setItem(HONOREES_STORAGE_KEY, JSON.stringify(parsedHonorees));
            } catch {
              // ignore quota errors
            }
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, []);

  const persistFacepassImages = async (nextImages, feedbackLabel = 'Đã lưu & đồng bộ') => {
    setFacepassImages(nextImages);
    setFacepassSlideIndex((prev) =>
      nextImages.length === 0 ? 0 : Math.min(prev, nextImages.length - 1)
    );
    try {
      localStorage.setItem(FACEPASS_STORAGE_KEY, JSON.stringify(nextImages));
    } catch {
      flashFacepassStatus('Bộ nhớ trình duyệt đã đầy, đang đồng bộ lên máy chủ...');
    }

    if (!supabase) {
      flashFacepassStatus(feedbackLabel);
      return true;
    }

    setFacepassSaving(true);
    try {
      const { error } = await supabase.from('system_settings').upsert({
        key: FACEPASS_SETTING_KEY,
        value: JSON.stringify(nextImages),
        updated_at: new Date().toISOString(),
      });
      if (error) {
        flashFacepassStatus(`Đã lưu trên máy (chưa đồng bộ: ${error.message})`);
        return false;
      }
      flashFacepassStatus(feedbackLabel);
      return true;
    } catch {
      flashFacepassStatus('Đã lưu trên thiết bị');
      return false;
    } finally {
      setFacepassSaving(false);
    }
  };

  const handleUploadFacepassFiles = async (files) => {
    const remainingSlots = MAX_FACEPASS_IMAGES - facepassImages.length;
    if (remainingSlots <= 0) {
      flashFacepassStatus(`Tối đa ${MAX_FACEPASS_IMAGES} ảnh.`);
      return;
    }
    setFacepassSaving(true);
    try {
      const selected = files.slice(0, remainingSlots);
      const uploaded = [];
      for (const file of selected) {
        const compressed = await compressFacepassImageFile(file);
        uploaded.push(compressed);
      }
      if (uploaded.length > 0) {
        const nextList = [...facepassImages, ...uploaded];
        setFacepassSlideIndex(facepassImages.length);
        await persistFacepassImages(nextList, `Đã thêm ${uploaded.length} hình ảnh`);
      }
    } catch (err) {
      flashFacepassStatus(err?.message || 'Không thể tải ảnh lên.');
    } finally {
      setFacepassSaving(false);
    }
  };

  const handleAddFacepassUrl = async (rawUrl, rawLabel) => {
    const cleanUrl = String(rawUrl || '').trim();
    if (!/^https?:\/\//i.test(cleanUrl)) {
      flashFacepassStatus('Đường dẫn ảnh phải bắt đầu bằng http:// hoặc https://');
      return false;
    }
    if (facepassImages.length >= MAX_FACEPASS_IMAGES) {
      flashFacepassStatus(`Tối đa ${MAX_FACEPASS_IMAGES} ảnh.`);
      return false;
    }
    const newItem = {
      id: `fp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      src: cleanUrl,
      label: String(rawLabel || '').trim() || `Hình ảnh Facepass ${facepassImages.length + 1}`,
    };
    const nextList = [...facepassImages, newItem];
    setFacepassSlideIndex(facepassImages.length);
    await persistFacepassImages(nextList, 'Đã thêm hình ảnh mới');
    return true;
  };

  const handleRemoveFacepassImage = async (targetIndex) => {
    const nextList = facepassImages.filter((_, i) => i !== targetIndex);
    await persistFacepassImages(nextList, 'Đã xóa ảnh');
  };

  const persistHonorees = async (nextList, feedbackLabel = 'Đã cập nhật bảng vinh danh') => {
    const trimmed = nextList.slice(0, MAX_HONOREE_POSTERS);
    setHonorees(trimmed);
    try {
      localStorage.setItem(HONOREES_STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      flashHonoreesStatus('Bộ nhớ trình duyệt đã đầy, đang đồng bộ lên máy chủ...');
    }

    if (!supabase) {
      flashHonoreesStatus(feedbackLabel);
      return true;
    }

    setHonoreesSaving(true);
    try {
      const { error } = await supabase.from('system_settings').upsert({
        key: HONOREES_SETTING_KEY,
        value: JSON.stringify(trimmed),
        updated_at: new Date().toISOString(),
      });
      if (error) {
        flashHonoreesStatus(`Đã lưu trên máy (chưa đồng bộ: ${error.message})`);
        return false;
      }
      flashHonoreesStatus(feedbackLabel);
      return true;
    } catch {
      flashHonoreesStatus('Đã lưu trên thiết bị');
      return false;
    } finally {
      setHonoreesSaving(false);
    }
  };

  const handleUploadHonoreePosters = async (files) => {
    const remainingSlots = MAX_HONOREE_POSTERS - honorees.length;
    if (remainingSlots <= 0) {
      flashHonoreesStatus(`Tối đa ${MAX_HONOREE_POSTERS} poster thành viên.`);
      return;
    }
    setHonoreesSaving(true);
    try {
      const selected = files.slice(0, remainingSlots);
      const uploaded = [];
      for (const file of selected) {
        const compressed = await compressFacepassImageFile(
          file,
          1440,
          0.85,
          ''
        );
        uploaded.push({
          id: compressed.id,
          src: compressed.src,
          name: compressed.label,
          achievement: '',
        });
      }
      if (uploaded.length > 0) {
        const nextList = [...honorees, ...uploaded];
        await persistHonorees(nextList, `Đã tải lên ${uploaded.length} poster vinh danh`);
      }
    } catch (err) {
      flashHonoreesStatus(err?.message || 'Không thể tải poster lên.');
    } finally {
      setHonoreesSaving(false);
    }
  };

  const handleAddHonoreeUrl = async (e) => {
    e.preventDefault();
    const cleanUrl = String(honoreeUrlInput || '').trim();
    if (!/^https?:\/\//i.test(cleanUrl)) {
      flashHonoreesStatus('Đường dẫn ảnh phải bắt đầu bằng http:// hoặc https://');
      return;
    }
    if (honorees.length >= MAX_HONOREE_POSTERS) {
      flashHonoreesStatus(`Tối đa ${MAX_HONOREE_POSTERS} poster thành viên.`);
      return;
    }
    const newItem = {
      id: `honoree-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      src: cleanUrl,
      name: String(honoreeNameInput || '').trim(),
      achievement: String(honoreeAchInput || '').trim(),
    };
    const nextList = [...honorees, newItem];
    setHonoreeUrlInput('');
    setHonoreeNameInput('');
    setHonoreeAchInput('');
    setShowHonoreeUrlForm(false);
    await persistHonorees(nextList, 'Đã thêm poster vinh danh');
  };

  const handleHonoreeFieldChange = (id, field, value) => {
    setHonorees((prev) => prev.map((item) => (item.id === id ? { ...item, [field]: value } : item)));
  };

  const handleMoveHonoree = async (index, dir) => {
    const target = index + dir;
    if (target < 0 || target >= honorees.length) return;
    const nextList = [...honorees];
    const [moved] = nextList.splice(index, 1);
    nextList.splice(target, 0, moved);
    await persistHonorees(nextList, 'Đã cập nhật thứ tự');
  };

  const handleRemoveHonoree = async (id) => {
    const nextList = honorees.filter((item) => item.id !== id);
    await persistHonorees(nextList, 'Đã xóa poster vinh danh');
  };

  const persistHeroSlides = async (nextSlides, feedbackLabel = 'Đã lưu & đồng bộ 3 ảnh nền') => {
    const normalized = parseHeroSlides(nextSlides);
    setHeroSlides(normalized);
    try {
      localStorage.setItem(HERO_SLIDES_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      flashHeroStatus('Bộ nhớ trình duyệt đã đầy, đang đồng bộ lên máy chủ...');
    }

    if (!supabase) {
      flashHeroStatus(feedbackLabel);
      return true;
    }

    setHeroSlidesSaving(true);
    try {
      const { error } = await supabase.from('system_settings').upsert({
        key: HERO_SLIDES_SETTING_KEY,
        value: JSON.stringify(normalized),
        updated_at: new Date().toISOString(),
      });
      if (error) {
        flashHeroStatus(`Đã lưu trên máy (chưa đồng bộ: ${error.message})`);
        return false;
      }
      flashHeroStatus(feedbackLabel);
      return true;
    } catch {
      flashHeroStatus('Đã lưu trên thiết bị');
      return false;
    } finally {
      setHeroSlidesSaving(false);
    }
  };

  const handleUploadHeroSlideFile = async (slotIdx, file) => {
    if (!file) return;
    setHeroSlidesSaving(true);
    try {
      const fallback = DEFAULT_HERO_SLIDES[slotIdx] || DEFAULT_HERO_SLIDES[0];
      const compressed = await compressFacepassImageFile(
        file,
        1600,
        0.84,
        fallback.caption
      );
      const nextSlides = heroSlides.map((slide, idx) =>
        idx === slotIdx
          ? {
              ...slide,
              src: compressed.src,
              alt: `Ảnh nền ${idx + 1}: ${slide.caption || compressed.label}`,
            }
          : slide
      );
      setHeroSlideIndex(slotIdx);
      await persistHeroSlides(nextSlides, `Đã cập nhật ảnh nền 0${slotIdx + 1}`);
    } catch (err) {
      flashHeroStatus(err?.message || 'Không thể tải ảnh nền lên.');
    } finally {
      setHeroSlidesSaving(false);
    }
  };

  const handleApplyHeroSlideUrl = async (slotIdx, e) => {
    e.preventDefault();
    const cleanUrl = String(heroUrlInputs[slotIdx] || '').trim();
    if (!/^https?:\/\//i.test(cleanUrl)) {
      flashHeroStatus('Đường dẫn ảnh nền phải bắt đầu bằng http:// hoặc https://');
      return;
    }
    const nextSlides = heroSlides.map((slide, idx) =>
      idx === slotIdx
        ? {
            ...slide,
            src: cleanUrl,
            alt: `Ảnh nền ${idx + 1}: ${slide.caption}`,
          }
        : slide
    );
    setHeroUrlInputs((prev) => prev.map((v, i) => (i === slotIdx ? '' : v)));
    setOpenHeroUrlSlot(null);
    setHeroSlideIndex(slotIdx);
    await persistHeroSlides(nextSlides, `Đã cập nhật ảnh nền 0${slotIdx + 1}`);
  };

  const handleResetHeroSlide = async (slotIdx) => {
    const fallback = DEFAULT_HERO_SLIDES[slotIdx] || DEFAULT_HERO_SLIDES[0];
    const nextSlides = heroSlides.map((slide, idx) => (idx === slotIdx ? fallback : slide));
    setHeroSlideIndex(slotIdx);
    await persistHeroSlides(nextSlides, `Đã khôi phục ảnh nền 0${slotIdx + 1} mặc định`);
  };

  const handleResetAllHeroSlides = async () => {
    setOpenHeroUrlSlot(null);
    setHeroUrlInputs(['', '', '']);
    setHeroSlideIndex(0);
    await persistHeroSlides(DEFAULT_HERO_SLIDES, 'Đã khôi phục cả 3 ảnh nền mặc định');
  };

  const revealMotion = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, y: 14 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.12 },
        transition: { duration: 0.45, ease: EASE_OUT },
      };

  const scrollToSection = (sectionId, focusCert = false) => {
    setActiveNavSection(sectionId);
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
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
      setCertResults((results || []).map(deepFreezeCert));
    }
  };

  // Load live certificate counter + support deep-link ?cert=CODE
  useEffect(() => {
    let active = true;
    fetchPublicCertificateStats().then((stats) => {
      if (active) setCertStats(stats);
    });

    try {
      const params = new URLSearchParams(window.location.search);
      const deepCert = (params.get('cert') || '').trim();
      if (deepCert) {
        setCertQuery(deepCert);
        handleCertSearch(deepCert);
        setTimeout(() => {
          document.getElementById('nitek-certificates')?.scrollIntoView({
            behavior: prefersReduced ? 'auto' : 'smooth',
            block: 'start',
          });
        }, 280);
      }
    } catch {
      // ignore invalid URL search
    }

    return () => {
      active = false;
    };
  }, []);

  // Track visible section in floating anchor rail
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const sectionIds = SECTION_NAV_ITEMS.map((item) => item.id);
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target?.id) {
          setActiveNavSection(visible[0].target.id);
        }
      },
      { rootMargin: '-25% 0px -55% 0px', threshold: [0.1, 0.35] }
    );

    sectionIds.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, []);

  // Morph sticky index bar into floating capsule dock after scrolling past hero ledger
  useEffect(() => {
    const checkDocked = () => {
      const rect = indexSentinelRef.current?.getBoundingClientRect();
      if (!rect) return;
      const next = rect.top <= 76;
      setIsIndexDocked((prev) => (prev === next ? prev : next));
    };
    checkDocked();
    window.addEventListener('scroll', checkDocked, { passive: true });
    window.addEventListener('resize', checkDocked, { passive: true });
    return () => {
      window.removeEventListener('scroll', checkDocked);
      window.removeEventListener('resize', checkDocked);
    };
  }, []);

  // Auto-center active nav pill horizontally without vertical page jumps
  useEffect(() => {
    const container = navLinksRef.current;
    const activeBtn = container?.querySelector(`[data-nav-id="${activeNavSection}"]`);
    if (container && activeBtn && container.scrollWidth > container.clientWidth) {
      const targetLeft =
        activeBtn.offsetLeft - container.clientWidth / 2 + activeBtn.offsetWidth / 2;
      container.scrollTo({
        left: Math.max(0, targetLeft),
        behavior: prefersReduced ? 'auto' : 'smooth',
      });
    }
  }, [activeNavSection, prefersReduced]);

  const handleHeroTouchStart = (e) => {
    const touch = e.touches?.[0];
    if (!touch) return;
    heroTouchRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleHeroTouchEnd = (e) => {
    const start = heroTouchRef.current;
    heroTouchRef.current = null;
    const touch = e.changedTouches?.[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) > 38 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      setHeroSlideIndex((prev) =>
        dx < 0
          ? (prev + 1) % heroSlides.length
          : (prev - 1 + heroSlides.length) % heroSlides.length
      );
    }
  };

  const handleLightboxTouchStart = (e) => {
    const touch = e.touches?.[0];
    if (!touch) return;
    lightboxTouchRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleLightboxTouchEnd = (e) => {
    const start = lightboxTouchRef.current;
    lightboxTouchRef.current = null;
    const touch = e.changedTouches?.[0];
    if (!start || !touch || !lightboxState || lightboxState.items.length <= 1) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      const total = lightboxState.items.length;
      setLightboxState((prev) =>
        prev
          ? {
              ...prev,
              index: dx < 0 ? (prev.index + 1) % total : (prev.index - 1 + total) % total,
            }
          : null
      );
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

  const currentHeroSlide = heroSlides[heroSlideIndex] || heroSlides[0] || DEFAULT_HERO_SLIDES[0];

  // Keyboard navigation for photo lightbox
  useEffect(() => {
    if (!lightboxState) return undefined;
    const total = lightboxState.items.length;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setLightboxState(null);
      } else if (total > 1 && e.key === 'ArrowRight') {
        setLightboxState((prev) => (prev ? { ...prev, index: (prev.index + 1) % total } : null));
      } else if (total > 1 && e.key === 'ArrowLeft') {
        setLightboxState((prev) => (prev ? { ...prev, index: (prev.index - 1 + total) % total } : null));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxState]);

  return (
    <div className="nitek-landing">
      {!prefersReduced && (
        <motion.div
          className="nitek-viewport-progress"
          style={{ scaleX: smoothScrollProgress }}
          aria-hidden="true"
        />
      )}

      {/* FULL-BLEED TOP HERO BACKGROUND STAGE */}
      <motion.section
        className="nitek-hero"
        aria-labelledby="nitek-hero-heading"
        initial={prefersReduced ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.48, ease: EASE_OUT }}
      >
        <motion.div
          ref={heroFrameRef}
          className="nitek-hero-banner"
          style={prefersReduced ? undefined : { clipPath: heroBannerClip, scale: heroBannerScale }}
          onTouchStart={handleHeroTouchStart}
          onTouchEnd={handleHeroTouchEnd}
        >
          <motion.div
            className="nitek-hero-bg-layer"
            style={prefersReduced ? undefined : { y: heroParallaxY, scale: heroBgScale }}
          >
            <AnimatePresence initial={false}>
              <motion.img
                key={`${heroSlideIndex}-${currentHeroSlide.src.slice(-24)}`}
                src={currentHeroSlide.src}
                alt={currentHeroSlide.alt}
                className="nitek-hero-bg-img"
                initial={prefersReduced ? false : { opacity: 0, scale: 1.035 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={prefersReduced ? undefined : { opacity: 0 }}
                transition={{ duration: 1.15, ease: EASE_SETTLE }}
              />
            </AnimatePresence>
          </motion.div>

          <div className="nitek-hero-overlay">
            <div className="nitek-hero-inner">
              <motion.div
                className="nitek-hero-copyplate"
                style={
                  prefersReduced
                    ? undefined
                    : { y: heroCopyY, scale: heroCopyScale, opacity: heroCopyOpacity }
                }
              >
                <h1 id="nitek-hero-heading" className="nitek-hero-title">
                  CLB Robotics &amp; IoT NITEK
                </h1>
                <p className="nitek-hero-slogan">
                  “Nơi những đam mê công nghệ được đánh thức”
                </p>
                <p className="nitek-hero-place">
                  Phòng STEM Innovation · Trường THPT Nguyễn Huệ, TP.{'\u00A0'}Huế
                </p>

                <div className="nitek-cta-row">
                  <button
                    id="btn-hero-join-nitek"
                    type="button"
                    className="nitek-btn-hero-luxury"
                    onClick={() => setShowJoinModal(true)}
                  >
                    Đăng ký tham gia <IconArrowUpRight size={15} />
                  </button>
                  <button
                    id="btn-hero-explore-projects"
                    type="button"
                    className="nitek-btn-hero-secondary"
                    onClick={() => scrollToSection('nitek-projects')}
                  >
                    Khám phá dự án
                  </button>
                </div>
              </motion.div>

              <motion.div
                className="nitek-hero-nav-arrows"
                role="group"
                aria-label="Điều hướng ảnh nền CLB NITEK"
                style={prefersReduced ? undefined : { opacity: heroCopyOpacity }}
              >
                <button
                  id="btn-hero-prev-slide"
                  type="button"
                  className="nitek-hero-arrow-btn"
                  aria-label="Ảnh nền trước"
                  onClick={() =>
                    setHeroSlideIndex((prev) => (prev - 1 + heroSlides.length) % heroSlides.length)
                  }
                >
                  <svg
                    width={20}
                    height={20}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <line x1="19" y1="12" x2="5" y2="12" />
                    <polyline points="12 19 5 12 12 5" />
                  </svg>
                </button>
                <button
                  id="btn-hero-next-slide"
                  type="button"
                  className="nitek-hero-arrow-btn"
                  aria-label="Ảnh nền tiếp theo"
                  onClick={() => setHeroSlideIndex((prev) => (prev + 1) % heroSlides.length)}
                >
                  <svg
                    width={20}
                    height={20}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <line x1="5" y1="12" x2="19" y2="12" />
                    <polyline points="12 5 19 12 12 19" />
                  </svg>
                </button>
              </motion.div>
            </div>
          </div>
        </motion.div>

        <div className="nitek-hero-ledger">
          <div className="nitek-hero-session-inline">
            <div className="nitek-hero-session-copy">
              <span className="nitek-hero-session-title">
                {nextSession ? nextSession.title : 'Sinh hoạt định kỳ tại Phòng STEM'}
              </span>
              <span className="nitek-hero-session-status">
                {sessionStatus?.label || 'Sinh hoạt định kỳ'}
              </span>
            </div>
            <div className="nitek-hero-ledger-actions">
              <button
                type="button"
                className="nitek-btn-link"
                onClick={() => scrollToSection('nitek-members')}
              >
                Lấy mã QR điểm danh <IconArrowUpRight size={14} />
              </button>
              {isAdminOrReception && (
                <button
                  id="btn-toggle-hero-slides-admin"
                  type="button"
                  className="nitek-btn-outline nitek-btn-compact"
                  aria-expanded={showHeroAdminEditor}
                  aria-controls="nitek-hero-admin-panel"
                  onClick={() => setShowHeroAdminEditor((prev) => !prev)}
                >
                  <IconSettings size={14} />
                  <span>{showHeroAdminEditor ? 'Đóng chỉnh sửa nền' : 'Đổi 3 ảnh nền'}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {isAdminOrReception && showHeroAdminEditor && (
          <div id="nitek-hero-admin-panel" className="nitek-hero-admin-wrap">
            <div className="nitek-hero-admin-head">
              <div className="nitek-hero-admin-title-group">
                <h2 className="nitek-hero-admin-title">
                  Quản trị 3 ảnh nền đầu trang (chuyển mượt mỗi 7 giây)
                </h2>
                {heroSlidesStatusMsg && (
                  <span className="nitek-hero-admin-status" role="status" aria-live="polite">
                    {heroSlidesStatusMsg}
                  </span>
                )}
              </div>

              <div className="nitek-hero-admin-head-actions">
                <button
                  type="button"
                  className="nitek-btn-outline nitek-btn-compact"
                  disabled={heroSlidesSaving}
                  onClick={handleResetAllHeroSlides}
                >
                  <IconTrash size={14} />
                  <span>Khôi phục cả 3 mặc định</span>
                </button>
              </div>
            </div>

            <div className="nitek-hero-admin-grid">
              {heroSlides.map((slide, idx) => {
                const defaultSlide = DEFAULT_HERO_SLIDES[idx];
                const isCustom = slide.src !== defaultSlide.src;
                const isActive = heroSlideIndex === idx;
                return (
                  <div
                    key={slide.id}
                    className={`nitek-hero-admin-slot ${isActive ? 'is-active' : ''}`}
                  >
                    <div className="nitek-hero-admin-slot-head">
                      <button
                        type="button"
                        className="nitek-hero-admin-slot-select"
                        onClick={() => setHeroSlideIndex(idx)}
                      >
                        Ảnh nền 0{idx + 1}
                        {isActive ? ' · Đang xem' : ''}
                      </button>
                      {isCustom && (
                        <button
                          type="button"
                          className="nitek-hero-admin-slot-reset"
                          disabled={heroSlidesSaving}
                          onClick={() => handleResetHeroSlide(idx)}
                        >
                          Mặc định
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      className="nitek-hero-admin-thumb"
                      onClick={() => setHeroSlideIndex(idx)}
                      aria-label={`Xem trước ảnh nền ${idx + 1}: ${slide.caption}`}
                    >
                      <img src={slide.src} alt={slide.alt} />
                    </button>

                    <input
                      ref={(el) => {
                        heroFileInputRefs.current[idx] = el;
                      }}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      hidden
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) {
                          handleUploadHeroSlideFile(idx, file);
                        }
                      }}
                    />

                    <div className="nitek-hero-admin-slot-actions">
                      <button
                        type="button"
                        className="nitek-btn-outline nitek-btn-compact"
                        disabled={heroSlidesSaving}
                        onClick={() => heroFileInputRefs.current[idx]?.click()}
                      >
                        <IconUpload size={14} />
                        <span>Tải ảnh lên</span>
                      </button>
                      <button
                        type="button"
                        className="nitek-btn-outline nitek-btn-compact"
                        disabled={heroSlidesSaving}
                        onClick={() =>
                          setOpenHeroUrlSlot((prev) => (prev === idx ? null : idx))
                        }
                      >
                        <IconPlus size={14} />
                        <span>Dán URL</span>
                      </button>
                    </div>

                    {openHeroUrlSlot === idx && (
                      <form
                        className="nitek-hero-admin-url-form"
                        onSubmit={(e) => handleApplyHeroSlideUrl(idx, e)}
                      >
                        <input
                          type="url"
                          className="nitek-hero-admin-input"
                          value={heroUrlInputs[idx] || ''}
                          placeholder="https://example.com/anh-nen.jpg"
                          required
                          onChange={(e) => {
                            const val = e.target.value;
                            setHeroUrlInputs((prev) =>
                              prev.map((item, i) => (i === idx ? val : item))
                            );
                          }}
                        />
                        <div className="nitek-hero-admin-url-actions">
                          <button
                            type="submit"
                            className="nitek-btn-primary nitek-btn-compact"
                            disabled={heroSlidesSaving}
                          >
                            <IconCheck size={14} />
                            <span>Áp dụng</span>
                          </button>
                          <button
                            type="button"
                            className="nitek-btn-outline nitek-btn-compact"
                            onClick={() => setOpenHeroUrlSlot(null)}
                          >
                            <IconX size={14} />
                            <span>Hủy</span>
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </motion.section>

      {/* Editorial Section Index Bar */}
      <div ref={indexSentinelRef} className="nitek-index-sentinel" aria-hidden="true" />
      <nav
        className={`nitek-index-bar ${isIndexDocked ? 'is-docked' : ''}`}
        aria-label="Mục lục trang CLB NITEK"
      >
        <div ref={navLinksRef} className="nitek-index-links">
          {SECTION_NAV_ITEMS.map((item) => {
            const isActive = activeNavSection === item.id;
            return (
              <button
                key={item.id}
                data-nav-id={item.id}
                type="button"
                className={`nitek-index-btn ${isActive ? 'is-active' : ''}`}
                onClick={() => scrollToSection(item.id, Boolean(item.isCert))}
              >
                <span>
                  {item.label}
                  {item.isMembers ? ` (${members.length})` : ''}
                </span>
                {isActive && (
                  <motion.span
                    layoutId="nitek-index-underline"
                    className="nitek-index-underline"
                    transition={{ duration: 0.24, ease: EASE_OUT }}
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="nitek-anchor-actions">
          {hasActiveEvents && onSwitchToEvents && (
            <button
              type="button"
              className="nitek-btn-utility"
              onClick={onSwitchToEvents}
            >
              Cổng Sự Kiện <IconArrowUpRight size={13} />
            </button>
          )}
          {isAdminOrReception && onOpenModeSettings && (
            <button
              id="btn-landing-mode-settings"
              type="button"
              className="nitek-btn-utility"
              onClick={onOpenModeSettings}
            >
              <IconSettings size={13} /> Cài đặt chế độ
            </button>
          )}
        </div>
      </nav>

      {/* MANIFESTO & TECHNICAL DISCIPLINES (Warm Archival Surface) */}
      <motion.section
        id="nitek-pillars"
        className="nitek-band nitek-band--surface"
        aria-labelledby="nitek-pillars-heading"
        {...revealMotion}
      >
        <div className="nitek-manifesto-block">
          <h2 id="nitek-pillars-heading" className="nitek-manifesto-title">
            Từ bản vẽ nguyên lý đến <em>phần cứng vận hành</em>
          </h2>
          <ScrollScrubText
            className="nitek-manifesto-lead"
            text={
              'Tạo môi trường thực chiến để học sinh tiếp cận công nghệ mới, rèn luyện tư duy logic, làm việc nhóm và đưa kỹ thuật vào giải quyết những bài toán thực tế ngay trong trường\u00A0học.'
            }
          />
        </div>

        <div ref={pillarsListRef} className="nitek-specimen-list">
          {TECHNICAL_PILLARS.map((pillar, idx) => (
            <motion.article
              key={pillar.title}
              className="nitek-specimen-row"
              initial={prefersReduced ? false : { opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.14 }}
              transition={{ duration: 0.5, delay: Math.min(idx * 0.06, 0.2), ease: EASE_SETTLE }}
            >
              <h3 className="nitek-specimen-title">{pillar.title}</h3>
              <p className="nitek-specimen-desc">{pillar.description}</p>
              <div className="nitek-specimen-tools">{pillar.tags.join(' · ')}</div>
              {!prefersReduced && (
                <DisciplineMorphRule
                  progress={smoothPillarsProgress}
                  range={[idx * 0.24, Math.min(1, idx * 0.24 + 0.44)]}
                />
              )}
            </motion.article>
          ))}
        </div>
      </motion.section>

      {/* FEATURED PROJECTS SECTION (Asymmetric 7/5 Editorial Spreads) */}
      <motion.section
        id="nitek-projects"
        className="nitek-band"
        aria-labelledby="nitek-projects-heading"
        {...revealMotion}
      >
        <div className="nitek-section-head">
          <h2 id="nitek-projects-heading" className="nitek-section-title">
            Dự án thực nghiệm &amp; <em>Hoạt động STEM</em>
          </h2>
          <p className="nitek-section-sub">
            Những chương trình workshop, đề tài KHKT và sân chơi công nghệ tiêu biểu của CLB{'\u00A0'}NITEK.
          </p>
        </div>

        <div className="nitek-project-rows">
          {FEATURED_PROJECTS.map((proj, index) => (
            <article
              key={proj.title}
              className={`nitek-project-row ${
                index === 0
                  ? 'nitek-project-row--lead'
                  : index % 2 === 1
                    ? 'nitek-project-row--reverse'
                    : 'nitek-project-row--wide'
              }`}
            >
              {proj.image ? (
                <ScrollParallaxMedia
                  src={proj.image}
                  alt={proj.imageAlt || proj.title}
                  className="nitek-project-media"
                  imgClassName="nitek-project-img"
                  parallaxPct={4}
                />
              ) : (
                <FacepassProjectMedia
                  images={facepassImages}
                  slideIndex={facepassSlideIndex}
                  onSelectSlide={setFacepassSlideIndex}
                  onOpenLightbox={(idx) =>
                    setLightboxState({
                      items: facepassImages.map((img) => ({
                        src: img.src,
                        alt: img.label || 'Hệ thống điểm danh nhận diện khuôn mặt Facepass',
                        context: 'Thị giác máy tính & Sinh trắc học · CLB NITEK',
                        title: 'Hệ thống điểm danh nhận diện khuôn mặt Facepass',
                        caption: img.label || 'Hình ảnh triển khai thực tế hệ thống Facepass.',
                      })),
                      index: idx,
                    })
                  }
                  prefersReduced={prefersReduced}
                  isAdminOrReception={isAdminOrReception}
                  saving={facepassSaving}
                  statusMsg={facepassStatusMsg}
                  onUploadFiles={handleUploadFacepassFiles}
                  onAddUrl={handleAddFacepassUrl}
                  onRemoveCurrent={handleRemoveFacepassImage}
                />
              )}

              <div className="nitek-project-copy">
                <h3 className="nitek-project-title">{proj.title}</h3>
                <div className="nitek-project-context">{proj.context}</div>
                <p className="nitek-project-desc">{proj.description}</p>

                <div className="nitek-spec-rows">
                  {proj.specs.map((sp) => (
                    <div key={sp.key} className="nitek-meta-row">
                      <span className="nitek-meta-key">{sp.key}</span>
                      <span className="nitek-meta-val">{sp.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </article>
          ))}
        </div>
      </motion.section>

      {/* ACHIEVEMENTS SECTION (Full-Bleed Deep NITEK Midnight Band) */}
      <motion.section
        ref={achievementsBandRef}
        id="nitek-achievements"
        className="nitek-band nitek-band--navy nitek-morph-bleed-band"
        aria-labelledby="nitek-achievements-heading"
        style={
          prefersReduced
            ? undefined
            : { clipPath: achievementsClip, scale: achievementsScale }
        }
      >
        <div className="nitek-band-inner">
          <div className="nitek-section-head">
            <h2 id="nitek-achievements-heading" className="nitek-section-title">
              Dấu ấn đấu trường Robotics &amp; <em>Học thuật 2026–2027</em>
            </h2>
            <p className="nitek-section-sub">
              Thành tích nổi bật của đội tuyển Robotics và các thành viên NITEK được ghi nhận trên Fanpage chính thức của{'\u00A0'}CLB.
            </p>
          </div>

          <div className="nitek-achievement-top">
            <ScrollParallaxMedia
              src={roboticsFinalsImg}
              alt="Hai đội NITEK PRIME và NITEK ULTIMATE vào Vòng Chung kết Cuộc thi Sáng tạo Robotics TP. Huế 2026"
              className="nitek-achievement-frame"
              parallaxPct={3.5}
            />

            <div className="nitek-achievement-copy">
              <h3 className="nitek-achievement-subhead">
                Hai đội tuyển NITEK tiến vào Vòng Chung kết Robotics Thành phố Huế
              </h3>
              <p className="nitek-achievement-desc">
                Vượt qua vòng tranh tài kịch tính với chủ đề “New Era — Kỷ nguyên vươn mình” do Thành Đoàn Huế và Trường ĐH Khoa học — ĐH Huế tổ chức, hai đại diện CLB NITEK giành vé bước vào Vòng Chung kết (12–13/12/2026).
              </p>
              <div className="nitek-achievement-teams">
                <span className="nitek-team-code">R3_001 · NITEK PRIME</span>
                <span className="nitek-team-code">R3_002 · NITEK ULTIMATE</span>
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* HONOREES SECTION (Vinh danh — Adaptive 1 to 4 Member Posters + Admin Upload) */}
      <motion.section
        id="nitek-honorees"
        className="nitek-band"
        aria-labelledby="nitek-honorees-heading"
        {...revealMotion}
      >
        <div className="nitek-section-head">
          <h2 id="nitek-honorees-heading" className="nitek-section-title">
            Vinh danh <em>Gương mặt tiêu biểu</em>
          </h2>
          <p className="nitek-section-sub">
            Tôn vinh những thành viên có đóng góp xuất sắc trong nghiên cứu kỹ thuật, thi đấu Robotics và hoạt động phong trào của CLB{'\u00A0'}NITEK.
          </p>
        </div>

        {honorees.length > 0 ? (
          <div className="nitek-honorees-grid" data-count={honorees.length}>
            {honorees.map((item, idx) => (
              <motion.div
                key={item.id}
                className="nitek-honoree-item"
                initial={prefersReduced ? false : { opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.12 }}
                transition={{ duration: 0.5, delay: Math.min(idx * 0.06, 0.2), ease: EASE_SETTLE }}
              >
                <button
                  type="button"
                  className="nitek-honoree-poster-btn"
                  onClick={() =>
                    setLightboxState({
                      items: honorees.map((h, hIdx) => ({
                        src: h.src,
                        alt: h.name ? `Poster vinh danh ${h.name}` : `Poster vinh danh thành viên NITEK ${hIdx + 1}`,
                        context: 'Vinh danh thành viên · CLB Robotics & IoT NITEK',
                        title: h.name || `Thành viên tiêu biểu #${hIdx + 1}`,
                        caption: h.achievement || 'Thành viên có thành tích và đóng góp nổi bật của CLB NITEK.',
                      })),
                      index: idx,
                    })
                  }
                  aria-label={
                    item.name
                      ? `Phóng to poster vinh danh: ${item.name}`
                      : `Phóng to poster vinh danh thành viên ${idx + 1}`
                  }
                >
                  <img
                    src={item.src}
                    alt={item.name ? `Poster vinh danh ${item.name}` : `Poster vinh danh NITEK ${idx + 1}`}
                    className="nitek-honoree-poster-img"
                    loading="lazy"
                  />
                </button>

                {(item.name || item.achievement) && !isAdminOrReception && (
                  <div className="nitek-honoree-meta">
                    {item.name && <div className="nitek-leader-name">{item.name}</div>}
                    {item.achievement && (
                      <div className="nitek-leader-role is-president">{item.achievement}</div>
                    )}
                  </div>
                )}

                {isAdminOrReception && (
                  <div className="nitek-honoree-edit-box">
                    <input
                      type="text"
                      className="nitek-honoree-field"
                      placeholder="Họ và tên (tùy chọn)"
                      value={item.name}
                      onChange={(e) => handleHonoreeFieldChange(item.id, 'name', e.target.value)}
                    />
                    <input
                      type="text"
                      className="nitek-honoree-field"
                      placeholder="Danh hiệu / Thành tích (tùy chọn)"
                      value={item.achievement}
                      onChange={(e) => handleHonoreeFieldChange(item.id, 'achievement', e.target.value)}
                    />
                    <div className="nitek-honoree-actions">
                      <button
                        type="button"
                        className="nitek-btn-utility"
                        disabled={honoreesSaving}
                        onClick={() => persistHonorees(honorees, 'Đã lưu thông tin poster')}
                      >
                        <IconCheck size={13} /> Lưu
                      </button>
                      {honorees.length > 1 && (
                        <>
                          <button
                            type="button"
                            className="nitek-btn-utility"
                            disabled={honoreesSaving || idx === 0}
                            onClick={() => handleMoveHonoree(idx, -1)}
                            aria-label="Di chuyển sang trái"
                          >
                            ←
                          </button>
                          <button
                            type="button"
                            className="nitek-btn-utility"
                            disabled={honoreesSaving || idx === honorees.length - 1}
                            onClick={() => handleMoveHonoree(idx, 1)}
                            aria-label="Di chuyển sang phải"
                          >
                            →
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="nitek-btn-utility nitek-btn-utility--danger"
                        disabled={honoreesSaving}
                        onClick={() => handleRemoveHonoree(item.id)}
                      >
                        <IconTrash size={13} /> Xóa
                      </button>
                    </div>
                  </div>
                )}
              </motion.div>
            ))}
          </div>
        ) : (
          <div className="nitek-honorees-empty">
            Chuyên mục cập nhật poster vinh danh các cá nhân tiêu biểu theo từng đợt hoạt động của CLB{'\u00A0'}NITEK.
          </div>
        )}

        {isAdminOrReception && (
          <div className="nitek-honorees-admin">
            <input
              ref={honoreeFileInputRef}
              id="input-honoree-posters"
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                const files = Array.from(e.target.files || []);
                if (files.length > 0) {
                  handleUploadHonoreePosters(files);
                }
                e.target.value = '';
              }}
            />

            <button
              id="btn-upload-honoree-poster"
              type="button"
              className="nitek-btn-primary nitek-btn-compact"
              disabled={honoreesSaving || honorees.length >= MAX_HONOREE_POSTERS}
              onClick={() => honoreeFileInputRef.current?.click()}
            >
              <IconUpload size={14} /> Tải poster vinh danh ({honorees.length}/{MAX_HONOREE_POSTERS})
            </button>

            <button
              type="button"
              className="nitek-btn-utility"
              disabled={honoreesSaving || honorees.length >= MAX_HONOREE_POSTERS}
              onClick={() => setShowHonoreeUrlForm((v) => !v)}
            >
              <IconPlus size={13} /> Thêm poster bằng link
            </button>

            {(honoreesSaving || honoreesStatusMsg) && (
              <span className="nitek-facepass-status">
                {honoreesSaving ? 'Đang lưu & đồng bộ...' : honoreesStatusMsg}
              </span>
            )}

            {showHonoreeUrlForm && (
              <form className="nitek-facepass-url-form" onSubmit={handleAddHonoreeUrl}>
                <input
                  type="url"
                  className="nitek-facepass-url-input"
                  placeholder="Dán link ảnh poster (https://...)"
                  value={honoreeUrlInput}
                  onChange={(e) => setHonoreeUrlInput(e.target.value)}
                  required
                />
                <input
                  type="text"
                  className="nitek-facepass-label-input"
                  placeholder="Họ và tên thành viên (tùy chọn)"
                  value={honoreeNameInput}
                  onChange={(e) => setHonoreeNameInput(e.target.value)}
                />
                <input
                  type="text"
                  className="nitek-facepass-label-input"
                  placeholder="Danh hiệu / Thành tích (tùy chọn)"
                  value={honoreeAchInput}
                  onChange={(e) => setHonoreeAchInput(e.target.value)}
                />
                <button type="submit" className="nitek-btn-primary nitek-btn-compact" disabled={honoreesSaving}>
                  Thêm poster
                </button>
                <button
                  type="button"
                  className="nitek-btn-utility"
                  onClick={() => setShowHonoreeUrlForm(false)}
                >
                  Đóng
                </button>
              </form>
            )}
          </div>
        )}
      </motion.section>

      {/* EDITORIAL CONTACT-SHEET PHOTO ARCHIVE (Zero Captions Under Photos) */}
      <motion.section
        id="nitek-gallery"
        className="nitek-band nitek-band--surface"
        aria-labelledby="nitek-gallery-heading"
        {...revealMotion}
      >
        <div className="nitek-section-head">
          <h2 id="nitek-gallery-heading" className="nitek-section-title">
            Tư liệu thực tế tại <em>Phòng STEM &amp; Workshop</em>
          </h2>
          <div className="nitek-gallery-lead">
            <p className="nitek-section-sub" style={{ justifySelf: 'start' }}>
              Khoảnh khắc giảng dạy, lắp ráp và thi đấu lưu lại từ Fanpage chính thức CLB Robotics &amp; IoT NITEK. Bấm vào từng khung hình để xem chú thích chi{'\u00A0'}tiết.
            </p>
            <a
              href={FANPAGE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="nitek-btn-link"
            >
              <IconFacebook size={15} color="var(--nitek-blue-ink)" /> Xem toàn bộ trên Fanpage NITEK <IconArrowUpRight size={14} />
            </a>
          </div>
        </div>

        <div className="nitek-contact-sheet">
          {GALLERY_ITEMS.map((item, idx) => (
            <motion.button
              key={item.id}
              type="button"
              onClick={() => setLightboxState({ items: GALLERY_ITEMS, index: idx })}
              className={`nitek-sheet-frame nitek-sheet-frame--${idx + 1}`}
              aria-label={`Phóng to ảnh: ${item.title}`}
              initial={prefersReduced ? false : { opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.12 }}
              transition={{ duration: 0.48, delay: Math.min(idx * 0.045, 0.2), ease: EASE_SETTLE }}
              whileTap={prefersReduced ? undefined : { scale: 0.99 }}
            >
              <img
                src={item.src}
                alt={item.alt}
                className="nitek-sheet-img"
                loading="lazy"
              />
            </motion.button>
          ))}
        </div>
      </motion.section>

      {/* ORGANIZATION STRUCTURE (Ban Cố vấn, Ban Chủ nhiệm & 3 Departments) */}
      <motion.section
        id="nitek-team"
        className="nitek-band"
        aria-labelledby="nitek-team-heading"
        {...revealMotion}
      >
        <div className="nitek-section-head">
          <h2 id="nitek-team-heading" className="nitek-section-title">
            Ban Cố vấn, Ban Chủ nhiệm &amp; <em>Cơ cấu tổ chức</em>
          </h2>
          <p className="nitek-section-sub">
            Định hướng bởi thầy cô Ban Cố vấn, dẫn dắt bởi Ban Chủ nhiệm nhiệm kỳ 2025–2026 và vận hành qua 3 ban chuyên{'\u00A0'}trách.
          </p>
        </div>

        <div className="nitek-org-stack">
          {/* Tier A: Ban Cố vấn */}
          <div>
            <div className="nitek-advisory-split">
              <button
                type="button"
                className="nitek-advisory-poster-btn"
                onClick={() => setLightboxState({ items: ADVISORY_LIGHTBOX_ITEMS, index: 0 })}
                aria-label="Phóng to ảnh Ban Cố vấn CLB NITEK"
              >
                <img
                  src={ADVISORY_BOARD.poster}
                  alt={ADVISORY_BOARD.posterAlt}
                  loading="lazy"
                />
              </button>

              <div className="nitek-advisory-body">
                <h3 className="nitek-tier-title">{ADVISORY_BOARD.title}</h3>
                <p className="nitek-advisory-desc">{ADVISORY_BOARD.description}</p>

                <div className="nitek-advisory-list">
                  {ADVISORY_BOARD.members.map((advisor) => (
                    <div key={advisor.name} className="nitek-advisory-row">
                      <div>
                        <div className="nitek-advisory-name">{advisor.name}</div>
                        <div className="nitek-advisory-detail">{advisor.detail}</div>
                      </div>
                      <span className="nitek-role-note">{advisor.role}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Tier B: Ban Chủ nhiệm (Nhiệm kỳ 2025-2026) */}
          <div>
            <div className="nitek-tier-head">
              <h3 className="nitek-tier-title">Ban Chủ nhiệm nhiệm kỳ 2025–2026</h3>
              <span className="nitek-tier-sub">Bốn gương mặt nòng cốt điều phối hoạt động và kỹ thuật CLB</span>
            </div>

            <div className="nitek-exec-grid">
              {EXECUTIVE_BOARD.map((leader, idx) => (
                <motion.button
                  key={leader.id}
                  type="button"
                  onClick={() => setLightboxState({ items: EXECUTIVE_LIGHTBOX_ITEMS, index: idx })}
                  className="nitek-leader-card"
                  aria-label={`Phóng to ảnh ${leader.role} ${leader.name}`}
                  initial={prefersReduced ? false : { opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.12 }}
                  transition={{ duration: 0.5, delay: Math.min(idx * 0.06, 0.22), ease: EASE_SETTLE }}
                  whileTap={prefersReduced ? undefined : { scale: 0.99 }}
                >
                  <div className="nitek-leader-media">
                    <img
                      src={leader.src}
                      alt={leader.alt}
                      className="nitek-leader-img"
                      loading="lazy"
                    />
                  </div>
                  <div className="nitek-leader-meta">
                    <div className="nitek-leader-name">{leader.name}</div>
                    <div className={`nitek-leader-role ${leader.isPresident ? 'is-president' : ''}`}>
                      {leader.role} · {leader.detail}
                    </div>
                  </div>
                </motion.button>
              ))}
            </div>
          </div>

          {/* Tier C: 3 Ban chuyên trách */}
          <div>
            <div className="nitek-tier-head nitek-tier-head--flush nitek-tier-head--prominent">
              <h3 className="nitek-tier-title">Ba ban chuyên trách</h3>
              <span className="nitek-tier-sub">Nghiên cứu kỹ thuật, hậu cần thiết bị và truyền thông</span>
            </div>

            <div className="nitek-dept-ledger">
              {DEPARTMENTS.map((dept) => {
                const isOpen = openDeptCode === dept.code;
                const panelId = `nitek-dept-panel-${dept.code}`;
                return (
                  <div
                    key={dept.code}
                    className={`nitek-dept-row ${isOpen ? 'is-open' : ''}`}
                  >
                    <button
                      type="button"
                      className="nitek-dept-trigger"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() =>
                        setOpenDeptCode((prev) => (prev === dept.code ? null : dept.code))
                      }
                    >
                      <span className="nitek-dept-name">{dept.name}</span>
                      <span className="nitek-dept-scope">{dept.summary}</span>
                      <span className="nitek-dept-meta">
                        <span className="nitek-dept-lead">Trưởng ban: {dept.lead}</span>
                        <span className="nitek-dept-toggle">
                          {isOpen ? (
                            <>
                              Thu gọn <IconChevronUp size={14} />
                            </>
                          ) : (
                            <>
                              Nhân sự <IconChevronDown size={14} />
                            </>
                          )}
                        </span>
                      </span>
                    </button>

                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          id={panelId}
                          className="nitek-dept-detail"
                          initial={prefersReduced ? false : { height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={prefersReduced ? undefined : { height: 0, opacity: 0 }}
                          transition={{ duration: 0.24, ease: EASE_OUT }}
                        >
                          <div
                            className={`nitek-dept-detail-inner ${
                              dept.groups.length > 1 ? 'is-multi' : 'is-single'
                            }`}
                          >
                            {dept.groups.length > 1 ? (
                              dept.groups.map((g) => (
                                <div key={g.label} className="nitek-dept-subcol">
                                  <span className="nitek-dept-group-title">{g.label}</span>
                                  <span className="nitek-dept-group-sub">
                                    {g.lead ? (
                                      <>
                                        Trưởng: <strong>{g.lead}</strong> · {g.members}
                                      </>
                                    ) : (
                                      g.members
                                    )}
                                  </span>
                                </div>
                              ))
                            ) : (
                              <>
                                <span className="nitek-dept-group-label">
                                  {dept.groups[0].label}
                                </span>
                                <span className="nitek-dept-group-members">
                                  {dept.groups[0].members}
                                </span>
                              </>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </motion.section>

      {/* CERTIFICATE VERIFICATION PORTAL */}
      <motion.section
        id="nitek-certificates"
        className="nitek-band nitek-band--alt"
        aria-labelledby="nitek-cert-heading"
        {...revealMotion}
      >
        <div className="nitek-cert-split">
          <div>
            <h2 id="nitek-cert-heading" className="nitek-section-title" style={{ marginBottom: 14 }}>
              Tra cứu &amp; Xác thực <em>Chứng nhận Điện tử</em>
            </h2>
            <p className="nitek-section-sub" style={{ justifySelf: 'start', marginBottom: 18 }}>
              Nhập mã chứng nhận (ví dụ <code style={{ fontFamily: 'var(--font-mono)' }}>N26-UTP1-5EEG</code>) hoặc họ và tên người nhận để đối chiếu trực tiếp với{' '}
              {certStats.validCount > 0
                ? `${certStats.validCount} chứng nhận hợp lệ trong cơ sở dữ liệu NITEK.`
                : 'cơ sở dữ liệu NITEK.'}
            </p>
            <button
              type="button"
              className="nitek-btn-outline"
              onClick={() => handleCertSearch('N26-UTP1-5EEG')}
              style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5, minHeight: 40, padding: '8px 14px' }}
            >
              Thử mã mẫu: N26-UTP1-5EEG
            </button>
          </div>

          <div>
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
              <div style={{ marginTop: 18, padding: 18, border: '1px dashed var(--nitek-line-strong)', borderRadius: 6, textAlign: 'center', color: 'var(--nitek-ink-muted)', fontSize: 13.5, background: 'var(--nitek-surface)' }}>
                Không tìm thấy chứng nhận phù hợp với từ khóa “<strong>{certQuery}</strong>”. Hãy kiểm tra lại mã chứng nhận hoặc họ tên đầy đủ.
              </div>
            )}

            <AnimatePresence>
              {certResults.map((cert) => (
                <TamperProofCertCard
                  key={cert.id}
                  cert={cert}
                  prefersReduced={prefersReduced}
                />
              ))}
            </AnimatePresence>
          </div>
        </div>
      </motion.section>

      {/* CLUB LIVE SCHEDULE, ABSENCE REQUESTS & MEMBER DIRECTORY */}
      <motion.section
        id="nitek-members"
        className="nitek-band"
        aria-labelledby="nitek-members-heading"
        {...revealMotion}
      >
        <div className="nitek-section-head">
          <h2 id="nitek-members-heading" className="nitek-section-title">
            Danh sách thành viên &amp; <em>Lịch sinh hoạt CLB</em>
          </h2>
          <p className="nitek-section-sub">
            Thành viên CLB tra cứu điểm chuyên cần, gửi đơn xin báo vắng và lấy mã QR điểm danh cá{'\u00A0'}nhân.
          </p>
        </div>

        {/* Next / Active Club Session Card */}
        <div className="nitek-session-ledger">
          <h3 style={{ fontSize: 22, fontWeight: 500, color: 'var(--nitek-ink-strong)', margin: '0 0 10px' }}>
            {nextSession ? nextSession.title : 'Chưa có lịch sinh hoạt được lên trước'}
          </h3>

          {sessionStatus && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
              <span
                className="nitek-session-badge"
                style={{
                  fontSize: 12,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: sessionStatus.isOpen ? 'var(--nitek-blue-soft)' : 'var(--nitek-surface-alt)',
                  color: sessionStatus.isOpen ? 'var(--nitek-blue-ink)' : 'var(--nitek-ink-muted)',
                  border: sessionStatus.isOpen ? '1px solid var(--nitek-blue-border)' : '1px solid var(--nitek-line-strong)',
                  padding: '3px 9px',
                  borderRadius: 2,
                  fontWeight: 600,
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    backgroundColor: sessionStatus.isOpen ? 'var(--nitek-blue-ink)' : 'var(--nitek-ink-muted)',
                    display: 'inline-block',
                  }}
                />
                {sessionStatus.label}
              </span>
              {sessionStatus.isOpen && <span className="realtime-dot" style={{ fontSize: 12 }}>LIVE REALTIME</span>}
              {nextSession && (
                nextSession.is_mandatory === false ? (
                  <span style={{ background: 'var(--nitek-surface-alt)', color: 'var(--nitek-ink-muted)', border: '1px solid var(--nitek-line-strong)', padding: '3px 9px', borderRadius: 2, fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <IconStar size={12} color="var(--nitek-ink-muted)" /> Buổi Tự Nguyện
                  </span>
                ) : (
                  <span style={{ background: 'var(--nitek-blue-soft)', color: 'var(--nitek-blue-ink)', border: '1px solid var(--nitek-blue-border)', padding: '3px 9px', borderRadius: 2, fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <IconPin size={12} color="var(--nitek-blue-ink)" /> Buổi Bắt Buộc
                  </span>
                )
              )}
            </div>
          )}

          {nextSession && (
            <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 13.5, color: 'var(--nitek-ink-muted)', marginTop: 8 }}>
              {nextSession.session_date && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <IconCalendar size={14} color="var(--nitek-blue-ink)" /> <strong>Ngày sinh hoạt:</strong> {new Date(nextSession.session_date).toLocaleDateString('vi-VN')}
                </span>
              )}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <IconClock size={14} color="var(--nitek-blue-ink)" /> <strong>Giờ sinh hoạt:</strong> <strong style={{ color: 'var(--nitek-blue-ink)' }}>{nextSession.start_time || '08:00'}</strong> (Trễ tối đa: {nextSession.grace_period_minutes ?? 15} phút)
              </span>
              {nextSession.location && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <IconMapPin size={14} color="var(--nitek-blue-ink)" /> <strong>Địa điểm:</strong> {nextSession.location}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Absence Requests Accordion (Flat Hairline Rows inside Single Ledger) */}
        <div className="nitek-session-ledger" style={{ padding: '16px 24px', marginBottom: 22 }}>
          <button
            type="button"
            className="nitek-absence-trigger"
            onClick={() => setIsAbsenceSectionOpen(!isAbsenceSectionOpen)}
            aria-expanded={isAbsenceSectionOpen}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--nitek-ink-strong)', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <IconFileText size={16} /> Trạng Thái Các Đơn Xin Báo Vắng Sinh Hoạt ({allAbsenceRequests.length})
              </span>
              <span style={{ display: 'inline-flex', gap: 10, fontSize: 12.5, alignItems: 'center' }}>
                {pendingCount > 0 && <span style={{ color: 'var(--nitek-ink-muted)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}><IconDot size={8} color="var(--nitek-ink-muted)" /> {pendingCount} chờ duyệt</span>}
                {approvedCount > 0 && <span style={{ color: 'var(--nitek-blue-ink)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}><IconDot size={8} color="var(--nitek-blue-ink)" /> {approvedCount} đã duyệt</span>}
                {rejectedCount > 0 && <span style={{ color: 'var(--nitek-danger-ink)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}><IconDot size={8} color="var(--nitek-danger-ink)" /> {rejectedCount} không chấp nhận</span>}
              </span>
            </div>

            <span
              className="btn btn-secondary btn-sm"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, padding: '4px 12px', fontWeight: 700 }}
            >
              {isAbsenceSectionOpen ? <>Thu gọn <IconChevronUp size={14} /></> : <>Xem chi tiết <IconChevronDown size={14} /></>}
            </span>
          </button>

          <AnimatePresence initial={false}>
            {isAbsenceSectionOpen && (
              <motion.div
                initial={prefersReduced ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={prefersReduced ? undefined : { opacity: 0, height: 0 }}
                transition={{ duration: 0.24, ease: EASE_OUT }}
                style={{ overflow: 'hidden' }}
              >
                <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--nitek-line)' }}>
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
                        onClick={() => setAbsenceFilterTab(tabItem.id)}
                      >
                        {tabItem.label}
                      </button>
                    ))}
                  </div>

                  {filteredAbsenceRequests.length === 0 ? (
                    <div style={{ padding: '16px 12px', textAlign: 'center', color: 'var(--nitek-ink-muted)', fontSize: 13 }}>
                      Chưa có đơn báo vắng nào cho buổi tiếp theo ở danh mục đã chọn
                    </div>
                  ) : (
                    <div className="nitek-absence-rows">
                      {filteredAbsenceRequests.map((req) => (
                        <div key={req.id} className="nitek-absence-row">
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--nitek-ink-strong)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <IconUser size={13} color="var(--nitek-blue-ink)" /> {req.member?.full_name || 'Thành viên'} ({req.member?.member_code || '—'})
                              {req.statusKey === 'pending' && <span style={{ color: 'var(--nitek-ink-muted)', fontSize: 12 }}>· Chờ duyệt</span>}
                              {req.statusKey === 'approved' && <span style={{ color: 'var(--nitek-blue-ink)', fontSize: 12 }}>· Đã duyệt</span>}
                              {req.statusKey === 'rejected' && <span style={{ color: 'var(--nitek-danger-ink)', fontSize: 12 }}>· Không chấp nhận</span>}
                            </div>
                            <div style={{ fontSize: 12.5, color: 'var(--nitek-ink-muted)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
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
                                    style={{ background: '#047857', color: '#fff', border: 'none', padding: '5px 10px', fontSize: 12, fontWeight: 700, borderRadius: 4 }}
                                    onClick={() => onReviewAbsence?.({ recordId: req.id, statusKey: 'excused' })}
                                  >
                                    <IconCheck size={12} /> Duyệt
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    style={{ background: '#991b1b', color: '#fff', border: 'none', padding: '5px 10px', fontSize: 12, fontWeight: 700, borderRadius: 4 }}
                                    onClick={() => onReviewAbsence?.({ recordId: req.id, statusKey: 'unexcused' })}
                                  >
                                    <IconX size={12} /> Từ Chối
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{ background: 'var(--nitek-danger-bg)', color: 'var(--nitek-danger-ink)', border: '1px solid var(--nitek-danger-border)', padding: '5px 10px', fontSize: 12, fontWeight: 700, borderRadius: 4 }}
                                onClick={() => {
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
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Search & Absence Toolbar */}
        <div className="nitek-member-toolbar">
          <input
            id="search-public-club-members"
            className="form-input"
            placeholder="Tìm thành viên theo tên, lớp..."
            value={memberSearch}
            onChange={(e) => setMemberSearch(e.target.value)}
            style={{ maxWidth: 340, minHeight: 44 }}
          />
          <button
            id="btn-public-absence-request"
            type="button"
            className="nitek-btn-outline"
            onClick={onOpenAbsenceModal}
            style={{
              minHeight: 44,
              padding: '8px 16px',
              fontSize: 13.5,
            }}
          >
            <IconFileText size={15} /> Báo Vắng Sinh Hoạt
          </button>
          <span className="nitek-member-total">
            Tổng số thành viên CLB: <strong style={{ color: 'var(--nitek-ink-strong)' }}>{members.length}</strong>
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
              const isNegativeScore = !isTeacher && score < 0;
              const scoreBg = isNegativeScore ? 'var(--nitek-danger-bg)' : 'var(--nitek-surface-alt)';
              const scoreColor = isNegativeScore ? 'var(--nitek-danger-ink)' : 'var(--nitek-ink-strong)';
              const scoreBorder = isNegativeScore ? 'var(--nitek-danger-border)' : 'var(--nitek-line-strong)';

              return (
                <div key={m.id} className="public-member-row">
                  <div className="public-member-avatar">
                    {(m.full_name || 'N').split(' ').pop().charAt(0)}
                  </div>
                  <div className="public-member-info">
                    <div className="public-member-name">{m.full_name}</div>
                    {m.class_name && (
                      <span className="public-member-class">
                        <IconSchool size={12} color="var(--nitek-blue-ink)" /> {m.class_name}
                      </span>
                    )}
                  </div>

                  {isTeacher ? (
                    <span
                      className="nitek-member-score-pill"
                      style={{
                        background: 'var(--nitek-blue-soft)',
                        color: 'var(--nitek-blue-ink)',
                        border: '1px solid var(--nitek-blue-border)',
                        padding: '3px 9px',
                        borderRadius: 2,
                        fontSize: 12,
                        fontWeight: 600,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <IconSchool size={14} /> Giáo Viên
                    </span>
                  ) : (
                    <span
                      className="nitek-member-score-pill"
                      style={{
                        background: scoreBg,
                        color: scoreColor,
                        border: `1px solid ${scoreBorder}`,
                        padding: '3px 9px',
                        borderRadius: 2,
                        fontSize: 12,
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <IconStar size={12} color={isNegativeScore ? 'var(--nitek-danger-ink)' : 'var(--nitek-blue-ink)'} /> {score > 0 ? `+${score}` : score}đ
                    </span>
                  )}

                  <button
                    id={`btn-public-get-qr-${m.id}`}
                    type="button"
                    className="nitek-btn-primary nitek-btn-compact public-member-qr-btn"
                    onClick={() => onSelectQrMember(m)}
                    title="Bấm để lấy mã QR điểm danh cá nhân"
                  >
                    <IconQrCode size={14} /> Lấy Mã QR
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </motion.section>

      {/* EDITORIAL COLOPHON FOOTER */}
      <footer className="nitek-footer" aria-label="Thông tin liên hệ CLB NITEK">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
            <img
              src={logoImg}
              alt="NITEK"
              style={{ width: 42, height: 42, borderRadius: 2, objectFit: 'cover', border: '1px solid var(--nitek-line-strong)' }}
            />
            <div>
              <div style={{ fontFamily: 'var(--font-display)', fontWeight: 500, fontSize: 20, letterSpacing: '-0.02em', color: 'var(--nitek-ink-strong)' }}>
                NITEK Robotics &amp; IoT Club
              </div>
              <div style={{ fontSize: 13.5, fontStyle: 'italic', color: 'var(--nitek-ink-muted)' }}>
                Nơi những đam mê công nghệ được đánh thức
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: 'var(--nitek-ink-muted)', marginTop: 12 }}>
            <IconMapPin size={15} color="var(--nitek-blue-ink)" />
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
              <IconAward size={15} color="var(--nitek-blue-ink)" /> Tra cứu chứng nhận (NITEK Certificates)
            </button>
            <button
              type="button"
              className="nitek-footer-link"
              onClick={() => scrollToSection('nitek-members')}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}
            >
              <IconQrCode size={15} color="var(--nitek-blue-ink)" /> Danh sách thành viên &amp; Lấy mã QR
            </button>
            {hasActiveEvents && onSwitchToEvents && (
              <button
                type="button"
                className="nitek-footer-link"
                onClick={onSwitchToEvents}
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}
              >
                <IconCalendar size={15} color="var(--nitek-blue-ink)" /> Cổng sự kiện &amp; Check-in
              </button>
            )}
          </div>
        </div>

        <div>
          <div className="nitek-footer-title">Liên kết và Ban Chủ nhiệm</div>
          <div className="nitek-footer-links">
            <a className="nitek-footer-link" href={FANPAGE_URL} target="_blank" rel="noopener noreferrer">
              <IconFacebook size={15} color="var(--nitek-blue-ink)" /> Fanpage Facebook NITEK
            </a>
            <a className="nitek-footer-link" href={`mailto:${CLUB_EMAIL}`}>
              <IconMail size={15} color="var(--nitek-blue-ink)" /> {CLUB_EMAIL}
            </a>
            <a className="nitek-footer-link" href="tel:+84387151672">
              <IconUser size={15} color="var(--nitek-blue-ink)" /> 0387 151 672 — Hoàng Minh (Chủ nhiệm)
            </a>
          </div>
        </div>
      </footer>

      <JoinClubModal isOpen={showJoinModal} onClose={() => setShowJoinModal(false)} />

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {lightboxState && lightboxState.items[lightboxState.index] && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                onClick={() => setLightboxState(null)}
                className="nitek-lightbox-backdrop"
              >
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={prefersReduced ? undefined : { opacity: 0, scale: 0.97 }}
                  transition={{ duration: 0.22, ease: EASE_OUT }}
                  onClick={(e) => e.stopPropagation()}
                  onTouchStart={handleLightboxTouchStart}
                  onTouchEnd={handleLightboxTouchEnd}
                  className="nitek-lightbox-dialog"
                >
                  <div style={{ position: 'relative', background: '#090a0d' }}>
                    <img
                      src={lightboxState.items[lightboxState.index].src}
                      alt={lightboxState.items[lightboxState.index].alt}
                      style={{ width: '100%', maxHeight: '68vh', objectFit: 'contain', display: 'block' }}
                    />
                    <button
                      type="button"
                      aria-label="Đóng ảnh"
                      onClick={() => setLightboxState(null)}
                      style={{
                        position: 'absolute',
                        top: 12,
                        right: 12,
                        width: 44,
                        height: 44,
                        borderRadius: '50%',
                        border: '1px solid rgba(255,255,255,0.2)',
                        background: 'rgba(9, 10, 13, 0.86)',
                        color: '#ffffff',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <IconX size={18} />
                    </button>
                  </div>

                  <div className="nitek-lightbox-meta">
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--text-primary)' }}>
                        {lightboxState.items[lightboxState.index].title}
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--accent-primary)', marginTop: 3 }}>
                        {lightboxState.items[lightboxState.index].context}
                        {lightboxState.items.length > 1
                          ? ` (${lightboxState.index + 1}/${lightboxState.items.length})`
                          : ''}
                      </div>
                      <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 6 }}>
                        {lightboxState.items[lightboxState.index].caption}
                      </div>
                    </div>

                    {lightboxState.items.length > 1 && (
                      <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{ minHeight: 40, padding: '8px 14px', fontSize: 13 }}
                          onClick={() =>
                            setLightboxState((prev) =>
                              prev
                                ? { ...prev, index: (prev.index - 1 + prev.items.length) % prev.items.length }
                                : null
                            )
                          }
                        >
                          Trước
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{ minHeight: 40, padding: '8px 14px', fontSize: 13 }}
                          onClick={() =>
                            setLightboxState((prev) =>
                              prev ? { ...prev, index: (prev.index + 1) % prev.items.length } : null
                            )
                          }
                        >
                          Tiếp
                        </button>
                      </div>
                    )}
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
