import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSettings } from '../contexts/SettingsContext';
import {
  IconSettings,
  IconX,
  IconCheck,
  IconTicket,
  IconUsers,
  IconZap,
  IconSparkles,
  IconShield,
} from './common/CustomIcons';

export default function DefaultViewSettingsModal({ isOpen, onClose }) {
  const { defaultLandingView, setDefaultLandingView, webMode, setWebMode } = useSettings();
  const [selectedMode, setSelectedMode] = useState(webMode || 'basic');
  const [selectedView, setSelectedView] = useState(defaultLandingView);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedMode(webMode || 'basic');
    setSelectedView(defaultLandingView || 'auto');
    setSavedSuccess(false);
  }, [isOpen, webMode, defaultLandingView]);

  if (!isOpen) return null;

  const triggerSavedToast = () => {
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2400);
  };

  const handleSelectWebMode = async (mode) => {
    setSelectedMode(mode);
    setSaving(true);
    try {
      await setWebMode(mode);
      triggerSavedToast();
    } finally {
      setSaving(false);
    }
  };

  const handleSelectView = async (view) => {
    setSelectedView(view);
    setSaving(true);
    try {
      await setDefaultLandingView(view);
      triggerSavedToast();
    } finally {
      setSaving(false);
    }
  };

  const modeOptions = [
    {
      id: 'basic',
      title: 'Chế độ Cơ Bản (CLB NITEK)',
      badge: 'Chỉ Điểm Danh CLB',
      badgeColor: '#10b981',
      badgeBg: 'rgba(16, 185, 129, 0.14)',
      badgeBorder: 'rgba(16, 185, 129, 0.32)',
      icon: IconUsers,
      iconColor: '#10b981',
      iconBg: 'rgba(16, 185, 129, 0.15)',
      description:
        'Ẩn các mục Sự Kiện khỏi thanh điều hướng. Hệ thống tập trung hoàn toàn vào điểm danh CLB, và Trang Công Khai hiển thị Landing Page giới thiệu CLB + tra cứu chứng nhận + thành viên CLB.',
    },
    {
      id: 'event',
      title: 'Chế độ Có Sự Kiện (Đầy đủ)',
      badge: 'CLB + Sự Kiện',
      badgeColor: '#3b82f6',
      badgeBg: 'rgba(59, 130, 246, 0.14)',
      badgeBorder: 'rgba(59, 130, 246, 0.32)',
      icon: IconTicket,
      iconColor: '#3b82f6',
      iconBg: 'rgba(59, 130, 246, 0.15)',
      description:
        'Bật thêm toàn bộ phân hệ Sự Kiện & Khách Mời (Soát Vé Event, Quản Lý sự kiện, Bộ chọn Sự kiện) song song với điểm danh CLB.',
    },
  ];

  const landingOptions = [
    {
      id: 'auto',
      title: 'Tự động thông minh',
      badge: 'Khuyên Dùng',
      badgeColor: '#10b981',
      badgeBg: 'rgba(16, 185, 129, 0.15)',
      badgeBorder: 'rgba(16, 185, 129, 0.3)',
      icon: IconZap,
      iconColor: '#3b82f6',
      iconBg: 'rgba(59, 130, 246, 0.15)',
      description:
        'Ưu tiên hiển thị Sự Kiện khi có sự kiện đang/sắp diễn ra; nếu chưa có sự kiện sẽ tự động chuyển sang CLB NITEK.',
    },
    {
      id: 'event',
      title: 'Sự Kiện & Khách Mời',
      badge: 'Ưu tiên Event',
      badgeColor: '#3b82f6',
      badgeBg: 'rgba(59, 130, 246, 0.15)',
      badgeBorder: 'rgba(59, 130, 246, 0.3)',
      icon: IconTicket,
      iconColor: '#3b82f6',
      iconBg: 'rgba(59, 130, 246, 0.15)',
      description: 'Mặc định mở tab Sự Kiện & Khách Mời khi truy cập Trang Công Khai.',
    },
    {
      id: 'club',
      title: 'CLB NITEK & Thành Viên',
      badge: 'Ưu tiên CLB',
      badgeColor: '#0284c7',
      badgeBg: 'rgba(2, 132, 199, 0.15)',
      badgeBorder: 'rgba(2, 132, 199, 0.3)',
      icon: IconUsers,
      iconColor: '#0284c7',
      iconBg: 'rgba(2, 132, 199, 0.15)',
      description: 'Mặc định mở Landing Page CLB NITEK & Thành Viên khi truy cập Trang Công Khai.',
    },
  ];

  return createPortal(
    <div
      className="modal-overlay"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        background: 'rgba(0,0,0,0.82)',
        backdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
      onClick={onClose}
    >
      <div
        className="modal-card"
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-xl)',
          maxWidth: 620,
          width: '100%',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 70px rgba(0,0,0,0.6)',
          overflow: 'hidden',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '18px 24px',
            borderBottom: '1px solid var(--border-color)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: 'rgba(255,255,255,0.02)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                background: 'linear-gradient(135deg, #1e3a8a, #2563eb)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
              }}
            >
              <IconSettings size={22} color="#fff" />
            </div>
            <div>
              <h3 style={{ fontSize: 17, fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
                Cài Đặt Chế Độ Hệ Thống
              </h3>
              <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0 }}>
                Chuyển đổi giữa Chế độ Cơ Bản (CLB) và Chế độ Có Sự Kiện
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            aria-label="Đóng cài đặt"
            style={{ width: 34, height: 34, borderRadius: '50%', padding: 0 }}
          >
            <IconX size={16} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: 24, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
          {savedSuccess && (
            <div
              style={{
                background: 'rgba(16, 185, 129, 0.15)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                borderRadius: 'var(--radius-md)',
                padding: '10px 16px',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                color: '#34d399',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              <IconCheck size={16} color="#34d399" />
              Đã lưu thay đổi chế độ hệ thống!
            </div>
          )}

          {/* Section 1: 2 Web Modes */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.8, color: 'var(--text-muted)', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <IconShield size={14} color="var(--accent-primary)" />
              1. Chế độ hoạt động của Website
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {modeOptions.map((opt) => {
                const IconComp = opt.icon;
                const isSelected = selectedMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    id={`btn-set-web-mode-${opt.id}`}
                    disabled={saving}
                    onClick={() => handleSelectWebMode(opt.id)}
                    style={{
                      padding: 15,
                      borderRadius: 'var(--radius-lg)',
                      border: isSelected ? '2px solid var(--accent-primary)' : '1px solid var(--border-color)',
                      background: isSelected ? 'rgba(37, 99, 235, 0.1)' : 'var(--bg-secondary)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 14,
                      width: '100%',
                    }}
                  >
                    <div
                      style={{
                        width: 42,
                        height: 42,
                        borderRadius: 10,
                        background: opt.iconBg,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <IconComp size={20} color={opt.iconColor} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                          {opt.title}
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 12,
                            background: opt.badgeBg,
                            color: opt.badgeColor,
                            border: `1px solid ${opt.badgeBorder}`,
                          }}
                        >
                          {opt.badge}
                        </span>
                        {isSelected && (
                          <span style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 700, color: '#10b981', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <IconCheck size={14} color="#10b981" /> Đang bật
                          </span>
                        )}
                      </div>
                      <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
                        {opt.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 2: Landing sub-view default (only relevant in Event mode) */}
          {selectedMode === 'event' && (
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.8, color: 'var(--text-muted)', marginBottom: 10 }}>
                2. Tab mở mặc định ở Trang Công Khai (Khi bật Sự Kiện)
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {landingOptions.map((opt) => {
                  const IconComp = opt.icon;
                  const isSelected = selectedView === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={saving}
                      onClick={() => handleSelectView(opt.id)}
                      style={{
                        padding: 13,
                        borderRadius: 'var(--radius-md)',
                        border: isSelected ? '2px solid var(--accent-primary)' : '1px solid var(--border-color)',
                        background: isSelected ? 'rgba(59, 130, 246, 0.08)' : 'var(--bg-secondary)',
                        cursor: 'pointer',
                        textAlign: 'left',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 12,
                        width: '100%',
                      }}
                    >
                      <div
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 10,
                          background: opt.iconBg,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <IconComp size={18} color={opt.iconColor} />
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                            {opt.title}
                          </span>
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              padding: '2px 7px',
                              borderRadius: 10,
                              background: opt.badgeBg,
                              color: opt.badgeColor,
                              border: `1px solid ${opt.badgeBorder}`,
                            }}
                          >
                            {opt.badge}
                          </span>
                          {isSelected && (
                            <span style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 700, color: '#10b981', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <IconCheck size={13} color="#10b981" /> Đang chọn
                            </span>
                          )}
                        </div>
                        <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.45 }}>
                          {opt.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div
            style={{
              padding: '10px 14px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--radius-md)',
              fontSize: 12,
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <IconSparkles size={16} color="var(--accent-primary)" />
            <span>
              Cài đặt sẽ áp dụng tức thời cho Trang Công Khai và thanh điều hướng. Admin có thể đổi lại bất cứ lúc nào từ nút Cài đặt trên thanh đầu trang.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '14px 24px',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 10,
            background: 'rgba(255,255,255,0.01)',
          }}
        >
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Xong
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
