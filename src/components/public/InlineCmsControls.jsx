import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  IconCheck,
  IconEdit,
  IconPlus,
  IconRefresh,
  IconSettings,
  IconTrash,
  IconUndo,
  IconUpload,
  IconX,
} from '../common/CustomIcons';

export function EditableText({
  editMode,
  value,
  onChange,
  as: Tag = 'span',
  multiline = false,
  className = '',
  id,
  style,
  placeholder = 'Nhập nội dung...',
  ariaLabel,
  rows = 2,
}) {
  const textareaRef = useRef(null);

  useEffect(() => {
    if (!editMode || !multiline || !textareaRef.current) return;
    const el = textareaRef.current;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, 40)}px`;
  }, [editMode, multiline, value]);

  if (!editMode) {
    return (
      <Tag id={id} className={className} style={style}>
        {value}
      </Tag>
    );
  }

  const stop = (e) => {
    e.stopPropagation();
  };

  if (multiline) {
    return (
      <textarea
        ref={textareaRef}
        id={id}
        rows={rows}
        value={value ?? ''}
        onChange={(e) => onChange?.(e.target.value)}
        onClick={stop}
        onMouseDown={stop}
        onKeyDown={stop}
        placeholder={placeholder}
        aria-label={ariaLabel || placeholder}
        className={`${className} nitek-cms-editable-field nitek-cms-editable-textarea`.trim()}
        style={style}
      />
    );
  }

  return (
    <input
      id={id}
      type="text"
      value={value ?? ''}
      onChange={(e) => onChange?.(e.target.value)}
      onClick={stop}
      onMouseDown={stop}
      onKeyDown={stop}
      placeholder={placeholder}
      aria-label={ariaLabel || placeholder}
      className={`${className} nitek-cms-editable-field nitek-cms-editable-input`.trim()}
      style={style}
    />
  );
}

export function EditableSplitHeading({
  editMode,
  main,
  accent,
  onChangeMain,
  onChangeAccent,
  as: Tag = 'h2',
  id,
  className = '',
  style,
}) {
  if (!editMode) {
    return (
      <Tag id={id} className={className} style={style}>
        {main}
        {accent ? (
          <>
            {' '}
            <em>{accent}</em>
          </>
        ) : null}
      </Tag>
    );
  }

  const stop = (e) => e.stopPropagation();

  return (
    <div
      id={id}
      className={`${className} nitek-cms-split-heading`.trim()}
      style={style}
      onClick={stop}
    >
      <input
        type="text"
        value={main ?? ''}
        onChange={(e) => onChangeMain?.(e.target.value)}
        onClick={stop}
        onKeyDown={stop}
        placeholder="Tiêu đề chính..."
        aria-label="Tiêu đề chính"
        className="nitek-cms-editable-field nitek-cms-split-main"
      />
      <input
        type="text"
        value={accent ?? ''}
        onChange={(e) => onChangeAccent?.(e.target.value)}
        onClick={stop}
        onKeyDown={stop}
        placeholder="Phần chữ nhấn in nghiêng (tùy chọn)..."
        aria-label="Phần chữ nhấn in nghiêng"
        className="nitek-cms-editable-field nitek-cms-split-accent"
      />
    </div>
  );
}

export function EditableImageSlot({
  editMode,
  slotKey,
  isCustomized = false,
  busy = false,
  label = 'Đổi ảnh',
  maxDim = 1280,
  onUploadFile,
  onApplyUrl,
  onReset,
  className = '',
  compact = false,
  children,
}) {
  const fileRef = useRef(null);
  const [showUrlBox, setShowUrlBox] = useState(false);
  const [urlVal, setUrlVal] = useState('');

  if (!editMode) {
    return children;
  }

  const stop = (e) => {
    e.stopPropagation();
  };

  const handleSubmitUrl = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const ok = await onApplyUrl?.(slotKey, urlVal);
    if (ok) {
      setUrlVal('');
      setShowUrlBox(false);
    }
  };

  return (
    <div className={`nitek-cms-media-wrap ${compact ? 'is-compact' : ''} ${className}`.trim()}>
      {children}

      <div className="nitek-cms-media-overlay" onClick={stop}>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) {
              onUploadFile?.(slotKey, file, maxDim);
            }
          }}
        />
        <button
          type="button"
          className="nitek-cms-media-btn nitek-cms-media-btn--primary"
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation();
            fileRef.current?.click();
          }}
        >
          <IconUpload size={13} />
          <span>{busy ? 'Đang tải...' : label}</span>
        </button>

        <button
          type="button"
          className="nitek-cms-media-btn"
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation();
            setShowUrlBox((v) => !v);
          }}
        >
          <IconPlus size={13} />
          <span>URL</span>
        </button>

        {isCustomized && (
          <button
            type="button"
            className="nitek-cms-media-btn nitek-cms-media-btn--danger"
            disabled={busy}
            onClick={(e) => {
              e.stopPropagation();
              onReset?.(slotKey);
            }}
            title="Khôi phục ảnh gốc mặc định"
          >
            <IconUndo size={12} />
            <span>Gốc</span>
          </button>
        )}
      </div>

      {showUrlBox && (
        <form className="nitek-cms-media-url-popover" onSubmit={handleSubmitUrl} onClick={stop}>
          <input
            type="url"
            className="nitek-cms-popover-input"
            placeholder="https://example.com/anh.jpg"
            value={urlVal}
            onChange={(e) => setUrlVal(e.target.value)}
            required
          />
          <button
            type="submit"
            className="nitek-cms-media-btn nitek-cms-media-btn--primary"
            disabled={busy}
          >
            <IconCheck size={13} /> Lưu
          </button>
          <button
            type="button"
            className="nitek-cms-media-btn"
            onClick={() => setShowUrlBox(false)}
          >
            <IconX size={13} />
          </button>
        </form>
      )}
    </div>
  );
}

export function EditableItemToolbar({
  editMode,
  index,
  total,
  onMoveUp,
  onMoveDown,
  onRemove,
  removeLabel = 'Xóa',
  horizontal = false,
  extra,
}) {
  if (!editMode) return null;

  const stop = (e) => e.stopPropagation();

  return (
    <div className="nitek-cms-item-toolbar" onClick={stop}>
      {extra}
      {total > 1 && onMoveUp && (
        <button
          type="button"
          className="nitek-cms-mini-btn"
          disabled={index <= 0}
          onClick={onMoveUp}
          aria-label={horizontal ? 'Di chuyển sang trái' : 'Di chuyển lên'}
          title={horizontal ? 'Sang trái' : 'Lên trên'}
        >
          {horizontal ? '←' : '↑'}
        </button>
      )}
      {total > 1 && onMoveDown && (
        <button
          type="button"
          className="nitek-cms-mini-btn"
          disabled={index >= total - 1}
          onClick={onMoveDown}
          aria-label={horizontal ? 'Di chuyển sang phải' : 'Di chuyển xuống'}
          title={horizontal ? 'Sang phải' : 'Xuống dưới'}
        >
          {horizontal ? '→' : '↓'}
        </button>
      )}
      {onRemove && (
        <button
          type="button"
          className="nitek-cms-mini-btn nitek-cms-mini-btn--danger"
          onClick={onRemove}
        >
          <IconTrash size={12} /> {removeLabel}
        </button>
      )}
    </div>
  );
}

export function PublicCmsFloatingBar({
  isDirty,
  saving,
  statusMsg,
  onSave,
  onDiscard,
  onResetAll,
  onOpenGlobalModal,
  onToggleHeroSlides,
  showHeroSlidesPanel,
  onExit,
}) {
  return (
    <div className="nitek-cms-bar" role="region" aria-label="Thanh công cụ chỉnh sửa trang công khai">
      <div className="nitek-cms-bar-inner">
        <div className="nitek-cms-bar-status">
          <span className="nitek-cms-badge">
            <IconEdit size={13} /> Chế độ chỉnh sửa Trang Công Khai
          </span>
          <span className="nitek-cms-hint" role="status" aria-live="polite">
            {saving
              ? 'Đang lưu & đồng bộ...'
              : statusMsg ||
                (isDirty
                  ? 'Có thay đổi chữ chưa lưu — bấm Lưu tất cả (Ctrl+S)'
                  : 'Nhấp trực tiếp vào chữ để sửa · Bấm Đổi ảnh trên từng khung hình')}
          </span>
        </div>

        <div className="nitek-cms-bar-actions">
          <button
            type="button"
            className="nitek-cms-bar-btn"
            onClick={onToggleHeroSlides}
          >
            <IconUpload size={13} />
            <span>{showHeroSlidesPanel ? 'Ẩn 3 ảnh nền' : '3 ảnh nền Hero'}</span>
          </button>

          <button
            id="btn-cms-global-settings"
            type="button"
            className="nitek-cms-bar-btn"
            onClick={onOpenGlobalModal}
          >
            <IconSettings size={13} />
            <span>Liên hệ &amp; Mục lục</span>
          </button>

          {isDirty && (
            <button
              type="button"
              className="nitek-cms-bar-btn"
              disabled={saving}
              onClick={onDiscard}
            >
              <IconUndo size={13} />
              <span>Hoàn tác</span>
            </button>
          )}

          <button
            type="button"
            className="nitek-cms-bar-btn nitek-cms-bar-btn--danger"
            disabled={saving}
            onClick={onResetAll}
          >
            <IconRefresh size={13} />
            <span>Khôi phục gốc</span>
          </button>

          <button
            id="btn-cms-save-all"
            type="button"
            className="nitek-cms-bar-btn nitek-cms-bar-btn--primary"
            disabled={saving}
            onClick={onSave}
          >
            <IconCheck size={14} />
            <span>{saving ? 'Đang lưu...' : isDirty ? 'Lưu tất cả*' : 'Lưu tất cả'}</span>
          </button>

          <button
            id="btn-cms-exit"
            type="button"
            className="nitek-cms-bar-btn"
            disabled={saving}
            onClick={onExit}
          >
            <IconX size={14} />
            <span>Hoàn tất</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function GlobalCmsSettingsModal({ isOpen, onClose, content, onUpdate }) {
  if (!isOpen || typeof document === 'undefined') return null;

  const updateGlobal = (field, val) => {
    onUpdate((prev) => ({
      ...prev,
      global: { ...prev.global, [field]: val },
    }));
  };

  const updateJoinModal = (field, val) => {
    onUpdate((prev) => ({
      ...prev,
      joinModal: { ...prev.joinModal, [field]: val },
    }));
  };

  const updateNavItem = (idx, label) => {
    onUpdate((prev) => ({
      ...prev,
      navItems: prev.navItems.map((item, i) => (i === idx ? { ...item, label } : item)),
    }));
  };

  return createPortal(
    <div className="nitek-cms-modal-backdrop" onClick={onClose}>
      <div className="nitek-cms-modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="nitek-cms-modal-head">
          <div>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: 'var(--text-primary)' }}>
              Cài đặt Liên hệ, Mục lục &amp; Hộp thoại Đăng ký
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
              Thay đổi áp dụng ngay vào bản nháp. Nhấn “Lưu tất cả” trên thanh công cụ để xuất bản.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            aria-label="Đóng cài đặt liên hệ và mục lục"
          >
            <IconX size={16} />
          </button>
        </div>

        <div className="nitek-cms-modal-body">
          <div className="nitek-cms-modal-section">
            <h4 className="nitek-cms-modal-subtitle">Thông tin liên hệ &amp; Đường dẫn toàn trang</h4>
            <div className="nitek-cms-form-grid">
              <label className="nitek-cms-field-label">
                <span>Link Fanpage Facebook</span>
                <input
                  type="url"
                  className="form-input"
                  value={content.global.fanpageUrl || ''}
                  onChange={(e) => updateGlobal('fanpageUrl', e.target.value)}
                />
              </label>
              <label className="nitek-cms-field-label">
                <span>Email CLB</span>
                <input
                  type="email"
                  className="form-input"
                  value={content.global.clubEmail || ''}
                  onChange={(e) => updateGlobal('clubEmail', e.target.value)}
                />
              </label>
              <label className="nitek-cms-field-label">
                <span>Link số điện thoại (tel:...)</span>
                <input
                  type="text"
                  className="form-input"
                  value={content.global.contactPhoneHref || ''}
                  onChange={(e) => updateGlobal('contactPhoneHref', e.target.value)}
                />
              </label>
              <label className="nitek-cms-field-label">
                <span>Nhãn hiển thị số điện thoại</span>
                <input
                  type="text"
                  className="form-input"
                  value={content.global.contactPhoneLabel || ''}
                  onChange={(e) => updateGlobal('contactPhoneLabel', e.target.value)}
                />
              </label>
              <label className="nitek-cms-field-label nitek-cms-field-label--full">
                <span>Địa chỉ hiển thị (Chân trang &amp; Hộp thoại Đăng ký)</span>
                <input
                  type="text"
                  className="form-input"
                  value={content.global.locationText || ''}
                  onChange={(e) => updateGlobal('locationText', e.target.value)}
                />
              </label>
            </div>
          </div>

          <div className="nitek-cms-modal-section">
            <h4 className="nitek-cms-modal-subtitle">Hộp thoại “Đăng ký tham gia CLB”</h4>
            <div className="nitek-cms-form-grid">
              <label className="nitek-cms-field-label">
                <span>Tiêu đề hộp thoại</span>
                <input
                  type="text"
                  className="form-input"
                  value={content.joinModal.title || ''}
                  onChange={(e) => updateJoinModal('title', e.target.value)}
                />
              </label>
              <label className="nitek-cms-field-label">
                <span>Dòng phụ</span>
                <input
                  type="text"
                  className="form-input"
                  value={content.joinModal.subtitle || ''}
                  onChange={(e) => updateJoinModal('subtitle', e.target.value)}
                />
              </label>
              <label className="nitek-cms-field-label nitek-cms-field-label--full">
                <span>Nội dung giới thiệu đăng ký</span>
                <textarea
                  rows={3}
                  className="form-input"
                  value={content.joinModal.description || ''}
                  onChange={(e) => updateJoinModal('description', e.target.value)}
                />
              </label>
              <label className="nitek-cms-field-label nitek-cms-field-label--full">
                <span>Nhãn nút mở Fanpage</span>
                <input
                  type="text"
                  className="form-input"
                  value={content.joinModal.primaryBtnLabel || ''}
                  onChange={(e) => updateJoinModal('primaryBtnLabel', e.target.value)}
                />
              </label>
            </div>
          </div>

          <div className="nitek-cms-modal-section">
            <h4 className="nitek-cms-modal-subtitle">Nhãn thanh Mục lục trang công khai</h4>
            <div className="nitek-cms-nav-grid">
              {(content.navItems || []).map((item, idx) => (
                <label key={item.id} className="nitek-cms-field-label">
                  <span>Mục #{idx + 1}</span>
                  <input
                    type="text"
                    className="form-input"
                    value={item.label || ''}
                    onChange={(e) => updateNavItem(idx, e.target.value)}
                  />
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="nitek-cms-modal-foot">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            <IconCheck size={15} /> Xong
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
