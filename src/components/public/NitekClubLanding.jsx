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
import { getMemberGenTag, getMemberRoleDetail } from '../../lib/clubMemberRules';
import {
  DEFAULT_PUBLIC_CONTENT,
  PUBLIC_CMS_MEDIA_PREFIX,
  PUBLIC_CMS_SETTING_KEY,
  makeMediaSlotKey,
  mergePublicContent,
  resolveCmsMedia,
} from '../../lib/publicLandingDefaults';
import {
  cachePublicCmsContent,
  cachePublicCmsMedia,
  compressCmsImageFile,
  deletePublicMediaSlot,
  loadCachedPublicCms,
  resetAllPublicLandingCms,
  saveLegacySettingKey,
  savePublicLandingContent,
  savePublicMediaSlot,
} from '../../lib/publicContentApi';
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
  IconEdit,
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
import {
  EditableImageSlot,
  EditableItemToolbar,
  EditableSplitHeading,
  EditableText,
  GlobalCmsSettingsModal,
  PublicCmsFloatingBar,
} from './InlineCmsControls';
import '../../styles/nitek-landing.css';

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

const DEFAULT_MEDIA_ASSETS = {
  'cms_media_project_workshop-stem': stemLabLectureImg,
  'cms_media_project_stem-playground': vexFieldMatchImg,
  cms_media_achievement_0: roboticsFinalsImg,
  'cms_media_gallery_workshop-cert': workshopCertificatesImg,
  'cms_media_gallery_mo-khoa-tiem-nang': teamDoiMoiImg,
  'cms_media_gallery_vex-closeup': vexRobotCloseupImg,
  'cms_media_gallery_mentor-coding': mentorCodingImg,
  'cms_media_gallery_kit-assembly': kitAssemblyImg,
  'cms_media_gallery_stem-team': nguyenHueStemTeamImg,
  cms_media_advisory_poster: banCoVanImg,
  'cms_media_exec_ho-le-hoang-minh': hoLeHoangMinhImg,
  'cms_media_exec_huynh-quoc-huy': huynhQuocHuyImg,
  'cms_media_exec_phan-cong-hoang': phanCongHoangImg,
  'cms_media_exec_phung-hoang-nhu-quynh': phungHoangNhuQuynhImg,
  cms_media_footer_logo: logoImg,
};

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
  disableMotion = false,
  children,
}) {
  const prefersReduced = useReducedMotion();
  const skipMotion = Boolean(prefersReduced || disableMotion);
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

  if (skipMotion) {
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
  editMode = false,
  saving = false,
  statusMsg = '',
  onUploadFiles,
  onAddUrl,
  onRemoveCurrent,
  diagramHeadLeft = 'Luồng xử lý nhận diện sinh trắc học',
  diagramHeadRight = 'Thời gian thực < 200 ms',
  stages = DEFAULT_PUBLIC_CONTENT.projectsSection.facepassStages,
  onUpdateDiagramHead,
  onUpdateStage,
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
            <EditableText
              editMode={editMode}
              value={diagramHeadLeft}
              onChange={(val) => onUpdateDiagramHead?.('facepassDiagramHeadLeft', val)}
              as="span"
            />
            <EditableText
              editMode={editMode}
              value={diagramHeadRight}
              onChange={(val) => onUpdateDiagramHead?.('facepassDiagramHeadRight', val)}
              as="span"
            />
          </div>

          <div className="nitek-iot-stages">
            {stages.map((stage, idx) => {
              const isActive = activeStage === idx;
              return (
                <div
                  key={stage.id || idx}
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
                  <EditableText
                    editMode={editMode}
                    value={stage.title}
                    onChange={(val) => onUpdateStage?.(idx, 'title', val)}
                    as="div"
                    className="nitek-iot-stage-title"
                  />
                  <EditableText
                    editMode={editMode}
                    value={stage.role}
                    onChange={(val) => onUpdateStage?.(idx, 'role', val)}
                    as="span"
                    className="nitek-iot-stage-label"
                  />
                  <EditableText
                    editMode={editMode}
                    value={stage.sub}
                    onChange={(val) => onUpdateStage?.(idx, 'sub', val)}
                    as="div"
                    multiline
                    className="nitek-iot-stage-sub"
                  />
                </div>
              );
            })}
          </div>
        </motion.div>
      )}

      {editMode && (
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

function JoinClubModal({ isOpen, onClose, joinModal, globalInfo }) {
  if (typeof document === 'undefined') return null;
  const jm = joinModal || DEFAULT_PUBLIC_CONTENT.joinModal;
  const gl = globalInfo || DEFAULT_PUBLIC_CONTENT.global;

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
                  {jm.title}
                </h3>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--accent-primary)', marginTop: 4 }}>
                  {jm.subtitle}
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
              {jm.description}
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
                <span>{gl.locationText}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-primary)' }}>
                <IconMail size={15} color="var(--accent-primary)" />
                <span>{gl.clubEmail}</span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <a
                href={gl.fanpageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary"
                style={{ flex: 1, minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, textDecoration: 'none' }}
              >
                <IconFacebook size={16} /> {jm.primaryBtnLabel} <IconArrowUpRight size={15} />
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
  isAdmin = false,
  isAdminOrReception = false,
  isPublicEditMode = false,
  onTogglePublicEditMode,
  onOpenModeSettings,
  onSelectQrMember,
  onOpenAbsenceModal,
  onReviewAbsence,
  onRevokeAbsence,
  hasActiveEvents = false,
  onSwitchToEvents,
}) {
  const prefersReduced = useReducedMotion();
  const isEditMode = Boolean(isAdmin && isPublicEditMode);
  const disableMotion = Boolean(prefersReduced || isEditMode);

  // Live CMS Content & Media Slots (cached locally + synced with Supabase system_settings)
  const initialCmsRef = useRef(null);
  if (initialCmsRef.current === null) {
    initialCmsRef.current = loadCachedPublicCms();
  }
  const [savedContent, setSavedContent] = useState(() => initialCmsRef.current.content);
  const [draftContent, setDraftContent] = useState(() => initialCmsRef.current.content);
  const [mediaMap, setMediaMap] = useState(() => initialCmsRef.current.mediaMap);
  const [cmsSaving, setCmsSaving] = useState(false);
  const [cmsStatusMsg, setCmsStatusMsg] = useState('');
  const [busyMediaSlot, setBusyMediaSlot] = useState(null);
  const [showGlobalCmsModal, setShowGlobalCmsModal] = useState(false);
  const cmsStatusTimerRef = useRef(null);

  const content = isEditMode ? draftContent : savedContent;
  const isCmsDirty = isEditMode && JSON.stringify(draftContent) !== JSON.stringify(savedContent);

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
  const [memberGenFilter, setMemberGenFilter] = useState('all');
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

  const flashCmsStatus = (msg) => {
    if (cmsStatusTimerRef.current) {
      clearTimeout(cmsStatusTimerRef.current);
    }
    setCmsStatusMsg(msg);
    if (msg) {
      cmsStatusTimerRef.current = setTimeout(() => setCmsStatusMsg(''), 3200);
    }
  };

  useEffect(() => {
    return () => {
      if (facepassStatusTimerRef.current) clearTimeout(facepassStatusTimerRef.current);
      if (honoreeStatusTimerRef.current) clearTimeout(honoreeStatusTimerRef.current);
      if (heroStatusTimerRef.current) clearTimeout(heroStatusTimerRef.current);
      if (cmsStatusTimerRef.current) clearTimeout(cmsStatusTimerRef.current);
    };
  }, []);

  // Sync draft when entering edit mode
  useEffect(() => {
    if (isEditMode) {
      setDraftContent(savedContent);
    } else {
      setShowHeroAdminEditor(false);
      setShowGlobalCmsModal(false);
    }
  }, [isEditMode]);

  // Auto-advance the 3 hero background slides smoothly every 7s; resets after manual selection and pauses while editing
  useEffect(() => {
    if (disableMotion || showHeroAdminEditor || heroSlides.length <= 1) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setHeroSlideIndex((prev) => (prev + 1) % heroSlides.length);
    }, HERO_AUTO_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [heroSlideIndex, heroSlides.length, disableMotion, showHeroAdminEditor]);

  useEffect(() => {
    if (!supabase) return undefined;
    let active = true;

    const orFilter = `key.in.(${[
      PUBLIC_CMS_SETTING_KEY,
      HERO_SLIDES_SETTING_KEY,
      FACEPASS_SETTING_KEY,
      HONOREES_SETTING_KEY,
    ].join(',')}),key.like.${PUBLIC_CMS_MEDIA_PREFIX}%`;

    supabase
      .from('system_settings')
      .select('key, value')
      .or(orFilter)
      .then(({ data, error }) => {
        if (!active || error || !Array.isArray(data)) return;
        const incomingMedia = {};
        let hasMediaRows = false;
        for (const row of data) {
          if (row.key === PUBLIC_CMS_SETTING_KEY && row.value) {
            const merged = mergePublicContent(row.value);
            setSavedContent(merged);
            setDraftContent((prev) => (isEditMode ? prev : merged));
            cachePublicCmsContent(merged);
          } else if (row.key?.startsWith(PUBLIC_CMS_MEDIA_PREFIX) && row.value) {
            incomingMedia[row.key] = String(row.value).trim();
            hasMediaRows = true;
          } else if (row.key === HERO_SLIDES_SETTING_KEY && row.value) {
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
        if (hasMediaRows) {
          setMediaMap(incomingMedia);
          cachePublicCmsMedia(incomingMedia);
        }
      });

    const channel = supabase
      .channel('nitek-landing-media-rt')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'system_settings' },
        (payload) => {
          const eventType = payload?.eventType;
          const key = payload?.new?.key || payload?.old?.key;
          if (!key) return;
          if (key === PUBLIC_CMS_SETTING_KEY) {
            const merged = eventType === 'DELETE'
              ? mergePublicContent(null)
              : mergePublicContent(payload?.new?.value);
            setSavedContent(merged);
            cachePublicCmsContent(merged);
          } else if (key.startsWith(PUBLIC_CMS_MEDIA_PREFIX)) {
            setMediaMap((prev) => {
              const next = { ...prev };
              if (eventType === 'DELETE' || !payload?.new?.value) {
                delete next[key];
              } else {
                next[key] = String(payload.new.value).trim();
              }
              cachePublicCmsMedia(next);
              return next;
            });
          } else if (key === HERO_SLIDES_SETTING_KEY) {
            const parsedSlides = parseHeroSlides(payload?.new?.value);
            setHeroSlides(parsedSlides);
            try {
              localStorage.setItem(HERO_SLIDES_STORAGE_KEY, JSON.stringify(parsedSlides));
            } catch {
              // ignore quota errors
            }
          } else if (key === FACEPASS_SETTING_KEY) {
            const parsed = parseFacepassImages(payload?.new?.value);
            setFacepassImages(parsed);
            try {
              localStorage.setItem(FACEPASS_STORAGE_KEY, JSON.stringify(parsed));
            } catch {
              // ignore quota errors
            }
          } else if (key === HONOREES_SETTING_KEY) {
            const parsedHonorees = parseHonorees(payload?.new?.value);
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

  const handleSaveAllCms = async () => {
    setCmsSaving(true);
    try {
      await savePublicLandingContent(draftContent);
      setSavedContent(draftContent);
      flashCmsStatus('Đã lưu & đồng bộ toàn bộ Trang Công Khai');
    } catch (err) {
      flashCmsStatus(err?.message || 'Không thể lưu thay đổi lên máy chủ.');
    } finally {
      setCmsSaving(false);
    }
  };

  // Keyboard Ctrl+S / Cmd+S shortcut in edit mode
  useEffect(() => {
    if (!isEditMode) return undefined;
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!cmsSaving) handleSaveAllCms();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isEditMode, cmsSaving, draftContent]);

  const handleDiscardCms = () => {
    setDraftContent(savedContent);
    flashCmsStatus('Đã hoàn tác các thay đổi chưa lưu');
  };

  const handleResetAllCms = async () => {
    if (
      !window.confirm(
        'Khôi phục toàn bộ chữ và hình ảnh tùy chỉnh trên Trang Công Khai về mặc định gốc của CLB NITEK?'
      )
    ) {
      return;
    }
    setCmsSaving(true);
    try {
      await resetAllPublicLandingCms({ resetLegacyMedia: true });
      const fresh = mergePublicContent(null);
      setSavedContent(fresh);
      setDraftContent(fresh);
      setMediaMap({});
      setHeroSlides(DEFAULT_HERO_SLIDES);
      setFacepassImages(DEFAULT_FACEPASS_IMAGES);
      setHonorees([]);
      flashCmsStatus('Đã khôi phục toàn bộ Trang Công Khai về mặc định');
    } catch (err) {
      flashCmsStatus(err?.message || 'Không thể khôi phục mặc định.');
    } finally {
      setCmsSaving(false);
    }
  };

  const handleExitCmsEdit = () => {
    if (
      isCmsDirty &&
      !window.confirm('Bạn có thay đổi chữ chưa lưu. Thoát mà không lưu?')
    ) {
      return;
    }
    setDraftContent(savedContent);
    onTogglePublicEditMode?.(false);
  };

  const handleUploadCmsMedia = async (slotKey, file, maxDim = 1280) => {
    if (!slotKey || !file) return;
    setBusyMediaSlot(slotKey);
    try {
      const compressed = await compressCmsImageFile(file, maxDim, 0.82, 'Hình ảnh NITEK');
      await savePublicMediaSlot(slotKey, compressed.src);
      setMediaMap((prev) => {
        const next = { ...prev, [slotKey]: compressed.src };
        cachePublicCmsMedia(next);
        return next;
      });
      flashCmsStatus('Đã cập nhật & đồng bộ hình ảnh mới');
    } catch (err) {
      flashCmsStatus(err?.message || 'Không thể tải hình ảnh lên.');
    } finally {
      setBusyMediaSlot(null);
    }
  };

  const handleApplyCmsMediaUrl = async (slotKey, rawUrl) => {
    const cleanUrl = String(rawUrl || '').trim();
    if (!/^https?:\/\//i.test(cleanUrl)) {
      flashCmsStatus('Đường dẫn ảnh phải bắt đầu bằng http:// hoặc https://');
      return false;
    }
    setBusyMediaSlot(slotKey);
    try {
      await savePublicMediaSlot(slotKey, cleanUrl);
      setMediaMap((prev) => {
        const next = { ...prev, [slotKey]: cleanUrl };
        cachePublicCmsMedia(next);
        return next;
      });
      flashCmsStatus('Đã áp dụng đường dẫn ảnh mới');
      return true;
    } catch (err) {
      flashCmsStatus(err?.message || 'Không thể lưu đường dẫn ảnh.');
      return false;
    } finally {
      setBusyMediaSlot(null);
    }
  };

  const handleResetCmsMedia = async (slotKey) => {
    if (!slotKey) return;
    setBusyMediaSlot(slotKey);
    try {
      await deletePublicMediaSlot(slotKey);
      setMediaMap((prev) => {
        const next = { ...prev };
        delete next[slotKey];
        cachePublicCmsMedia(next);
        return next;
      });
      flashCmsStatus('Đã khôi phục ảnh gốc mặc định');
    } catch (err) {
      flashCmsStatus(err?.message || 'Không thể khôi phục ảnh gốc.');
    } finally {
      setBusyMediaSlot(null);
    }
  };

  const reorderArray = (arr, fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= arr.length) return arr;
    const copy = [...arr];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    return copy;
  };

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
      await saveLegacySettingKey(FACEPASS_SETTING_KEY, nextImages);
      flashFacepassStatus(feedbackLabel);
      return true;
    } catch (err) {
      flashFacepassStatus(err?.message || 'Đã lưu trên thiết bị');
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
        const compressed = await compressCmsImageFile(file, 1280, 0.82, 'Ảnh thực tế Facepass');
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
      await saveLegacySettingKey(HONOREES_SETTING_KEY, trimmed);
      flashHonoreesStatus(feedbackLabel);
      return true;
    } catch (err) {
      flashHonoreesStatus(err?.message || 'Đã lưu trên thiết bị');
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
        const compressed = await compressCmsImageFile(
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
      await saveLegacySettingKey(HERO_SLIDES_SETTING_KEY, normalized);
      flashHeroStatus(feedbackLabel);
      return true;
    } catch (err) {
      flashHeroStatus(err?.message || 'Đã lưu trên thiết bị');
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
      const compressed = await compressCmsImageFile(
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
    const sectionIds = (DEFAULT_PUBLIC_CONTENT.navItems || []).map((item) => item.id);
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

  const genICount = (members || []).filter((m) => getMemberGenTag(m) === 'GEN I').length;
  const genIICount = (members || []).filter((m) => getMemberGenTag(m) === 'GEN II').length;

  const filteredMembers = (members || []).filter((m) => {
    if (memberGenFilter !== 'all' && getMemberGenTag(m) !== memberGenFilter) {
      return false;
    }
    const q = memberSearch.trim().toLowerCase();
    return (
      !q ||
      (m.full_name || '').toLowerCase().includes(q) ||
      (m.class_name || '').toLowerCase().includes(q) ||
      (m.member_code || '').toLowerCase().includes(q) ||
      (m.notes || '').toLowerCase().includes(q) ||
      (m.phone || '').includes(q)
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

  const navItems = content.navItems || DEFAULT_PUBLIC_CONTENT.navItems;
  const heroData = content.hero || DEFAULT_PUBLIC_CONTENT.hero;
  const globalInfo = content.global || DEFAULT_PUBLIC_CONTENT.global;
  const pillarsSection = content.pillarsSection || DEFAULT_PUBLIC_CONTENT.pillarsSection;
  const projectsSection = content.projectsSection || DEFAULT_PUBLIC_CONTENT.projectsSection;
  const achievementsSection = content.achievementsSection || DEFAULT_PUBLIC_CONTENT.achievementsSection;
  const honoreesSection = content.honoreesSection || DEFAULT_PUBLIC_CONTENT.honoreesSection;
  const gallerySection = content.gallerySection || DEFAULT_PUBLIC_CONTENT.gallerySection;
  const teamSection = content.teamSection || DEFAULT_PUBLIC_CONTENT.teamSection;
  const certificatesSection = content.certificatesSection || DEFAULT_PUBLIC_CONTENT.certificatesSection;
  const membersSection = content.membersSection || DEFAULT_PUBLIC_CONTENT.membersSection;
  const footerData = content.footer || DEFAULT_PUBLIC_CONTENT.footer;

  const resolvedGalleryItems = (gallerySection.items || []).map((item) => ({
    ...item,
    src: resolveCmsMedia(item.mediaSlot, mediaMap, DEFAULT_MEDIA_ASSETS, item.customSrc),
  }));
  const advisoryPosterSrc = resolveCmsMedia(
    teamSection.advisory?.mediaSlot,
    mediaMap,
    DEFAULT_MEDIA_ASSETS
  );
  const advisoryLightboxItems = [
    {
      src: advisoryPosterSrc,
      alt: teamSection.advisory?.posterAlt || teamSection.advisory?.title || 'Ban Cố vấn CLB NITEK',
      context: 'Ban Cố vấn · CLB Robotics & IoT NITEK',
      title: teamSection.advisory?.title || 'Ban Cố vấn chuyên môn',
      caption: teamSection.advisory?.lightboxCaption || teamSection.advisory?.description || '',
    },
  ];
  const resolvedExecutiveBoard = (teamSection.executiveMembers || []).map((leader) => ({
    ...leader,
    src: resolveCmsMedia(leader.mediaSlot, mediaMap, DEFAULT_MEDIA_ASSETS, leader.customSrc),
  }));
  const executiveLightboxItems = resolvedExecutiveBoard.map((leader) => ({
    src: leader.src,
    alt: leader.alt || leader.name,
    context: `${leader.role} · ${leader.term}`,
    title: leader.name,
    caption: `${leader.role} CLB Robotics & IoT NITEK (${leader.term}) — ${leader.detail}.`,
  }));
  const footerLogoSrc =
    resolveCmsMedia(footerData.logoSlot, mediaMap, DEFAULT_MEDIA_ASSETS) || logoImg;

  return (
    <div className={`nitek-landing ${isEditMode ? 'is-cms-editing' : ''}`.trim()}>
      {!disableMotion && (
        <motion.div
          className="nitek-viewport-progress"
          style={{ scaleX: smoothScrollProgress }}
          aria-hidden="true"
        />
      )}

      {isEditMode && (
        <PublicCmsFloatingBar
          isDirty={isCmsDirty}
          saving={cmsSaving}
          statusMsg={cmsStatusMsg}
          onSave={handleSaveAllCms}
          onDiscard={handleDiscardCms}
          onResetAll={handleResetAllCms}
          onOpenGlobalModal={() => setShowGlobalCmsModal(true)}
          onToggleHeroSlides={() => {
            setShowHeroAdminEditor((prev) => !prev);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          showHeroSlidesPanel={showHeroAdminEditor}
          onExit={handleExitCmsEdit}
        />
      )}

      {/* FULL-BLEED TOP HERO BACKGROUND STAGE */}
      <motion.section
        className="nitek-hero"
        aria-labelledby="nitek-hero-heading"
        initial={disableMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.48, ease: EASE_OUT }}
      >
        <motion.div
          ref={heroFrameRef}
          className="nitek-hero-banner"
          style={disableMotion ? undefined : { clipPath: heroBannerClip, scale: heroBannerScale }}
          onTouchStart={handleHeroTouchStart}
          onTouchEnd={handleHeroTouchEnd}
        >
          <motion.div
            className="nitek-hero-bg-layer"
            style={disableMotion ? undefined : { y: heroParallaxY, scale: heroBgScale }}
          >
            <AnimatePresence initial={false}>
              <motion.img
                key={`${heroSlideIndex}-${currentHeroSlide.src.slice(-24)}`}
                src={currentHeroSlide.src}
                alt={currentHeroSlide.alt}
                className="nitek-hero-bg-img"
                initial={disableMotion ? false : { opacity: 0, scale: 1.035 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={disableMotion ? undefined : { opacity: 0 }}
                transition={{ duration: 1.15, ease: EASE_SETTLE }}
              />
            </AnimatePresence>
          </motion.div>

          <div className="nitek-hero-overlay">
            <div className="nitek-hero-inner">
              <motion.div
                className="nitek-hero-copyplate"
                style={
                  disableMotion
                    ? undefined
                    : { y: heroCopyY, scale: heroCopyScale, opacity: heroCopyOpacity }
                }
              >
                <EditableText
                  editMode={isEditMode}
                  as="h1"
                  id="nitek-hero-heading"
                  className="nitek-hero-title"
                  value={heroData.title}
                  onChange={(val) =>
                    setDraftContent((prev) => ({ ...prev, hero: { ...prev.hero, title: val } }))
                  }
                  ariaLabel="Tiêu đề chính đầu trang"
                />
                <EditableText
                  editMode={isEditMode}
                  as="p"
                  className="nitek-hero-slogan"
                  value={heroData.slogan}
                  onChange={(val) =>
                    setDraftContent((prev) => ({ ...prev, hero: { ...prev.hero, slogan: val } }))
                  }
                  ariaLabel="Slogan CLB"
                />
                <EditableText
                  editMode={isEditMode}
                  as="p"
                  className="nitek-hero-place"
                  value={heroData.place}
                  onChange={(val) =>
                    setDraftContent((prev) => ({ ...prev, hero: { ...prev.hero, place: val } }))
                  }
                  ariaLabel="Địa điểm hoạt động"
                />

                <div className="nitek-cta-row">
                  {isEditMode ? (
                    <>
                      <div className="nitek-cms-inline-cta">
                        <EditableText
                          editMode
                          value={heroData.primaryCta}
                          onChange={(val) =>
                            setDraftContent((prev) => ({
                              ...prev,
                              hero: { ...prev.hero, primaryCta: val },
                            }))
                          }
                          className="nitek-cms-cta-input nitek-cms-cta-input--primary"
                          ariaLabel="Nhãn nút hành động chính"
                        />
                        <button
                          type="button"
                          className="nitek-cms-mini-btn"
                          onClick={() => setShowGlobalCmsModal(true)}
                          title="Chỉnh sửa nội dung hộp thoại Đăng ký & Link Fanpage"
                        >
                          <IconSettings size={12} /> Sửa hộp thoại
                        </button>
                      </div>
                      <EditableText
                        editMode
                        value={heroData.secondaryCta}
                        onChange={(val) =>
                          setDraftContent((prev) => ({
                            ...prev,
                            hero: { ...prev.hero, secondaryCta: val },
                          }))
                        }
                        className="nitek-cms-cta-input"
                        ariaLabel="Nhãn nút hành động phụ"
                      />
                    </>
                  ) : (
                    <>
                      <button
                        id="btn-hero-join-nitek"
                        type="button"
                        className="nitek-btn-hero-luxury"
                        onClick={() => setShowJoinModal(true)}
                      >
                        {heroData.primaryCta} <IconArrowUpRight size={15} />
                      </button>
                      <button
                        id="btn-hero-explore-projects"
                        type="button"
                        className="nitek-btn-hero-secondary"
                        onClick={() => scrollToSection('nitek-projects')}
                      >
                        {heroData.secondaryCta}
                      </button>
                    </>
                  )}
                </div>
              </motion.div>

              <motion.div
                className="nitek-hero-nav-arrows"
                role="group"
                aria-label="Điều hướng ảnh nền CLB NITEK"
                style={disableMotion ? undefined : { opacity: heroCopyOpacity }}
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
              <span className="nitek-hero-session-icon" aria-hidden="true">
                <IconCalendar size={15} color="var(--nitek-blue-ink)" />
              </span>
              <div className="nitek-hero-session-text">
                {nextSession ? (
                  <span className="nitek-hero-session-title">{nextSession.title}</span>
                ) : (
                  <EditableText
                    editMode={isEditMode}
                    as="span"
                    className="nitek-hero-session-title"
                    value={heroData.fallbackSessionTitle}
                    onChange={(val) =>
                      setDraftContent((prev) => ({
                        ...prev,
                        hero: { ...prev.hero, fallbackSessionTitle: val },
                      }))
                    }
                  />
                )}
                {sessionStatus?.label ? (
                  <span
                    className={`nitek-hero-session-status ${sessionStatus.isOpen ? 'is-live' : ''}`.trim()}
                  >
                    <span className="nitek-hero-status-dot" aria-hidden="true" />
                    {sessionStatus.label}
                  </span>
                ) : isEditMode ? (
                  <EditableText
                    editMode
                    as="span"
                    className="nitek-hero-session-status"
                    value={heroData.fallbackSessionStatus}
                    onChange={(val) =>
                      setDraftContent((prev) => ({
                        ...prev,
                        hero: { ...prev.hero, fallbackSessionStatus: val },
                      }))
                    }
                  />
                ) : (
                  <span className="nitek-hero-session-status">
                    <span className="nitek-hero-status-dot" aria-hidden="true" />
                    {heroData.fallbackSessionStatus}
                  </span>
                )}
              </div>
            </div>
            <div className="nitek-hero-ledger-actions">
              {isEditMode ? (
                <EditableText
                  editMode
                  value={heroData.qrLinkLabel}
                  onChange={(val) =>
                    setDraftContent((prev) => ({
                      ...prev,
                      hero: { ...prev.hero, qrLinkLabel: val },
                    }))
                  }
                  className="nitek-btn-link"
                />
              ) : (
                <button
                  type="button"
                  className="nitek-btn-link"
                  onClick={() => scrollToSection('nitek-members')}
                >
                  {heroData.qrLinkLabel} <IconArrowUpRight size={14} />
                </button>
              )}
              {isAdmin && (
                <button
                  id="btn-landing-toggle-cms"
                  type="button"
                  className={`${isEditMode ? 'nitek-btn-primary' : 'nitek-btn-outline'} nitek-btn-compact`}
                  onClick={() =>
                    isEditMode ? handleExitCmsEdit() : onTogglePublicEditMode?.(true)
                  }
                >
                  <IconEdit size={14} />
                  <span>{isEditMode ? 'Đang sửa trang công khai' : 'Chỉnh sửa trang công khai'}</span>
                </button>
              )}
              {isEditMode && (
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

        {isEditMode && showHeroAdminEditor && (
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
          {navItems.map((item) => {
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
          {isAdmin && (
            <button
              id="btn-landing-toggle-cms-nav"
              type="button"
              className={`nitek-btn-utility ${isEditMode ? 'is-active-cms' : ''}`}
              onClick={() =>
                isEditMode ? handleExitCmsEdit() : onTogglePublicEditMode?.(true)
              }
            >
              <IconEdit size={13} /> {isEditMode ? 'Hoàn tất sửa' : 'Chỉnh sửa trang'}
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
          <EditableSplitHeading
            editMode={isEditMode}
            id="nitek-pillars-heading"
            className="nitek-manifesto-title"
            main={pillarsSection.headingMain}
            accent={pillarsSection.headingAccent}
            onChangeMain={(val) =>
              setDraftContent((prev) => ({
                ...prev,
                pillarsSection: { ...prev.pillarsSection, headingMain: val },
              }))
            }
            onChangeAccent={(val) =>
              setDraftContent((prev) => ({
                ...prev,
                pillarsSection: { ...prev.pillarsSection, headingAccent: val },
              }))
            }
          />
          {isEditMode ? (
            <EditableText
              editMode
              as="p"
              multiline
              rows={3}
              className="nitek-manifesto-lead"
              value={pillarsSection.lead}
              onChange={(val) =>
                setDraftContent((prev) => ({
                  ...prev,
                  pillarsSection: { ...prev.pillarsSection, lead: val },
                }))
              }
              ariaLabel="Đoạn mở đầu giới thiệu lĩnh vực"
            />
          ) : (
            <ScrollScrubText className="nitek-manifesto-lead" text={pillarsSection.lead} />
          )}
        </div>

        <div ref={pillarsListRef} className="nitek-specimen-list">
          {(pillarsSection.items || []).map((pillar, idx) => (
            <motion.article
              key={pillar.id || idx}
              className="nitek-specimen-row"
              initial={disableMotion ? false : { opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.14 }}
              transition={{ duration: 0.5, delay: Math.min(idx * 0.06, 0.2), ease: EASE_SETTLE }}
            >
              <div className="nitek-cms-cell-stack">
                <EditableText
                  editMode={isEditMode}
                  as="h3"
                  className="nitek-specimen-title"
                  value={pillar.title}
                  onChange={(val) =>
                    setDraftContent((prev) => ({
                      ...prev,
                      pillarsSection: {
                        ...prev.pillarsSection,
                        items: prev.pillarsSection.items.map((item, i) =>
                          i === idx ? { ...item, title: val } : item
                        ),
                      },
                    }))
                  }
                />
                <EditableItemToolbar
                  editMode={isEditMode}
                  index={idx}
                  total={(pillarsSection.items || []).length}
                  onMoveUp={() =>
                    setDraftContent((prev) => ({
                      ...prev,
                      pillarsSection: {
                        ...prev.pillarsSection,
                        items: reorderArray(prev.pillarsSection.items, idx, idx - 1),
                      },
                    }))
                  }
                  onMoveDown={() =>
                    setDraftContent((prev) => ({
                      ...prev,
                      pillarsSection: {
                        ...prev.pillarsSection,
                        items: reorderArray(prev.pillarsSection.items, idx, idx + 1),
                      },
                    }))
                  }
                  onRemove={() =>
                    setDraftContent((prev) => ({
                      ...prev,
                      pillarsSection: {
                        ...prev.pillarsSection,
                        items: prev.pillarsSection.items.filter((_, i) => i !== idx),
                      },
                    }))
                  }
                />
              </div>
              <EditableText
                editMode={isEditMode}
                as="p"
                multiline
                className="nitek-specimen-desc"
                value={pillar.description}
                onChange={(val) =>
                  setDraftContent((prev) => ({
                    ...prev,
                    pillarsSection: {
                      ...prev.pillarsSection,
                      items: prev.pillarsSection.items.map((item, i) =>
                        i === idx ? { ...item, description: val } : item
                      ),
                    },
                  }))
                }
              />
              {isEditMode ? (
                <EditableText
                  editMode
                  as="div"
                  className="nitek-specimen-tools"
                  value={(pillar.tags || []).join(' · ')}
                  placeholder="Nhãn kỹ thuật cách nhau bằng dấu ·"
                  onChange={(val) =>
                    setDraftContent((prev) => ({
                      ...prev,
                      pillarsSection: {
                        ...prev.pillarsSection,
                        items: prev.pillarsSection.items.map((item, i) =>
                          i === idx
                            ? {
                                ...item,
                                tags: val
                                  .split(/[·,]/)
                                  .map((t) => t.trim())
                                  .filter(Boolean),
                              }
                            : item
                        ),
                      },
                    }))
                  }
                />
              ) : (
                <div className="nitek-specimen-tools">{(pillar.tags || []).join(' · ')}</div>
              )}
              {!disableMotion && (
                <DisciplineMorphRule
                  progress={smoothPillarsProgress}
                  range={[idx * 0.24, Math.min(1, idx * 0.24 + 0.44)]}
                />
              )}
            </motion.article>
          ))}
        </div>

        {isEditMode && (
          <div className="nitek-cms-section-add">
            <button
              type="button"
              className="nitek-cms-add-btn"
              onClick={() =>
                setDraftContent((prev) => ({
                  ...prev,
                  pillarsSection: {
                    ...prev.pillarsSection,
                    items: [
                      ...(prev.pillarsSection.items || []),
                      {
                        id: `pillar-${Date.now()}`,
                        title: 'Lĩnh vực mới',
                        description: 'Mô tả ngắn gọn về lĩnh vực hoạt động.',
                        tags: ['Kỹ năng 1', 'Kỹ năng 2'],
                      },
                    ],
                  },
                }))
              }
            >
              <IconPlus size={14} /> Thêm lĩnh vực mới
            </button>
          </div>
        )}
      </motion.section>

      {/* FEATURED PROJECTS SECTION (Asymmetric 7/5 Editorial Spreads) */}
      <motion.section
        id="nitek-projects"
        className="nitek-band"
        aria-labelledby="nitek-projects-heading"
        {...revealMotion}
      >
        <div className="nitek-section-head">
          <EditableSplitHeading
            editMode={isEditMode}
            id="nitek-projects-heading"
            className="nitek-section-title"
            main={projectsSection.headingMain}
            accent={projectsSection.headingAccent}
            onChangeMain={(val) =>
              setDraftContent((prev) => ({
                ...prev,
                projectsSection: { ...prev.projectsSection, headingMain: val },
              }))
            }
            onChangeAccent={(val) =>
              setDraftContent((prev) => ({
                ...prev,
                projectsSection: { ...prev.projectsSection, headingAccent: val },
              }))
            }
          />
          <EditableText
            editMode={isEditMode}
            as="p"
            multiline
            className="nitek-section-sub"
            value={projectsSection.subtitle}
            onChange={(val) =>
              setDraftContent((prev) => ({
                ...prev,
                projectsSection: { ...prev.projectsSection, subtitle: val },
              }))
            }
          />
        </div>

        <div className="nitek-project-rows">
          {(projectsSection.items || []).map((proj, index) => {
            const projImgSrc = !proj.isFacepassShowcase
              ? resolveCmsMedia(proj.mediaSlot, mediaMap, DEFAULT_MEDIA_ASSETS, proj.customSrc)
              : null;

            return (
              <article
                key={proj.id || index}
                className={`nitek-project-row ${
                  index === 0
                    ? 'nitek-project-row--lead'
                    : index % 2 === 1
                      ? 'nitek-project-row--reverse'
                      : 'nitek-project-row--wide'
                }`}
              >
                {proj.isFacepassShowcase ? (
                  <FacepassProjectMedia
                    images={facepassImages}
                    slideIndex={facepassSlideIndex}
                    onSelectSlide={setFacepassSlideIndex}
                    onOpenLightbox={(idx) =>
                      setLightboxState({
                        items: facepassImages.map((img) => ({
                          src: img.src,
                          alt: img.label || proj.title,
                          context: proj.context || 'Thị giác máy tính & Sinh trắc học · CLB NITEK',
                          title: proj.title,
                          caption: img.label || 'Hình ảnh triển khai thực tế hệ thống Facepass.',
                        })),
                        index: idx,
                      })
                    }
                    prefersReduced={disableMotion}
                    editMode={isEditMode}
                    saving={facepassSaving}
                    statusMsg={facepassStatusMsg}
                    onUploadFiles={handleUploadFacepassFiles}
                    onAddUrl={handleAddFacepassUrl}
                    onRemoveCurrent={handleRemoveFacepassImage}
                    diagramHeadLeft={projectsSection.facepassDiagramHeadLeft}
                    diagramHeadRight={projectsSection.facepassDiagramHeadRight}
                    stages={projectsSection.facepassStages}
                    onUpdateDiagramHead={(field, val) =>
                      setDraftContent((prev) => ({
                        ...prev,
                        projectsSection: { ...prev.projectsSection, [field]: val },
                      }))
                    }
                    onUpdateStage={(stageIdx, field, val) =>
                      setDraftContent((prev) => ({
                        ...prev,
                        projectsSection: {
                          ...prev.projectsSection,
                          facepassStages: (prev.projectsSection.facepassStages || []).map((st, si) =>
                            si === stageIdx ? { ...st, [field]: val } : st
                          ),
                        },
                      }))
                    }
                  />
                ) : (
                  <EditableImageSlot
                    editMode={isEditMode}
                    slotKey={proj.mediaSlot}
                    isCustomized={Boolean(proj.mediaSlot && mediaMap[proj.mediaSlot])}
                    busy={busyMediaSlot === proj.mediaSlot}
                    label="Đổi ảnh dự án"
                    onUploadFile={handleUploadCmsMedia}
                    onApplyUrl={handleApplyCmsMediaUrl}
                    onReset={handleResetCmsMedia}
                  >
                    <ScrollParallaxMedia
                      src={projImgSrc || stemLabLectureImg}
                      alt={proj.imageAlt || proj.title}
                      className="nitek-project-media"
                      imgClassName="nitek-project-img"
                      parallaxPct={4}
                      disableMotion={disableMotion}
                    />
                  </EditableImageSlot>
                )}

                <div className="nitek-project-copy">
                  <EditableItemToolbar
                    editMode={isEditMode}
                    index={index}
                    total={(projectsSection.items || []).length}
                    onMoveUp={() =>
                      setDraftContent((prev) => ({
                        ...prev,
                        projectsSection: {
                          ...prev.projectsSection,
                          items: reorderArray(prev.projectsSection.items, index, index - 1),
                        },
                      }))
                    }
                    onMoveDown={() =>
                      setDraftContent((prev) => ({
                        ...prev,
                        projectsSection: {
                          ...prev.projectsSection,
                          items: reorderArray(prev.projectsSection.items, index, index + 1),
                        },
                      }))
                    }
                    onRemove={
                      proj.isFacepassShowcase
                        ? undefined
                        : () =>
                            setDraftContent((prev) => ({
                              ...prev,
                              projectsSection: {
                                ...prev.projectsSection,
                                items: prev.projectsSection.items.filter((_, i) => i !== index),
                              },
                            }))
                    }
                    removeLabel="Xóa dự án"
                  />

                  <EditableText
                    editMode={isEditMode}
                    as="h3"
                    className="nitek-project-title"
                    value={proj.title}
                    onChange={(val) =>
                      setDraftContent((prev) => ({
                        ...prev,
                        projectsSection: {
                          ...prev.projectsSection,
                          items: prev.projectsSection.items.map((item, i) =>
                            i === index ? { ...item, title: val } : item
                          ),
                        },
                      }))
                    }
                  />
                  <EditableText
                    editMode={isEditMode}
                    as="div"
                    className="nitek-project-context"
                    value={proj.context}
                    onChange={(val) =>
                      setDraftContent((prev) => ({
                        ...prev,
                        projectsSection: {
                          ...prev.projectsSection,
                          items: prev.projectsSection.items.map((item, i) =>
                            i === index ? { ...item, context: val } : item
                          ),
                        },
                      }))
                    }
                  />
                  <EditableText
                    editMode={isEditMode}
                    as="p"
                    multiline
                    rows={3}
                    className="nitek-project-desc"
                    value={proj.description}
                    onChange={(val) =>
                      setDraftContent((prev) => ({
                        ...prev,
                        projectsSection: {
                          ...prev.projectsSection,
                          items: prev.projectsSection.items.map((item, i) =>
                            i === index ? { ...item, description: val } : item
                          ),
                        },
                      }))
                    }
                  />

                  <div className="nitek-spec-rows">
                    {(proj.specs || []).map((sp, spIdx) => (
                      <div key={`${proj.id}-spec-${spIdx}`} className="nitek-meta-row">
                        <EditableText
                          editMode={isEditMode}
                          as="span"
                          className="nitek-meta-key"
                          value={sp.key}
                          onChange={(val) =>
                            setDraftContent((prev) => ({
                              ...prev,
                              projectsSection: {
                                ...prev.projectsSection,
                                items: prev.projectsSection.items.map((item, i) =>
                                  i === index
                                    ? {
                                        ...item,
                                        specs: item.specs.map((s, si) =>
                                          si === spIdx ? { ...s, key: val } : s
                                        ),
                                      }
                                    : item
                                ),
                              },
                            }))
                          }
                        />
                        <div className="nitek-cms-spec-val-wrap">
                          <EditableText
                            editMode={isEditMode}
                            as="span"
                            className="nitek-meta-val"
                            value={sp.value}
                            onChange={(val) =>
                              setDraftContent((prev) => ({
                                ...prev,
                                projectsSection: {
                                  ...prev.projectsSection,
                                  items: prev.projectsSection.items.map((item, i) =>
                                    i === index
                                      ? {
                                          ...item,
                                          specs: item.specs.map((s, si) =>
                                            si === spIdx ? { ...s, value: val } : s
                                          ),
                                        }
                                      : item
                                  ),
                                },
                              }))
                            }
                          />
                          {isEditMode && (
                            <button
                              type="button"
                              className="nitek-cms-mini-btn nitek-cms-mini-btn--danger"
                              aria-label="Xóa thông số"
                              onClick={() =>
                                setDraftContent((prev) => ({
                                  ...prev,
                                  projectsSection: {
                                    ...prev.projectsSection,
                                    items: prev.projectsSection.items.map((item, i) =>
                                      i === index
                                        ? {
                                            ...item,
                                            specs: item.specs.filter((_, si) => si !== spIdx),
                                          }
                                        : item
                                    ),
                                  },
                                }))
                              }
                            >
                              <IconX size={11} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                    {isEditMode && (
                      <button
                        type="button"
                        className="nitek-cms-mini-btn"
                        style={{ marginTop: 8, width: 'fit-content' }}
                        onClick={() =>
                          setDraftContent((prev) => ({
                            ...prev,
                            projectsSection: {
                              ...prev.projectsSection,
                              items: prev.projectsSection.items.map((item, i) =>
                                i === index
                                  ? {
                                      ...item,
                                      specs: [
                                        ...(item.specs || []),
                                        { key: 'Thông số', value: 'Chi tiết mới' },
                                      ],
                                    }
                                  : item
                              ),
                            },
                          }))
                        }
                      >
                        <IconPlus size={12} /> Thêm dòng thông số
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {isEditMode && (
          <div className="nitek-cms-section-add">
            <button
              type="button"
              className="nitek-cms-add-btn"
              onClick={() =>
                setDraftContent((prev) => ({
                  ...prev,
                  projectsSection: {
                    ...prev.projectsSection,
                    items: [
                      ...(prev.projectsSection.items || []),
                      {
                        id: `proj-${Date.now()}`,
                        mediaSlot: makeMediaSlotKey('project'),
                        context: 'Dự án STEM · CLB NITEK',
                        title: 'Dự án thực nghiệm mới',
                        description: 'Mô tả ngắn gọn về mục tiêu, công nghệ và kết quả của dự án.',
                        imageAlt: 'Ảnh minh họa dự án CLB NITEK',
                        isFacepassShowcase: false,
                        specs: [{ key: 'Nền tảng', value: 'Robotics / IoT' }],
                      },
                    ],
                  },
                }))
              }
            >
              <IconPlus size={14} /> Thêm dự án mới
            </button>
          </div>
        )}
      </motion.section>

      {/* ACHIEVEMENTS SECTION (Full-Bleed Deep NITEK Midnight Band) */}
      <motion.section
        ref={achievementsBandRef}
        id="nitek-achievements"
        className="nitek-band nitek-band--navy nitek-morph-bleed-band"
        aria-labelledby="nitek-achievements-heading"
        style={
          disableMotion
            ? undefined
            : { clipPath: achievementsClip, scale: achievementsScale }
        }
      >
        <div className="nitek-band-inner">
          <div className="nitek-section-head">
            <EditableSplitHeading
              editMode={isEditMode}
              id="nitek-achievements-heading"
              className="nitek-section-title"
              main={achievementsSection.headingMain}
              accent={achievementsSection.headingAccent}
              onChangeMain={(val) =>
                setDraftContent((prev) => ({
                  ...prev,
                  achievementsSection: { ...prev.achievementsSection, headingMain: val },
                }))
              }
              onChangeAccent={(val) =>
                setDraftContent((prev) => ({
                  ...prev,
                  achievementsSection: { ...prev.achievementsSection, headingAccent: val },
                }))
              }
            />
            <EditableText
              editMode={isEditMode}
              as="p"
              multiline
              className="nitek-section-sub"
              value={achievementsSection.subtitle}
              onChange={(val) =>
                setDraftContent((prev) => ({
                  ...prev,
                  achievementsSection: { ...prev.achievementsSection, subtitle: val },
                }))
              }
            />
          </div>

          <div className="nitek-achievements-stack">
            {(achievementsSection.items || []).map((ach, achIdx) => {
              const achImgSrc =
                resolveCmsMedia(ach.mediaSlot, mediaMap, DEFAULT_MEDIA_ASSETS, ach.customSrc) ||
                roboticsFinalsImg;
              return (
                <div key={ach.id || achIdx} className="nitek-achievement-top">
                  <EditableImageSlot
                    editMode={isEditMode}
                    slotKey={ach.mediaSlot}
                    isCustomized={Boolean(ach.mediaSlot && mediaMap[ach.mediaSlot])}
                    busy={busyMediaSlot === ach.mediaSlot}
                    label="Đổi ảnh thành tích"
                    onUploadFile={handleUploadCmsMedia}
                    onApplyUrl={handleApplyCmsMediaUrl}
                    onReset={handleResetCmsMedia}
                  >
                    <ScrollParallaxMedia
                      src={achImgSrc}
                      alt={ach.imageAlt || ach.title}
                      className="nitek-achievement-frame"
                      parallaxPct={3.5}
                      disableMotion={disableMotion}
                    />
                  </EditableImageSlot>

                  <div className="nitek-achievement-copy">
                    <EditableItemToolbar
                      editMode={isEditMode}
                      index={achIdx}
                      total={(achievementsSection.items || []).length}
                      onMoveUp={() =>
                        setDraftContent((prev) => ({
                          ...prev,
                          achievementsSection: {
                            ...prev.achievementsSection,
                            items: reorderArray(prev.achievementsSection.items, achIdx, achIdx - 1),
                          },
                        }))
                      }
                      onMoveDown={() =>
                        setDraftContent((prev) => ({
                          ...prev,
                          achievementsSection: {
                            ...prev.achievementsSection,
                            items: reorderArray(prev.achievementsSection.items, achIdx, achIdx + 1),
                          },
                        }))
                      }
                      onRemove={
                        (achievementsSection.items || []).length > 1
                          ? () =>
                              setDraftContent((prev) => ({
                                ...prev,
                                achievementsSection: {
                                  ...prev.achievementsSection,
                                  items: prev.achievementsSection.items.filter((_, i) => i !== achIdx),
                                },
                              }))
                          : undefined
                      }
                    />
                    <EditableText
                      editMode={isEditMode}
                      as="h3"
                      className="nitek-achievement-subhead"
                      value={ach.title}
                      onChange={(val) =>
                        setDraftContent((prev) => ({
                          ...prev,
                          achievementsSection: {
                            ...prev.achievementsSection,
                            items: prev.achievementsSection.items.map((item, i) =>
                              i === achIdx ? { ...item, title: val } : item
                            ),
                          },
                        }))
                      }
                    />
                    <EditableText
                      editMode={isEditMode}
                      as="p"
                      multiline
                      rows={3}
                      className="nitek-achievement-desc"
                      value={ach.description}
                      onChange={(val) =>
                        setDraftContent((prev) => ({
                          ...prev,
                          achievementsSection: {
                            ...prev.achievementsSection,
                            items: prev.achievementsSection.items.map((item, i) =>
                              i === achIdx ? { ...item, description: val } : item
                            ),
                          },
                        }))
                      }
                    />
                    <div className="nitek-achievement-teams">
                      {(ach.badges || []).map((badge, bIdx) => (
                        <span key={`${ach.id}-b-${bIdx}`} className="nitek-team-code">
                          <EditableText
                            editMode={isEditMode}
                            as="span"
                            value={badge}
                            onChange={(val) =>
                              setDraftContent((prev) => ({
                                ...prev,
                                achievementsSection: {
                                  ...prev.achievementsSection,
                                  items: prev.achievementsSection.items.map((item, i) =>
                                    i === achIdx
                                      ? {
                                          ...item,
                                          badges: item.badges.map((b, bi) =>
                                            bi === bIdx ? val : b
                                          ),
                                        }
                                      : item
                                  ),
                                },
                              }))
                            }
                          />
                          {isEditMode && (
                            <button
                              type="button"
                              className="nitek-cms-badge-del"
                              aria-label="Xóa huy hiệu"
                              onClick={() =>
                                setDraftContent((prev) => ({
                                  ...prev,
                                  achievementsSection: {
                                    ...prev.achievementsSection,
                                    items: prev.achievementsSection.items.map((item, i) =>
                                      i === achIdx
                                        ? {
                                            ...item,
                                            badges: item.badges.filter((_, bi) => bi !== bIdx),
                                          }
                                        : item
                                    ),
                                  },
                                }))
                              }
                            >
                              ×
                            </button>
                          )}
                        </span>
                      ))}
                      {isEditMode && (
                        <button
                          type="button"
                          className="nitek-cms-mini-btn"
                          onClick={() =>
                            setDraftContent((prev) => ({
                              ...prev,
                              achievementsSection: {
                                ...prev.achievementsSection,
                                items: prev.achievementsSection.items.map((item, i) =>
                                  i === achIdx
                                    ? {
                                        ...item,
                                        badges: [...(item.badges || []), 'Đội / Giải thưởng mới'],
                                      }
                                    : item
                                ),
                              },
                            }))
                          }
                        >
                          <IconPlus size={12} /> Thêm nhãn
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {isEditMode && (
            <div className="nitek-cms-section-add">
              <button
                type="button"
                className="nitek-cms-add-btn nitek-cms-add-btn--navy"
                onClick={() =>
                  setDraftContent((prev) => ({
                    ...prev,
                    achievementsSection: {
                      ...prev.achievementsSection,
                      items: [
                        ...(prev.achievementsSection.items || []),
                        {
                          id: `ach-${Date.now()}`,
                          mediaSlot: makeMediaSlotKey('achievement'),
                          imageAlt: 'Thành tích CLB NITEK',
                          title: 'Dấu ấn thành tích mới',
                          description: 'Mô tả thành tích thi đấu hoặc giải thưởng mới của CLB NITEK.',
                          badges: ['Giải thưởng mới'],
                        },
                      ],
                    },
                  }))
                }
              >
                <IconPlus size={14} /> Thêm mục thành tích
              </button>
            </div>
          )}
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
          <EditableSplitHeading
            editMode={isEditMode}
            id="nitek-honorees-heading"
            className="nitek-section-title"
            main={honoreesSection.headingMain}
            accent={honoreesSection.headingAccent}
            onChangeMain={(val) =>
              setDraftContent((prev) => ({
                ...prev,
                honoreesSection: { ...prev.honoreesSection, headingMain: val },
              }))
            }
            onChangeAccent={(val) =>
              setDraftContent((prev) => ({
                ...prev,
                honoreesSection: { ...prev.honoreesSection, headingAccent: val },
              }))
            }
          />
          <EditableText
            editMode={isEditMode}
            as="p"
            multiline
            className="nitek-section-sub"
            value={honoreesSection.subtitle}
            onChange={(val) =>
              setDraftContent((prev) => ({
                ...prev,
                honoreesSection: { ...prev.honoreesSection, subtitle: val },
              }))
            }
          />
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

                {isEditMode && (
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
            <EditableText
              editMode={isEditMode}
              as="span"
              multiline
              value={honoreesSection.emptyText}
              onChange={(val) =>
                setDraftContent((prev) => ({
                  ...prev,
                  honoreesSection: { ...prev.honoreesSection, emptyText: val },
                }))
              }
            />
          </div>
        )}

        {isEditMode && (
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
          <EditableSplitHeading
            editMode={isEditMode}
            id="nitek-gallery-heading"
            className="nitek-section-title"
            main={gallerySection.headingMain}
            accent={gallerySection.headingAccent}
            onChangeMain={(val) =>
              setDraftContent((prev) => ({
                ...prev,
                gallerySection: { ...prev.gallerySection, headingMain: val },
              }))
            }
            onChangeAccent={(val) =>
              setDraftContent((prev) => ({
                ...prev,
                gallerySection: { ...prev.gallerySection, headingAccent: val },
              }))
            }
          />
          <div className="nitek-gallery-lead">
            <EditableText
              editMode={isEditMode}
              as="p"
              multiline
              className="nitek-section-sub"
              style={{ justifySelf: 'start' }}
              value={gallerySection.subtitle}
              onChange={(val) =>
                setDraftContent((prev) => ({
                  ...prev,
                  gallerySection: { ...prev.gallerySection, subtitle: val },
                }))
              }
            />
            {isEditMode ? (
              <EditableText
                editMode
                value={gallerySection.fanpageLinkLabel}
                onChange={(val) =>
                  setDraftContent((prev) => ({
                    ...prev,
                    gallerySection: { ...prev.gallerySection, fanpageLinkLabel: val },
                  }))
                }
                className="nitek-btn-link"
              />
            ) : (
              <a
                href={globalInfo.fanpageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="nitek-btn-link"
              >
                <IconFacebook size={15} color="var(--nitek-blue-ink)" /> {gallerySection.fanpageLinkLabel} <IconArrowUpRight size={14} />
              </a>
            )}
          </div>
        </div>

        <div className="nitek-contact-sheet">
          {resolvedGalleryItems.map((item, idx) => (
            <div
              key={item.id || idx}
              className={`nitek-sheet-cell nitek-sheet-frame--${(idx % 6) + 1} ${isEditMode ? 'is-editing' : ''}`.trim()}
            >
              <EditableImageSlot
                editMode={isEditMode}
                slotKey={item.mediaSlot}
                isCustomized={Boolean(item.mediaSlot && mediaMap[item.mediaSlot])}
                busy={busyMediaSlot === item.mediaSlot}
                label="Đổi ảnh"
                compact
                onUploadFile={handleUploadCmsMedia}
                onApplyUrl={handleApplyCmsMediaUrl}
                onReset={handleResetCmsMedia}
                className="nitek-cms-sheet-media-wrap"
              >
                <motion.button
                  type="button"
                  onClick={() => {
                    if (!isEditMode) {
                      setLightboxState({ items: resolvedGalleryItems, index: idx });
                    }
                  }}
                  className="nitek-sheet-frame"
                  aria-label={`Phóng to ảnh: ${item.title}`}
                  initial={disableMotion ? false : { opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.12 }}
                  transition={{ duration: 0.48, delay: Math.min(idx * 0.045, 0.2), ease: EASE_SETTLE }}
                  whileTap={disableMotion ? undefined : { scale: 0.99 }}
                >
                  <img
                    src={item.src || workshopCertificatesImg}
                    alt={item.alt || item.title}
                    className="nitek-sheet-img"
                    loading="lazy"
                  />
                </motion.button>
              </EditableImageSlot>

              {isEditMode && (
                <div className="nitek-cms-gallery-edit-meta">
                  <EditableItemToolbar
                    editMode
                    horizontal
                    index={idx}
                    total={resolvedGalleryItems.length}
                    onMoveUp={() =>
                      setDraftContent((prev) => ({
                        ...prev,
                        gallerySection: {
                          ...prev.gallerySection,
                          items: reorderArray(prev.gallerySection.items, idx, idx - 1),
                        },
                      }))
                    }
                    onMoveDown={() =>
                      setDraftContent((prev) => ({
                        ...prev,
                        gallerySection: {
                          ...prev.gallerySection,
                          items: reorderArray(prev.gallerySection.items, idx, idx + 1),
                        },
                      }))
                    }
                    onRemove={() =>
                      setDraftContent((prev) => ({
                        ...prev,
                        gallerySection: {
                          ...prev.gallerySection,
                          items: prev.gallerySection.items.filter((_, i) => i !== idx),
                        },
                      }))
                    }
                  />
                  <EditableText
                    editMode
                    value={item.title}
                    placeholder="Tiêu đề khi mở ảnh..."
                    onChange={(val) =>
                      setDraftContent((prev) => ({
                        ...prev,
                        gallerySection: {
                          ...prev.gallerySection,
                          items: prev.gallerySection.items.map((g, gi) =>
                            gi === idx ? { ...g, title: val, alt: val } : g
                          ),
                        },
                      }))
                    }
                  />
                  <EditableText
                    editMode
                    value={item.caption}
                    placeholder="Chú thích ảnh..."
                    onChange={(val) =>
                      setDraftContent((prev) => ({
                        ...prev,
                        gallerySection: {
                          ...prev.gallerySection,
                          items: prev.gallerySection.items.map((g, gi) =>
                            gi === idx ? { ...g, caption: val } : g
                          ),
                        },
                      }))
                    }
                  />
                </div>
              )}
            </div>
          ))}
        </div>

        {isEditMode && (
          <div className="nitek-cms-section-add">
            <button
              type="button"
              className="nitek-cms-add-btn"
              onClick={() =>
                setDraftContent((prev) => ({
                  ...prev,
                  gallerySection: {
                    ...prev.gallerySection,
                    items: [
                      ...(prev.gallerySection.items || []),
                      {
                        id: `gal-${Date.now()}`,
                        mediaSlot: makeMediaSlotKey('gallery'),
                        context: 'Hoạt động CLB · Phòng STEM',
                        title: 'Ảnh tư liệu mới',
                        caption: 'Chú thích hoạt động CLB Robotics & IoT NITEK.',
                        alt: 'Ảnh tư liệu CLB NITEK',
                      },
                    ],
                  },
                }))
              }
            >
              <IconPlus size={14} /> Thêm khung ảnh tư liệu
            </button>
          </div>
        )}
      </motion.section>

      {/* ORGANIZATION STRUCTURE (Ban Cố vấn, Ban Chủ nhiệm & 3 Departments) */}
      <motion.section
        id="nitek-team"
        className="nitek-band"
        aria-labelledby="nitek-team-heading"
        {...revealMotion}
      >
        <div className="nitek-section-head">
          <EditableSplitHeading
            editMode={isEditMode}
            id="nitek-team-heading"
            className="nitek-section-title"
            main={teamSection.headingMain}
            accent={teamSection.headingAccent}
            onChangeMain={(val) =>
              setDraftContent((prev) => ({
                ...prev,
                teamSection: { ...prev.teamSection, headingMain: val },
              }))
            }
            onChangeAccent={(val) =>
              setDraftContent((prev) => ({
                ...prev,
                teamSection: { ...prev.teamSection, headingAccent: val },
              }))
            }
          />
          <EditableText
            editMode={isEditMode}
            as="p"
            multiline
            className="nitek-section-sub"
            value={teamSection.subtitle}
            onChange={(val) =>
              setDraftContent((prev) => ({
                ...prev,
                teamSection: { ...prev.teamSection, subtitle: val },
              }))
            }
          />
        </div>

        <div className="nitek-org-stack">
          {/* Tier A: Ban Cố vấn */}
          <div>
            <div className="nitek-advisory-split">
              <EditableImageSlot
                editMode={isEditMode}
                slotKey={teamSection.advisory?.mediaSlot}
                isCustomized={Boolean(
                  teamSection.advisory?.mediaSlot && mediaMap[teamSection.advisory.mediaSlot]
                )}
                busy={busyMediaSlot === teamSection.advisory?.mediaSlot}
                label="Đổi ảnh Ban Cố vấn"
                onUploadFile={handleUploadCmsMedia}
                onApplyUrl={handleApplyCmsMediaUrl}
                onReset={handleResetCmsMedia}
              >
                <button
                  type="button"
                  className="nitek-advisory-poster-btn"
                  onClick={() => {
                    if (!isEditMode) {
                      setLightboxState({ items: advisoryLightboxItems, index: 0 });
                    }
                  }}
                  aria-label="Phóng to ảnh Ban Cố vấn CLB NITEK"
                >
                  <img
                    src={advisoryPosterSrc || banCoVanImg}
                    alt={teamSection.advisory?.posterAlt || teamSection.advisory?.title}
                    loading="lazy"
                  />
                </button>
              </EditableImageSlot>

              <div className="nitek-advisory-body">
                <EditableText
                  editMode={isEditMode}
                  as="h3"
                  className="nitek-tier-title"
                  value={teamSection.advisory?.title}
                  onChange={(val) =>
                    setDraftContent((prev) => ({
                      ...prev,
                      teamSection: {
                        ...prev.teamSection,
                        advisory: { ...prev.teamSection.advisory, title: val },
                      },
                    }))
                  }
                />
                <EditableText
                  editMode={isEditMode}
                  as="p"
                  multiline
                  className="nitek-advisory-desc"
                  value={teamSection.advisory?.description}
                  onChange={(val) =>
                    setDraftContent((prev) => ({
                      ...prev,
                      teamSection: {
                        ...prev.teamSection,
                        advisory: { ...prev.teamSection.advisory, description: val },
                      },
                    }))
                  }
                />

                <div className="nitek-advisory-list">
                  {(teamSection.advisory?.members || []).map((advisor, advIdx) => (
                    <div key={advisor.id || advIdx} className="nitek-advisory-row">
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <EditableText
                          editMode={isEditMode}
                          as="div"
                          className="nitek-advisory-name"
                          value={advisor.name}
                          onChange={(val) =>
                            setDraftContent((prev) => ({
                              ...prev,
                              teamSection: {
                                ...prev.teamSection,
                                advisory: {
                                  ...prev.teamSection.advisory,
                                  members: prev.teamSection.advisory.members.map((m, mi) =>
                                    mi === advIdx ? { ...m, name: val } : m
                                  ),
                                },
                              },
                            }))
                          }
                        />
                        <EditableText
                          editMode={isEditMode}
                          as="div"
                          className="nitek-advisory-detail"
                          value={advisor.detail}
                          onChange={(val) =>
                            setDraftContent((prev) => ({
                              ...prev,
                              teamSection: {
                                ...prev.teamSection,
                                advisory: {
                                  ...prev.teamSection.advisory,
                                  members: prev.teamSection.advisory.members.map((m, mi) =>
                                    mi === advIdx ? { ...m, detail: val } : m
                                  ),
                                },
                              },
                            }))
                          }
                        />
                      </div>
                      <div className="nitek-cms-spec-val-wrap">
                        <EditableText
                          editMode={isEditMode}
                          as="span"
                          className="nitek-role-note"
                          value={advisor.role}
                          onChange={(val) =>
                            setDraftContent((prev) => ({
                              ...prev,
                              teamSection: {
                                ...prev.teamSection,
                                advisory: {
                                  ...prev.teamSection.advisory,
                                  members: prev.teamSection.advisory.members.map((m, mi) =>
                                    mi === advIdx ? { ...m, role: val } : m
                                  ),
                                },
                              },
                            }))
                          }
                        />
                        {isEditMode && (
                          <button
                            type="button"
                            className="nitek-cms-mini-btn nitek-cms-mini-btn--danger"
                            aria-label="Xóa cố vấn"
                            onClick={() =>
                              setDraftContent((prev) => ({
                                ...prev,
                                teamSection: {
                                  ...prev.teamSection,
                                  advisory: {
                                    ...prev.teamSection.advisory,
                                    members: prev.teamSection.advisory.members.filter(
                                      (_, mi) => mi !== advIdx
                                    ),
                                  },
                                },
                              }))
                            }
                          >
                            <IconX size={11} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {isEditMode && (
                    <button
                      type="button"
                      className="nitek-cms-mini-btn"
                      style={{ marginTop: 8, width: 'fit-content' }}
                      onClick={() =>
                        setDraftContent((prev) => ({
                          ...prev,
                          teamSection: {
                            ...prev.teamSection,
                            advisory: {
                              ...prev.teamSection.advisory,
                              members: [
                                ...(prev.teamSection.advisory.members || []),
                                {
                                  id: `adv-${Date.now()}`,
                                  name: 'Thầy / Cô mới',
                                  role: 'Cố vấn CLB',
                                  detail: 'Đồng hành chuyên môn CLB NITEK',
                                },
                              ],
                            },
                          },
                        }))
                      }
                    >
                      <IconPlus size={12} /> Thêm thầy/cô cố vấn
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Tier B: Ban Chủ nhiệm (Nhiệm kỳ 2025-2026) */}
          <div>
            <div className="nitek-tier-head">
              <EditableText
                editMode={isEditMode}
                as="h3"
                className="nitek-tier-title"
                value={teamSection.executiveHeading}
                onChange={(val) =>
                  setDraftContent((prev) => ({
                    ...prev,
                    teamSection: { ...prev.teamSection, executiveHeading: val },
                  }))
                }
              />
              <EditableText
                editMode={isEditMode}
                as="span"
                className="nitek-tier-sub"
                value={teamSection.executiveSub}
                onChange={(val) =>
                  setDraftContent((prev) => ({
                    ...prev,
                    teamSection: { ...prev.teamSection, executiveSub: val },
                  }))
                }
              />
            </div>

            <div className="nitek-exec-grid">
              {resolvedExecutiveBoard.map((leader, idx) => (
                <div key={leader.id || idx} className="nitek-cms-leader-wrap">
                  <EditableImageSlot
                    editMode={isEditMode}
                    slotKey={leader.mediaSlot}
                    isCustomized={Boolean(leader.mediaSlot && mediaMap[leader.mediaSlot])}
                    busy={busyMediaSlot === leader.mediaSlot}
                    label="Đổi ảnh"
                    compact
                    onUploadFile={handleUploadCmsMedia}
                    onApplyUrl={handleApplyCmsMediaUrl}
                    onReset={handleResetCmsMedia}
                  >
                    <motion.div
                      role={isEditMode ? undefined : 'button'}
                      tabIndex={isEditMode ? undefined : 0}
                      onClick={() => {
                        if (!isEditMode) {
                          setLightboxState({ items: executiveLightboxItems, index: idx });
                        }
                      }}
                      onKeyDown={(e) => {
                        if (!isEditMode && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          setLightboxState({ items: executiveLightboxItems, index: idx });
                        }
                      }}
                      className="nitek-leader-card"
                      aria-label={isEditMode ? undefined : `Phóng to ảnh ${leader.role} ${leader.name}`}
                      initial={disableMotion ? false : { opacity: 0, y: 14 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.12 }}
                      transition={{ duration: 0.5, delay: Math.min(idx * 0.06, 0.22), ease: EASE_SETTLE }}
                      whileTap={disableMotion ? undefined : { scale: 0.99 }}
                    >
                      <div className="nitek-leader-media">
                        <img
                          src={leader.src || hoLeHoangMinhImg}
                          alt={leader.alt || leader.name}
                          className="nitek-leader-img"
                          loading="lazy"
                        />
                      </div>
                      <div className="nitek-leader-meta">
                        <EditableText
                          editMode={isEditMode}
                          as="div"
                          className="nitek-leader-name"
                          value={leader.name}
                          onChange={(val) =>
                            setDraftContent((prev) => ({
                              ...prev,
                              teamSection: {
                                ...prev.teamSection,
                                executiveMembers: prev.teamSection.executiveMembers.map((l, li) =>
                                  li === idx ? { ...l, name: val, alt: val } : l
                                ),
                              },
                            }))
                          }
                        />
                        {isEditMode ? (
                          <div className="nitek-cms-leader-fields" onClick={(e) => e.stopPropagation()}>
                            <EditableText
                              editMode
                              value={leader.role}
                              placeholder="Chức vụ..."
                              onChange={(val) =>
                                setDraftContent((prev) => ({
                                  ...prev,
                                  teamSection: {
                                    ...prev.teamSection,
                                    executiveMembers: prev.teamSection.executiveMembers.map((l, li) =>
                                      li === idx ? { ...l, role: val } : l
                                    ),
                                  },
                                }))
                              }
                            />
                            <EditableText
                              editMode
                              value={leader.detail}
                              placeholder="Phụ trách / Lớp..."
                              onChange={(val) =>
                                setDraftContent((prev) => ({
                                  ...prev,
                                  teamSection: {
                                    ...prev.teamSection,
                                    executiveMembers: prev.teamSection.executiveMembers.map((l, li) =>
                                      li === idx ? { ...l, detail: val } : l
                                    ),
                                  },
                                }))
                              }
                            />
                          </div>
                        ) : (
                          <div className={`nitek-leader-role ${leader.isPresident ? 'is-president' : ''}`}>
                            {leader.role} · {leader.detail}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  </EditableImageSlot>

                  <EditableItemToolbar
                    editMode={isEditMode}
                    horizontal
                    index={idx}
                    total={resolvedExecutiveBoard.length}
                    onMoveUp={() =>
                      setDraftContent((prev) => ({
                        ...prev,
                        teamSection: {
                          ...prev.teamSection,
                          executiveMembers: reorderArray(
                            prev.teamSection.executiveMembers,
                            idx,
                            idx - 1
                          ),
                        },
                      }))
                    }
                    onMoveDown={() =>
                      setDraftContent((prev) => ({
                        ...prev,
                        teamSection: {
                          ...prev.teamSection,
                          executiveMembers: reorderArray(
                            prev.teamSection.executiveMembers,
                            idx,
                            idx + 1
                          ),
                        },
                      }))
                    }
                    onRemove={() =>
                      setDraftContent((prev) => ({
                        ...prev,
                        teamSection: {
                          ...prev.teamSection,
                          executiveMembers: prev.teamSection.executiveMembers.filter(
                            (_, li) => li !== idx
                          ),
                        },
                      }))
                    }
                  />
                </div>
              ))}
            </div>

            {isEditMode && (
              <div className="nitek-cms-section-add">
                <button
                  type="button"
                  className="nitek-cms-add-btn"
                  onClick={() =>
                    setDraftContent((prev) => ({
                      ...prev,
                      teamSection: {
                        ...prev.teamSection,
                        executiveMembers: [
                          ...(prev.teamSection.executiveMembers || []),
                          {
                            id: `exec-${Date.now()}`,
                            mediaSlot: makeMediaSlotKey('exec'),
                            name: 'Thành viên Ban Chủ nhiệm',
                            role: 'Phó Chủ nhiệm',
                            isPresident: false,
                            term: 'Nhiệm kỳ 2025–2026',
                            detail: 'Phụ trách chuyên môn',
                            alt: 'Thành viên Ban Chủ nhiệm CLB NITEK',
                          },
                        ],
                      },
                    }))
                  }
                >
                  <IconPlus size={14} /> Thêm thành viên Ban Chủ nhiệm
                </button>
              </div>
            )}
          </div>

          {/* Tier C: 3 Ban chuyên trách */}
          <div>
            <div className="nitek-tier-head nitek-tier-head--flush nitek-tier-head--prominent">
              <EditableText
                editMode={isEditMode}
                as="h3"
                className="nitek-tier-title"
                value={teamSection.departmentsHeading}
                onChange={(val) =>
                  setDraftContent((prev) => ({
                    ...prev,
                    teamSection: { ...prev.teamSection, departmentsHeading: val },
                  }))
                }
              />
              <EditableText
                editMode={isEditMode}
                as="span"
                className="nitek-tier-sub"
                value={teamSection.departmentsSub}
                onChange={(val) =>
                  setDraftContent((prev) => ({
                    ...prev,
                    teamSection: { ...prev.teamSection, departmentsSub: val },
                  }))
                }
              />
            </div>

            <div className="nitek-dept-ledger">
              {(teamSection.departments || []).map((dept, deptIdx) => {
                const isOpen = isEditMode || openDeptCode === dept.code;
                const panelId = `nitek-dept-panel-${dept.code}`;
                return (
                  <div
                    key={dept.code || deptIdx}
                    className={`nitek-dept-row ${isOpen ? 'is-open' : ''}`}
                  >
                    <div
                      role={isEditMode ? undefined : 'button'}
                      tabIndex={isEditMode ? undefined : 0}
                      className="nitek-dept-trigger"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => {
                        if (!isEditMode) {
                          setOpenDeptCode((prev) => (prev === dept.code ? null : dept.code));
                        }
                      }}
                      onKeyDown={(e) => {
                        if (!isEditMode && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          setOpenDeptCode((prev) => (prev === dept.code ? null : dept.code));
                        }
                      }}
                    >
                      <EditableText
                        editMode={isEditMode}
                        as="span"
                        className="nitek-dept-name"
                        value={dept.name}
                        onChange={(val) =>
                          setDraftContent((prev) => ({
                            ...prev,
                            teamSection: {
                              ...prev.teamSection,
                              departments: prev.teamSection.departments.map((d, di) =>
                                di === deptIdx ? { ...d, name: val } : d
                              ),
                            },
                          }))
                        }
                      />
                      <EditableText
                        editMode={isEditMode}
                        as="span"
                        className="nitek-dept-scope"
                        value={dept.summary}
                        onChange={(val) =>
                          setDraftContent((prev) => ({
                            ...prev,
                            teamSection: {
                              ...prev.teamSection,
                              departments: prev.teamSection.departments.map((d, di) =>
                                di === deptIdx ? { ...d, summary: val } : d
                              ),
                            },
                          }))
                        }
                      />
                      <span className="nitek-dept-meta">
                        <span className="nitek-dept-lead">
                          Trưởng ban:{' '}
                          <EditableText
                            editMode={isEditMode}
                            as="span"
                            value={dept.lead}
                            onChange={(val) =>
                              setDraftContent((prev) => ({
                                ...prev,
                                teamSection: {
                                  ...prev.teamSection,
                                  departments: prev.teamSection.departments.map((d, di) =>
                                    di === deptIdx ? { ...d, lead: val } : d
                                  ),
                                },
                              }))
                            }
                          />
                        </span>
                        {isEditMode ? (
                          <EditableItemToolbar
                            editMode
                            index={deptIdx}
                            total={(teamSection.departments || []).length}
                            onMoveUp={() =>
                              setDraftContent((prev) => ({
                                ...prev,
                                teamSection: {
                                  ...prev.teamSection,
                                  departments: reorderArray(
                                    prev.teamSection.departments,
                                    deptIdx,
                                    deptIdx - 1
                                  ),
                                },
                              }))
                            }
                            onMoveDown={() =>
                              setDraftContent((prev) => ({
                                ...prev,
                                teamSection: {
                                  ...prev.teamSection,
                                  departments: reorderArray(
                                    prev.teamSection.departments,
                                    deptIdx,
                                    deptIdx + 1
                                  ),
                                },
                              }))
                            }
                            onRemove={() =>
                              setDraftContent((prev) => ({
                                ...prev,
                                teamSection: {
                                  ...prev.teamSection,
                                  departments: prev.teamSection.departments.filter(
                                    (_, di) => di !== deptIdx
                                  ),
                                },
                              }))
                            }
                          />
                        ) : (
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
                        )}
                      </span>
                    </div>

                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          id={panelId}
                          className="nitek-dept-detail"
                          initial={disableMotion ? false : { height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={disableMotion ? undefined : { height: 0, opacity: 0 }}
                          transition={{ duration: 0.24, ease: EASE_OUT }}
                        >
                          <div
                            className={`nitek-dept-detail-inner ${
                              (dept.groups || []).length > 1 || isEditMode ? 'is-multi' : 'is-single'
                            }`}
                          >
                            {(dept.groups || []).length > 1 || isEditMode ? (
                              (dept.groups || []).map((g, gIdx) => (
                                <div key={g.id || gIdx} className="nitek-dept-subcol">
                                  <EditableText
                                    editMode={isEditMode}
                                    as="span"
                                    className="nitek-dept-group-title"
                                    value={g.label}
                                    placeholder="Tên nhóm / tiểu ban"
                                    onChange={(val) =>
                                      setDraftContent((prev) => ({
                                        ...prev,
                                        teamSection: {
                                          ...prev.teamSection,
                                          departments: prev.teamSection.departments.map((d, di) =>
                                            di === deptIdx
                                              ? {
                                                  ...d,
                                                  groups: d.groups.map((gr, gi) =>
                                                    gi === gIdx ? { ...gr, label: val } : gr
                                                  ),
                                                }
                                              : d
                                          ),
                                        },
                                      }))
                                    }
                                  />
                                  {isEditMode ? (
                                    <div className="nitek-cms-leader-fields">
                                      <EditableText
                                        editMode
                                        value={g.lead || ''}
                                        placeholder="Trưởng tiểu ban (để trống nếu không có)"
                                        onChange={(val) =>
                                          setDraftContent((prev) => ({
                                            ...prev,
                                            teamSection: {
                                              ...prev.teamSection,
                                              departments: prev.teamSection.departments.map((d, di) =>
                                                di === deptIdx
                                                  ? {
                                                      ...d,
                                                      groups: d.groups.map((gr, gi) =>
                                                        gi === gIdx ? { ...gr, lead: val } : gr
                                                      ),
                                                    }
                                                  : d
                                              ),
                                            },
                                          }))
                                        }
                                      />
                                      <EditableText
                                        editMode
                                        value={g.members || ''}
                                        placeholder="Danh sách thành viên..."
                                        onChange={(val) =>
                                          setDraftContent((prev) => ({
                                            ...prev,
                                            teamSection: {
                                              ...prev.teamSection,
                                              departments: prev.teamSection.departments.map((d, di) =>
                                                di === deptIdx
                                                  ? {
                                                      ...d,
                                                      groups: d.groups.map((gr, gi) =>
                                                        gi === gIdx ? { ...gr, members: val } : gr
                                                      ),
                                                    }
                                                  : d
                                              ),
                                            },
                                          }))
                                        }
                                      />
                                      {(dept.groups || []).length > 1 && (
                                        <button
                                          type="button"
                                          className="nitek-cms-mini-btn nitek-cms-mini-btn--danger"
                                          onClick={() =>
                                            setDraftContent((prev) => ({
                                              ...prev,
                                              teamSection: {
                                                ...prev.teamSection,
                                                departments: prev.teamSection.departments.map((d, di) =>
                                                  di === deptIdx
                                                    ? {
                                                        ...d,
                                                        groups: d.groups.filter((_, gi) => gi !== gIdx),
                                                      }
                                                    : d
                                                ),
                                              },
                                            }))
                                          }
                                        >
                                          <IconTrash size={11} /> Xóa nhóm
                                        </button>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="nitek-dept-group-sub">
                                      {g.lead ? (
                                        <>
                                          Trưởng: <strong>{g.lead}</strong> · {g.members}
                                        </>
                                      ) : (
                                        g.members
                                      )}
                                    </span>
                                  )}
                                </div>
                              ))
                            ) : (
                              <>
                                <span className="nitek-dept-group-label">
                                  {dept.groups[0]?.label}
                                </span>
                                <span className="nitek-dept-group-members">
                                  {dept.groups[0]?.members}
                                </span>
                              </>
                            )}
                            {isEditMode && (
                              <div className="nitek-dept-subcol">
                                <button
                                  type="button"
                                  className="nitek-cms-mini-btn"
                                  onClick={() =>
                                    setDraftContent((prev) => ({
                                      ...prev,
                                      teamSection: {
                                        ...prev.teamSection,
                                        departments: prev.teamSection.departments.map((d, di) =>
                                          di === deptIdx
                                            ? {
                                                ...d,
                                                groups: [
                                                  ...(d.groups || []),
                                                  {
                                                    id: `grp-${Date.now()}`,
                                                    label: 'Tiểu ban mới',
                                                    lead: '',
                                                    members: 'Thành viên 1 · Thành viên 2',
                                                  },
                                                ],
                                              }
                                            : d
                                        ),
                                      },
                                    }))
                                  }
                                >
                                  <IconPlus size={12} /> Thêm tiểu ban / nhóm
                                </button>
                              </div>
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>

            {isEditMode && (
              <div className="nitek-cms-section-add">
                <button
                  type="button"
                  className="nitek-cms-add-btn"
                  onClick={() =>
                    setDraftContent((prev) => ({
                      ...prev,
                      teamSection: {
                        ...prev.teamSection,
                        departments: [
                          ...(prev.teamSection.departments || []),
                          {
                            code: `DEPT-${Date.now()}`,
                            name: 'Ban mới',
                            lead: 'Trưởng ban',
                            summary: 'Mô tả chức năng nhiệm vụ của ban',
                            groups: [
                              {
                                id: `grp-${Date.now()}`,
                                label: 'Thành viên',
                                lead: '',
                                members: 'Danh sách thành viên',
                              },
                            ],
                          },
                        ],
                      },
                    }))
                  }
                >
                  <IconPlus size={14} /> Thêm ban chuyên trách
                </button>
              </div>
            )}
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
            <EditableSplitHeading
              editMode={isEditMode}
              id="nitek-cert-heading"
              className="nitek-section-title"
              style={{ marginBottom: 14 }}
              main={certificatesSection.headingMain}
              accent={certificatesSection.headingAccent}
              onChangeMain={(val) =>
                setDraftContent((prev) => ({
                  ...prev,
                  certificatesSection: { ...prev.certificatesSection, headingMain: val },
                }))
              }
              onChangeAccent={(val) =>
                setDraftContent((prev) => ({
                  ...prev,
                  certificatesSection: { ...prev.certificatesSection, headingAccent: val },
                }))
              }
            />
            {isEditMode ? (
              <EditableText
                editMode
                as="p"
                multiline
                className="nitek-section-sub"
                style={{ justifySelf: 'start', marginBottom: 18 }}
                value={certificatesSection.descriptionPrefix}
                onChange={(val) =>
                  setDraftContent((prev) => ({
                    ...prev,
                    certificatesSection: { ...prev.certificatesSection, descriptionPrefix: val },
                  }))
                }
              />
            ) : (
              <p className="nitek-section-sub" style={{ justifySelf: 'start', marginBottom: 18 }}>
                {certificatesSection.descriptionPrefix}{' '}
                {certStats.validCount > 0
                  ? `${certStats.validCount} chứng nhận hợp lệ trong cơ sở dữ liệu NITEK.`
                  : 'cơ sở dữ liệu NITEK.'}
              </p>
            )}
            {isEditMode ? (
              <div className="nitek-cms-inline-cta">
                <EditableText
                  editMode
                  value={certificatesSection.sampleBtnLabel}
                  onChange={(val) =>
                    setDraftContent((prev) => ({
                      ...prev,
                      certificatesSection: { ...prev.certificatesSection, sampleBtnLabel: val },
                    }))
                  }
                  placeholder="Nhãn nút mẫu"
                />
                <EditableText
                  editMode
                  value={certificatesSection.sampleCode}
                  onChange={(val) =>
                    setDraftContent((prev) => ({
                      ...prev,
                      certificatesSection: { ...prev.certificatesSection, sampleCode: val },
                    }))
                  }
                  placeholder="Mã mẫu (VD: N26-UTP1-5EEG)"
                />
              </div>
            ) : (
              <button
                type="button"
                className="nitek-btn-outline"
                onClick={() => handleCertSearch(certificatesSection.sampleCode || 'N26-UTP1-5EEG')}
                style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5, minHeight: 40, padding: '8px 14px' }}
              >
                {certificatesSection.sampleBtnLabel} {certificatesSection.sampleCode}
              </button>
            )}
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
                placeholder={certificatesSection.inputPlaceholder}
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
                {certLoading ? 'Đang xác thực...' : certificatesSection.submitBtnLabel}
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
          <EditableSplitHeading
            editMode={isEditMode}
            id="nitek-members-heading"
            className="nitek-section-title"
            main={membersSection.headingMain}
            accent={membersSection.headingAccent}
            onChangeMain={(val) =>
              setDraftContent((prev) => ({
                ...prev,
                membersSection: { ...prev.membersSection, headingMain: val },
              }))
            }
            onChangeAccent={(val) =>
              setDraftContent((prev) => ({
                ...prev,
                membersSection: { ...prev.membersSection, headingAccent: val },
              }))
            }
          />
          <EditableText
            editMode={isEditMode}
            as="p"
            multiline
            className="nitek-section-sub"
            value={membersSection.subtitle}
            onChange={(val) =>
              setDraftContent((prev) => ({
                ...prev,
                membersSection: { ...prev.membersSection, subtitle: val },
              }))
            }
          />
        </div>

        {/* Next / Active Club Session Card */}
        <div className="nitek-session-ledger">
          {nextSession ? (
            <h3 style={{ fontSize: 22, fontWeight: 500, color: 'var(--nitek-ink-strong)', margin: '0 0 10px' }}>
              {nextSession.title}
            </h3>
          ) : (
            <EditableText
              editMode={isEditMode}
              as="h3"
              style={{ fontSize: 22, fontWeight: 500, color: 'var(--nitek-ink-strong)', margin: '0 0 10px' }}
              value={membersSection.emptySessionTitle}
              onChange={(val) =>
                setDraftContent((prev) => ({
                  ...prev,
                  membersSection: { ...prev.membersSection, emptySessionTitle: val },
                }))
              }
            />
          )}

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
            placeholder={membersSection.searchPlaceholder}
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
            <IconFileText size={15} /> {membersSection.absenceBtnLabel}
          </button>
          <div className="nitek-gen-filter-group" role="tablist" aria-label="Lọc theo thế hệ thành viên">
            {[
              { id: 'all', label: `Tất cả (${members.length})` },
              { id: 'GEN I', label: `GEN I (${genICount})` },
              { id: 'GEN II', label: `GEN II (${genIICount})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={memberGenFilter === tab.id}
                className={`nitek-gen-filter-btn ${memberGenFilter === tab.id ? 'is-active' : ''} ${tab.id === 'GEN II' ? 'is-gen-2' : ''}`}
                onClick={() => setMemberGenFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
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
              const genTag = getMemberGenTag(m);
              const roleDetail = getMemberRoleDetail(m);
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
                    <div className="public-member-meta">
                      {m.class_name && (
                        <span className="public-member-class">
                          <IconSchool size={12} color="var(--nitek-blue-ink)" /> {m.class_name}
                        </span>
                      )}
                      {genTag && (
                        <span
                          className={`public-member-gen-badge ${genTag === 'GEN II' ? 'is-gen-2' : 'is-gen-1'}`}
                        >
                          {genTag}
                        </span>
                      )}
                      {!isTeacher && roleDetail && (
                        <span className="public-member-dept">{roleDetail}</span>
                      )}
                    </div>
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
                        marginLeft: 'auto',
                      }}
                    >
                      <IconSchool size={14} /> Giáo Viên · Không điểm danh
                    </span>
                  ) : (
                    <>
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

                      <button
                        id={`btn-public-get-qr-${m.id}`}
                        type="button"
                        className="nitek-btn-primary nitek-btn-compact public-member-qr-btn"
                        onClick={() => onSelectQrMember(m)}
                        title="Bấm để lấy mã QR điểm danh cá nhân"
                      >
                        <IconQrCode size={14} /> Lấy Mã QR
                      </button>
                    </>
                  )}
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
            <EditableImageSlot
              editMode={isEditMode}
              slotKey={footerData.logoSlot}
              isCustomized={Boolean(footerData.logoSlot && mediaMap[footerData.logoSlot])}
              busy={busyMediaSlot === footerData.logoSlot}
              label="Logo"
              maxDim={512}
              compact
              onUploadFile={handleUploadCmsMedia}
              onApplyUrl={handleApplyCmsMediaUrl}
              onReset={handleResetCmsMedia}
            >
              <img
                src={footerLogoSrc}
                alt="NITEK"
                style={{ width: 42, height: 42, borderRadius: 2, objectFit: 'cover', border: '1px solid var(--nitek-line-strong)' }}
              />
            </EditableImageSlot>
            <div style={{ flex: 1, minWidth: 0 }}>
              <EditableText
                editMode={isEditMode}
                as="div"
                style={{ fontFamily: 'var(--font-display)', fontWeight: 500, fontSize: 20, letterSpacing: '-0.02em', color: 'var(--nitek-ink-strong)' }}
                value={footerData.brandTitle}
                onChange={(val) =>
                  setDraftContent((prev) => ({
                    ...prev,
                    footer: { ...prev.footer, brandTitle: val },
                  }))
                }
              />
              <EditableText
                editMode={isEditMode}
                as="div"
                style={{ fontSize: 13.5, fontStyle: 'italic', color: 'var(--nitek-ink-muted)' }}
                value={footerData.slogan}
                onChange={(val) =>
                  setDraftContent((prev) => ({
                    ...prev,
                    footer: { ...prev.footer, slogan: val },
                  }))
                }
              />
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: 'var(--nitek-ink-muted)', marginTop: 12 }}>
            <IconMapPin size={15} color="var(--nitek-blue-ink)" />
            <EditableText
              editMode={isEditMode}
              as="span"
              value={globalInfo.locationText}
              onChange={(val) =>
                setDraftContent((prev) => ({
                  ...prev,
                  global: { ...prev.global, locationText: val },
                }))
              }
            />
          </div>
        </div>

        <div>
          <EditableText
            editMode={isEditMode}
            as="div"
            className="nitek-footer-title"
            value={footerData.col2Title}
            onChange={(val) =>
              setDraftContent((prev) => ({
                ...prev,
                footer: { ...prev.footer, col2Title: val },
              }))
            }
          />
          <div className="nitek-footer-links">
            <button
              type="button"
              className="nitek-footer-link"
              onClick={() => {
                if (!isEditMode) scrollToSection('nitek-certificates', true);
              }}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}
            >
              <IconAward size={15} color="var(--nitek-blue-ink)" />
              <EditableText
                editMode={isEditMode}
                as="span"
                value={footerData.certLinkLabel}
                onChange={(val) =>
                  setDraftContent((prev) => ({
                    ...prev,
                    footer: { ...prev.footer, certLinkLabel: val },
                  }))
                }
              />
            </button>
            <button
              type="button"
              className="nitek-footer-link"
              onClick={() => {
                if (!isEditMode) scrollToSection('nitek-members');
              }}
              style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}
            >
              <IconQrCode size={15} color="var(--nitek-blue-ink)" />
              <EditableText
                editMode={isEditMode}
                as="span"
                value={footerData.memberLinkLabel}
                onChange={(val) =>
                  setDraftContent((prev) => ({
                    ...prev,
                    footer: { ...prev.footer, memberLinkLabel: val },
                  }))
                }
              />
            </button>
            {hasActiveEvents && onSwitchToEvents && (
              <button
                type="button"
                className="nitek-footer-link"
                onClick={() => {
                  if (!isEditMode) onSwitchToEvents();
                }}
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}
              >
                <IconCalendar size={15} color="var(--nitek-blue-ink)" />
                <EditableText
                  editMode={isEditMode}
                  as="span"
                  value={footerData.eventLinkLabel}
                  onChange={(val) =>
                    setDraftContent((prev) => ({
                      ...prev,
                      footer: { ...prev.footer, eventLinkLabel: val },
                    }))
                  }
                />
              </button>
            )}
          </div>
        </div>

        <div>
          <EditableText
            editMode={isEditMode}
            as="div"
            className="nitek-footer-title"
            value={footerData.col3Title}
            onChange={(val) =>
              setDraftContent((prev) => ({
                ...prev,
                footer: { ...prev.footer, col3Title: val },
              }))
            }
          />
          <div className="nitek-footer-links">
            {isEditMode ? (
              <div className="nitek-cms-leader-fields">
                <EditableText
                  editMode
                  value={footerData.fanpageLabel}
                  placeholder="Nhãn Fanpage"
                  onChange={(val) =>
                    setDraftContent((prev) => ({
                      ...prev,
                      footer: { ...prev.footer, fanpageLabel: val },
                    }))
                  }
                />
                <EditableText
                  editMode
                  value={globalInfo.clubEmail}
                  placeholder="Email CLB"
                  onChange={(val) =>
                    setDraftContent((prev) => ({
                      ...prev,
                      global: { ...prev.global, clubEmail: val },
                    }))
                  }
                />
                <EditableText
                  editMode
                  value={globalInfo.contactPhoneLabel}
                  placeholder="Số điện thoại & tên liên hệ"
                  onChange={(val) =>
                    setDraftContent((prev) => ({
                      ...prev,
                      global: { ...prev.global, contactPhoneLabel: val },
                    }))
                  }
                />
                <button
                  type="button"
                  className="nitek-cms-mini-btn"
                  onClick={() => setShowGlobalCmsModal(true)}
                >
                  <IconSettings size={12} /> Sửa URL Fanpage &amp; tel:
                </button>
              </div>
            ) : (
              <>
                <a className="nitek-footer-link" href={globalInfo.fanpageUrl} target="_blank" rel="noopener noreferrer">
                  <IconFacebook size={15} color="var(--nitek-blue-ink)" /> {footerData.fanpageLabel}
                </a>
                <a className="nitek-footer-link" href={`mailto:${globalInfo.clubEmail}`}>
                  <IconMail size={15} color="var(--nitek-blue-ink)" /> {globalInfo.clubEmail}
                </a>
                <a className="nitek-footer-link" href={globalInfo.contactPhoneHref}>
                  <IconUser size={15} color="var(--nitek-blue-ink)" /> {globalInfo.contactPhoneLabel}
                </a>
              </>
            )}
          </div>
        </div>
      </footer>

      <JoinClubModal
        isOpen={showJoinModal}
        onClose={() => setShowJoinModal(false)}
        joinModal={content.joinModal}
        globalInfo={globalInfo}
      />

      <GlobalCmsSettingsModal
        isOpen={isEditMode && showGlobalCmsModal}
        onClose={() => setShowGlobalCmsModal(false)}
        content={draftContent}
        onUpdate={setDraftContent}
      />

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
                  onTouchStart={handleLightboxTouchStart}
                  onTouchEnd={handleLightboxTouchEnd}
                  className="nitek-lightbox-dialog"
                >
                  <div
                    className="nitek-lightbox-media-card"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <img
                      key={lightboxState.items[lightboxState.index].src}
                      src={lightboxState.items[lightboxState.index].src}
                      alt={lightboxState.items[lightboxState.index].alt}
                      className="nitek-lightbox-img"
                    />
                    <button
                      type="button"
                      aria-label="Đóng ảnh"
                      onClick={() => setLightboxState(null)}
                      className="nitek-lightbox-close-btn"
                    >
                      <IconX size={18} />
                    </button>
                  </div>

                  <div
                    className="nitek-lightbox-meta"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="nitek-lightbox-copy">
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
