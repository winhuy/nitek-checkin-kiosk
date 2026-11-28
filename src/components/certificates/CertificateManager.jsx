import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { QRCodeCanvas } from 'qrcode.react';
import * as XLSX from 'xlsx';
import { useClub } from '../../contexts/ClubContext';
import { useEvents } from '../../contexts/EventContext';
import {
  bulkImportAdminCertificates,
  createAdminCertificate,
  deleteAdminCertificate,
  listAdminCertificates,
  restoreAdminCertificate,
  revokeAdminCertificate,
  updateAdminCertificate,
} from '../../lib/certificateAdminApi';
import {
  buildCertificateVerifyUrl,
  generateNitekCertificateCode,
  mapExcelRowToCertificate,
  matchCertificateRecord,
} from '../../lib/certificateClient';
import { copyToClipboard } from '../../lib/clipboard';
import { supabase } from '../../lib/supabaseClient';
import {
  IconAlertTriangle,
  IconArrowUpRight,
  IconAward,
  IconCheck,
  IconCheckCircle,
  IconCopy,
  IconDownload,
  IconEdit,
  IconFileSpreadsheet,
  IconFileText,
  IconPlus,
  IconQrCode,
  IconRefresh,
  IconSearch,
  IconShield,
  IconShieldAlert,
  IconTrash,
  IconUndo,
  IconUpload,
  IconUsers,
  IconX,
} from '../common/CustomIcons';

const DEFAULT_ISSUER = 'CLB Robotics & IoT NITEK - THPT Nguyễn Huệ';
const DEFAULT_SIGNED_BY =
  'Hồ Lê Hoàng Minh (Chủ nhiệm NITEK) & Dương Phước Dũng (Bí thư TM.BCH Đoàn Trường)';

const AUDIT_ACTION_BADGE = {
  CREATE_CERTIFICATE: { label: 'Cấp mới', color: '#10b981', bg: 'rgba(16,185,129,0.14)' },
  BULK_IMPORT_CERTIFICATES: { label: 'Nhập hàng loạt', color: '#3b82f6', bg: 'rgba(59,130,246,0.14)' },
  UPDATE_CERTIFICATE: { label: 'Chỉnh sửa', color: '#0ea5e9', bg: 'rgba(14,165,233,0.14)' },
  REVOKE_CERTIFICATE: { label: 'Thu hồi', color: '#ef4444', bg: 'rgba(239,68,68,0.14)' },
  RESTORE_CERTIFICATE: { label: 'Khôi phục', color: '#22c55e', bg: 'rgba(34,197,94,0.14)' },
  DELETE_CERTIFICATE: { label: 'Xóa', color: '#f97316', bg: 'rgba(249,115,22,0.14)' },
  ADMIN_LOGIN: { label: 'Đăng nhập', color: '#8b5cf6', bg: 'rgba(139,92,246,0.14)' },
};

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function CertModalOverlay({ isOpen, onClose, maxWidth = 560, children }) {
  if (!isOpen || typeof document === 'undefined') return null;
  return createPortal(
    <div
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
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth,
          maxHeight: '90vh',
          overflowY: 'auto',
          background: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-xl)',
          padding: 24,
          boxShadow: '0 24px 60px rgba(0,0,0,0.48)',
        }}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}

export default function CertificateManager() {
  const { members } = useClub();
  const { events } = useEvents();

  const [subTab, setSubTab] = useState('list'); // 'list' | 'issue' | 'import' | 'audit'
  const [certificates, setCertificates] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState(null);

  // List & Filters
  const [search, setSearch] = useState('');
  const [programFilter, setProgramFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [copiedCode, setCopiedCode] = useState(null);

  // Modals
  const [qrCert, setQrCert] = useState(null);
  const [copiedQrLink, setCopiedQrLink] = useState(false);
  const qrCanvasWrapRef = useRef(null);

  const [editingCert, setEditingCert] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [savingEdit, setSavingEdit] = useState(false);

  const [revokingCert, setRevokingCert] = useState(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [submittingStatus, setSubmittingStatus] = useState(false);

  // Issue Single / Quick Batch from CLB & Events
  const [issueMode, setIssueMode] = useState('single'); // 'single' | 'roster'
  const [issuePrefix, setIssuePrefix] = useState('N26-STEM');
  const [singleForm, setSingleForm] = useState({
    certificate_code: generateNitekCertificateCode('N26-STEM'),
    recipient_name: '',
    program_name: '',
    issue_date: todayIsoDate(),
    grade: 'Hoàn thành xuất sắc',
    issuer_name: DEFAULT_ISSUER,
    signed_by: DEFAULT_SIGNED_BY,
    drive_url: '',
    certificate_pdf_url: '',
    notes: '',
  });
  const [issuingSingle, setIssuingSingle] = useState(false);

  const [rosterSource, setRosterSource] = useState('club'); // 'club' | 'event'
  const [selectedEventIdForBatch, setSelectedEventIdForBatch] = useState('');
  const [eventAttendees, setEventAttendees] = useState([]);
  const [loadingEventAttendees, setLoadingEventAttendees] = useState(false);
  const [onlyCheckedIn, setOnlyCheckedIn] = useState(true);
  const [rosterSearch, setRosterSearch] = useState('');
  const [selectedRosterIds, setSelectedRosterIds] = useState(() => new Set());
  const [batchMeta, setBatchMeta] = useState({
    prefix: 'N26-STEM',
    program_name: '',
    issue_date: todayIsoDate(),
    grade: 'Hoàn thành xuất sắc',
    issuer_name: DEFAULT_ISSUER,
    signed_by: DEFAULT_SIGNED_BY,
  });
  const [issuingBatch, setIssuingBatch] = useState(false);

  // Excel Import
  const excelInputRef = useRef(null);
  const [importPrefix, setImportPrefix] = useState('N26-STEM');
  const [importDefaultProgram, setImportDefaultProgram] = useState('');
  const [importDefaultGrade, setImportDefaultGrade] = useState('Hoàn thành xuất sắc');
  const [importFileName, setImportFileName] = useState('');
  const [rawExcelRows, setRawExcelRows] = useState([]);
  const [importingExcel, setImportingExcel] = useState(false);

  const notify = (text, type = 'success') => {
    setBanner({ text, type });
  };

  const fetchAllData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listAdminCertificates();
      setCertificates(res.certificates || []);
      setAuditLogs(res.auditLogs || []);
    } catch (err) {
      notify(err.message || 'Không thể tải dữ liệu Chứng nhận.', 'danger');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  // Fetch attendees when issuing from a specific Event
  useEffect(() => {
    if (rosterSource !== 'event' || !selectedEventIdForBatch || !supabase) {
      setEventAttendees([]);
      return;
    }
    let active = true;
    setLoadingEventAttendees(true);
    supabase
      .from('attendees')
      .select('id, full_name, ticket_code, company, checkin_logs(checked_in_at)')
      .eq('event_id', selectedEventIdForBatch)
      .order('full_name', { ascending: true })
      .then(({ data }) => {
        if (!active) return;
        setEventAttendees(data || []);
        setSelectedRosterIds(new Set());
        setLoadingEventAttendees(false);
      });
    return () => {
      active = false;
    };
  }, [rosterSource, selectedEventIdForBatch]);

  const programOptions = useMemo(() => {
    const set = new Set();
    certificates.forEach((c) => {
      if (c.program_name) set.add(c.program_name);
    });
    return Array.from(set);
  }, [certificates]);

  const stats = useMemo(() => {
    const total = certificates.length;
    const valid = certificates.filter((c) => String(c.status || 'VALID').toUpperCase() === 'VALID').length;
    const revoked = certificates.filter((c) => String(c.status || '').toUpperCase() === 'REVOKED').length;
    return {
      total,
      valid,
      revoked,
      programs: programOptions.length,
    };
  }, [certificates, programOptions]);

  const filteredCerts = useMemo(() => {
    return certificates.filter((c) => {
      if (programFilter !== 'all' && c.program_name !== programFilter) return false;
      const st = String(c.status || 'VALID').toUpperCase();
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (search.trim() && !matchCertificateRecord(c, search)) return false;
      return true;
    });
  }, [certificates, programFilter, statusFilter, search]);

  const parsedImportRows = useMemo(() => {
    return rawExcelRows
      .map((row) =>
        mapExcelRowToCertificate(row, {
          prefix: importPrefix,
          defaultProgram: importDefaultProgram,
          defaultGrade: importDefaultGrade,
          defaultSignedBy: DEFAULT_SIGNED_BY,
          defaultIssuer: DEFAULT_ISSUER,
        })
      )
      .filter((r) => r.recipient_name);
  }, [rawExcelRows, importPrefix, importDefaultProgram, importDefaultGrade]);

  const rosterCandidates = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    const list =
      rosterSource === 'club'
        ? (members || []).map((m) => ({
            id: m.id,
            name: m.full_name,
            sub: `${m.class_name || 'CLB NITEK'} • ${m.member_code || ''}`,
            checkedIn: true,
          }))
        : (eventAttendees || [])
            .filter((a) => !onlyCheckedIn || (a.checkin_logs && a.checkin_logs.length > 0))
            .map((a) => ({
              id: a.id,
              name: a.full_name,
              sub: `${a.ticket_code || 'Vé'} ${a.company ? `• ${a.company}` : ''}`,
              checkedIn: Boolean(a.checkin_logs && a.checkin_logs.length > 0),
            }));
    if (!q) return list;
    return list.filter(
      (item) =>
        (item.name || '').toLowerCase().includes(q) ||
        (item.sub || '').toLowerCase().includes(q)
    );
  }, [rosterSource, members, eventAttendees, onlyCheckedIn, rosterSearch]);

  const handleExportExcel = () => {
    const exportData = filteredCerts.map((c, idx) => ({
      STT: idx + 1,
      'Mã chứng nhận': c.certificate_code,
      'Họ và tên': c.recipient_name,
      'Chương trình': c.program_name,
      'Ngày cấp': c.issue_date,
      'Trạng thái': c.status || 'VALID',
      'Xếp loại': c.metadata?.grade || '',
      'Link Google Drive': c.drive_url || '',
      'Link PDF': c.certificate_pdf_url || '',
      'Người ký': c.metadata?.signed_by || '',
      'Đơn vị cấp': c.issuer_name || '',
      'Link Xác thực': buildCertificateVerifyUrl(c.certificate_code),
      'Lý do thu hồi': c.revocation_reason || '',
    }));
    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'NITEK_Certificates');
    XLSX.writeFile(wb, `NITEK_Certificates_${todayIsoDate()}.xlsx`);
    notify(`Đã xuất ${exportData.length} chứng nhận ra file Excel.`);
  };

  const handleDownloadSampleExcel = () => {
    const sample = [
      {
        'Mã chứng nhận': '',
        'Họ và tên': 'Nguyễn Văn An',
        'Chương trình': importDefaultProgram || 'Workshop STEM Mở Khóa Tiềm Năng 2026',
        'Ngày cấp': todayIsoDate(),
        'Xếp loại': 'Hoàn thành xuất sắc',
        'Link Google Drive': 'https://drive.google.com/...',
        'Người ký': DEFAULT_SIGNED_BY,
        'Ghi chú': 'Để trống cột Mã nếu muốn hệ thống tự sinh mã N26-XXXX',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Mau_Chung_Nhan');
    XLSX.writeFile(wb, 'Mau_Chung_Nhan_NITEK.xlsx');
  };

  const handleExcelFileChange = async (file) => {
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const firstSheet = wb.SheetNames[0];
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], { defval: '' });
      setImportFileName(file.name);
      setRawExcelRows(rows);
      notify(`Đã đọc ${rows.length} dòng từ "${file.name}". Kiểm tra bảng xem trước bên dưới.`);
    } catch (err) {
      notify(`Không thể đọc file Excel: ${err.message}`, 'danger');
    }
  };

  const handleCreateSingle = async (e) => {
    e.preventDefault();
    setIssuingSingle(true);
    try {
      await createAdminCertificate({
        ...singleForm,
        prefix: issuePrefix,
      });
      notify(`Đã cấp chứng nhận [${singleForm.certificate_code}] cho ${singleForm.recipient_name}.`);
      setSingleForm((prev) => ({
        ...prev,
        certificate_code: generateNitekCertificateCode(issuePrefix),
        recipient_name: '',
        drive_url: '',
        certificate_pdf_url: '',
        notes: '',
      }));
      await fetchAllData();
      setSubTab('list');
    } catch (err) {
      notify(err.message, 'danger');
    } finally {
      setIssuingSingle(false);
    }
  };

  const handleBatchRosterSubmit = async () => {
    if (!batchMeta.program_name.trim()) {
      notify('Vui lòng nhập Tên chương trình cho đợt cấp chứng nhận.', 'warning');
      return;
    }
    const chosen = rosterCandidates.filter((c) => selectedRosterIds.has(c.id));
    if (chosen.length === 0) {
      notify('Chưa chọn thành viên hoặc khách mời nào.', 'warning');
      return;
    }

    setIssuingBatch(true);
    try {
      const items = chosen.map((person) => ({
        prefix: batchMeta.prefix,
        recipient_name: person.name,
        program_name: batchMeta.program_name.trim(),
        issue_date: batchMeta.issue_date,
        grade: batchMeta.grade,
        issuer_name: batchMeta.issuer_name,
        signed_by: batchMeta.signed_by,
      }));
      const res = await bulkImportAdminCertificates(
        items,
        rosterSource === 'club' ? 'CLB_NITEK_Batch' : 'Event_Attendees_Batch'
      );
      notify(`Đã cấp thành công ${res.insertedCount} chứng nhận mới.`);
      setSelectedRosterIds(new Set());
      await fetchAllData();
      setSubTab('list');
    } catch (err) {
      notify(err.message, 'danger');
    } finally {
      setIssuingBatch(false);
    }
  };

  const handleImportExcelSubmit = async () => {
    const validItems = parsedImportRows.filter((r) => r.recipient_name && r.program_name);
    if (validItems.length === 0) {
      notify('Cần ít nhất 1 dòng có đầy đủ Họ tên và Tên chương trình.', 'warning');
      return;
    }
    setImportingExcel(true);
    try {
      const res = await bulkImportAdminCertificates(validItems, importFileName || 'Excel_Import.xlsx');
      notify(
        `Đã nhập ${res.insertedCount} chứng nhận${res.skippedDuplicates ? ` (bỏ qua ${res.skippedDuplicates} mã trùng)` : ''}.`
      );
      setRawExcelRows([]);
      setImportFileName('');
      await fetchAllData();
      setSubTab('list');
    } catch (err) {
      notify(err.message, 'danger');
    } finally {
      setImportingExcel(false);
    }
  };

  const openEditModal = (cert) => {
    setEditingCert(cert);
    setEditForm({
      certificate_code: cert.certificate_code || '',
      recipient_name: cert.recipient_name || '',
      program_name: cert.program_name || '',
      issue_date: cert.issue_date || todayIsoDate(),
      grade: cert.metadata?.grade || '',
      issuer_name: cert.issuer_name || DEFAULT_ISSUER,
      signed_by: cert.metadata?.signed_by || '',
      drive_url: cert.drive_url || '',
      certificate_pdf_url: cert.certificate_pdf_url || '',
      notes: cert.metadata?.notes || '',
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingCert) return;
    setSavingEdit(true);
    try {
      await updateAdminCertificate(editingCert.id, editForm);
      notify(`Đã cập nhật chứng nhận [${editForm.certificate_code}].`);
      setEditingCert(null);
      await fetchAllData();
    } catch (err) {
      notify(err.message, 'danger');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRevokeSubmit = async (e) => {
    e.preventDefault();
    if (!revokingCert) return;
    setSubmittingStatus(true);
    try {
      await revokeAdminCertificate(revokingCert.id, revokeReason);
      notify(`Đã thu hồi chứng nhận [${revokingCert.certificate_code}].`, 'warning');
      setRevokingCert(null);
      setRevokeReason('');
      await fetchAllData();
    } catch (err) {
      notify(err.message, 'danger');
    } finally {
      setSubmittingStatus(false);
    }
  };

  const handleRestore = async (cert) => {
    if (!window.confirm(`Khôi phục hiệu lực VALID cho chứng nhận [${cert.certificate_code}] của ${cert.recipient_name}?`)) {
      return;
    }
    try {
      await restoreAdminCertificate(cert.id);
      notify(`Đã khôi phục hiệu lực chứng nhận [${cert.certificate_code}].`);
      await fetchAllData();
    } catch (err) {
      notify(err.message, 'danger');
    }
  };

  const handleDelete = async (cert) => {
    if (!window.confirm(`Xóa vĩnh viễn chứng nhận [${cert.certificate_code}] của ${cert.recipient_name}? Hành động này sẽ được ghi vào Nhật ký Kiểm soát.`)) {
      return;
    }
    try {
      await deleteAdminCertificate(cert.id);
      notify(`Đã xóa chứng nhận [${cert.certificate_code}].`, 'warning');
      await fetchAllData();
    } catch (err) {
      notify(err.message, 'danger');
    }
  };

  const handleDownloadQrPng = () => {
    const canvas = qrCanvasWrapRef.current?.querySelector('canvas');
    if (!canvas || !qrCert) return;
    const link = document.createElement('a');
    link.download = `QR_${qrCert.certificate_code}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div>
      {/* Header */}
      <div className="card-header" style={{ marginBottom: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconAward size={22} color="var(--accent-primary)" /> Quản Lý Chứng Nhận Điện Tử (NITEK Certificates)
          </h2>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            Cấp mới, nhập/xuất Excel, tạo QR xác thực tức thì, thu hồi hiệu lực và theo dõi nhật ký kiểm soát
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            id="btn-cert-refresh"
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={fetchAllData}
            disabled={loading}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <IconRefresh size={14} /> Làm mới
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setSubTab('issue')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <IconPlus size={14} /> Cấp chứng nhận
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="stats-grid" style={{ marginBottom: 20 }}>
        <div className="stat-card">
          <div className="stat-label">Tổng Chứng Nhận</div>
          <div className="stat-value" style={{ color: 'var(--accent-primary)' }}>{stats.total}</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Hồ sơ trong cơ sở dữ liệu</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Đang Hiệu Lực (VALID)</div>
          <div className="stat-value" style={{ color: '#10b981' }}>{stats.valid}</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Hiển thị hợp lệ khi tra cứu</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Đã Thu Hồi (REVOKED)</div>
          <div className="stat-value" style={{ color: stats.revoked > 0 ? '#ef4444' : 'var(--text-secondary)' }}>{stats.revoked}</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Có kèm lý do thu hồi</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Chương Trình Cấp</div>
          <div className="stat-value" style={{ color: '#f59e0b' }}>{stats.programs}</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Hoạt động / Workshop STEM</div>
        </div>
      </div>

      {/* Alert Banner */}
      {banner && (
        <div
          className={`alert alert-${banner.type === 'danger' ? 'danger' : banner.type === 'warning' ? 'warning' : 'success'}`}
          style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 4 }}>
            <IconX size={14} />
          </button>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="section-tabs" style={{ marginBottom: 18 }}>
        <button
          id="cert-tab-list"
          type="button"
          className={`section-tab ${subTab === 'list' ? 'active' : ''}`}
          onClick={() => setSubTab('list')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <IconAward size={15} /> Danh sách ({certificates.length})
        </button>
        <button
          id="cert-tab-issue"
          type="button"
          className={`section-tab ${subTab === 'issue' ? 'active' : ''}`}
          onClick={() => setSubTab('issue')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <IconPlus size={15} /> Cấp mới &amp; Cấp nhanh
        </button>
        <button
          id="cert-tab-import"
          type="button"
          className={`section-tab ${subTab === 'import' ? 'active' : ''}`}
          onClick={() => setSubTab('import')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <IconFileSpreadsheet size={15} /> Import Excel (.xlsx)
        </button>
        <button
          id="cert-tab-audit"
          type="button"
          className={`section-tab ${subTab === 'audit' ? 'active' : ''}`}
          onClick={() => setSubTab('audit')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <IconShield size={15} /> Nhật ký kiểm soát ({auditLogs.length})
        </button>
      </div>

      {/* TAB 1: LIST & MANAGEMENT */}
      {subTab === 'list' && (
        <div className="card">
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
              <input
                id="cert-admin-search"
                className="form-input"
                placeholder="Tìm theo mã (N26-...), họ tên có/không dấu..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ paddingLeft: 34 }}
              />
              <IconSearch size={15} color="var(--text-muted)" style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)' }} />
            </div>

            <select
              className="form-input"
              value={programFilter}
              onChange={(e) => setProgramFilter(e.target.value)}
              style={{ width: 'auto', minWidth: 200 }}
            >
              <option value="all">Tất cả chương trình</option>
              {programOptions.map((prog) => (
                <option key={prog} value={prog}>{prog}</option>
              ))}
            </select>

            <select
              className="form-input"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ width: 'auto', minWidth: 150 }}
            >
              <option value="all">Mọi trạng thái</option>
              <option value="VALID">Hợp lệ (VALID)</option>
              <option value="REVOKED">Đã thu hồi (REVOKED)</option>
            </select>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleExportExcel}
              disabled={filteredCerts.length === 0}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 40 }}
            >
              <IconDownload size={14} /> Xuất Excel ({filteredCerts.length})
            </button>
          </div>

          {loading ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
              <span className="loading-spinner" /> Đang tải dữ liệu chứng nhận...
            </div>
          ) : filteredCerts.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
              Không có chứng nhận nào khớp bộ lọc hiện tại.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-secondary)' }}>
                    <th style={{ padding: '10px 8px' }}>Mã chứng nhận</th>
                    <th style={{ padding: '10px 8px' }}>Người nhận</th>
                    <th style={{ padding: '10px 8px' }}>Chương trình</th>
                    <th style={{ padding: '10px 8px' }}>Ngày cấp</th>
                    <th style={{ padding: '10px 8px' }}>Trạng thái</th>
                    <th style={{ padding: '10px 8px' }}>Hồ sơ</th>
                    <th style={{ padding: '10px 8px', textAlign: 'right' }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCerts.map((cert) => {
                    const isValid = String(cert.status || 'VALID').toUpperCase() === 'VALID';
                    const docUrl = cert.drive_url || cert.certificate_pdf_url || cert.certificate_image_url;
                    return (
                      <tr key={cert.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={async () => {
                              await copyToClipboard(cert.certificate_code);
                              setCopiedCode(cert.certificate_code);
                              setTimeout(() => setCopiedCode(null), 1600);
                            }}
                            style={{ fontFamily: 'monospace', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                            title="Bấm để copy mã chứng nhận"
                          >
                            {cert.certificate_code}
                            {copiedCode === cert.certificate_code ? <IconCheck size={12} color="#10b981" /> : <IconCopy size={12} />}
                          </button>
                        </td>
                        <td style={{ padding: '10px 8px' }}>
                          <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{cert.recipient_name}</div>
                          {cert.metadata?.grade && (
                            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{cert.metadata.grade}</div>
                          )}
                        </td>
                        <td style={{ padding: '10px 8px', color: 'var(--text-primary)', maxWidth: 260 }}>
                          {cert.program_name}
                        </td>
                        <td style={{ padding: '10px 8px', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                          {cert.issue_date ? new Date(cert.issue_date).toLocaleDateString('vi-VN') : '—'}
                        </td>
                        <td style={{ padding: '10px 8px' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '3px 9px',
                              borderRadius: 999,
                              fontSize: 11,
                              fontWeight: 700,
                              background: isValid ? 'rgba(16,185,129,0.14)' : 'rgba(239,68,68,0.14)',
                              color: isValid ? '#10b981' : '#ef4444',
                            }}
                          >
                            {isValid ? <IconCheckCircle size={12} /> : <IconShieldAlert size={12} />}
                            {isValid ? 'VALID' : 'REVOKED'}
                          </span>
                          {!isValid && cert.revocation_reason && (
                            <div style={{ fontSize: 11, color: '#ef4444', marginTop: 3 }}>
                              {cert.revocation_reason}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>
                          {docUrl ? (
                            <a
                              href={docUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-secondary btn-sm"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none', fontSize: 11.5 }}
                            >
                              Drive/PDF <IconArrowUpRight size={12} />
                            </a>
                          ) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>Chưa gắn</span>
                          )}
                        </td>
                        <td style={{ padding: '10px 8px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setQrCert(cert);
                                setCopiedQrLink(false);
                              }}
                              title="QR & Link xác thực"
                            >
                              <IconQrCode size={14} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => openEditModal(cert)}
                              title="Chỉnh sửa thông tin"
                            >
                              <IconEdit size={14} />
                            </button>
                            {isValid ? (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  setRevokingCert(cert);
                                  setRevokeReason('');
                                }}
                                title="Thu hồi chứng nhận"
                                style={{ color: '#f59e0b' }}
                              >
                                <IconAlertTriangle size={14} />
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => handleRestore(cert)}
                                title="Khôi phục hiệu lực"
                                style={{ color: '#10b981' }}
                              >
                                <IconUndo size={14} />
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handleDelete(cert)}
                              title="Xóa chứng nhận"
                              style={{ color: '#ef4444' }}
                            >
                              <IconTrash size={14} />
                            </button>
                          </div>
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

      {/* TAB 2: ISSUE NEW (SINGLE & QUICK BATCH FROM CLB / EVENT) */}
      {subTab === 'issue' && (
        <div className="card">
          <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn btn-sm ${issueMode === 'single' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setIssueMode('single')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <IconPlus size={14} /> Cấp lẻ cá nhân
            </button>
            <button
              type="button"
              className={`btn btn-sm ${issueMode === 'roster' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setIssueMode('roster')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <IconUsers size={14} /> Cấp nhanh từ Thành viên CLB / Sự kiện
            </button>
          </div>

          {issueMode === 'single' ? (
            <form onSubmit={handleCreateSingle} style={{ display: 'grid', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                <div>
                  <label className="form-label">Tiền tố sinh mã</label>
                  <input
                    className="form-input"
                    value={issuePrefix}
                    onChange={(e) => setIssuePrefix(e.target.value)}
                    placeholder="VD: N26-STEM"
                  />
                </div>
                <div>
                  <label className="form-label">Mã chứng nhận *</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      className="form-input"
                      required
                      value={singleForm.certificate_code}
                      onChange={(e) => setSingleForm((p) => ({ ...p, certificate_code: e.target.value.toUpperCase() }))}
                      style={{ fontFamily: 'monospace' }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        setSingleForm((p) => ({
                          ...p,
                          certificate_code: generateNitekCertificateCode(issuePrefix),
                        }))
                      }
                    >
                      Sinh mã
                    </button>
                  </div>
                </div>
                <div>
                  <label className="form-label">Ngày cấp *</label>
                  <input
                    type="date"
                    className="form-input"
                    required
                    value={singleForm.issue_date}
                    onChange={(e) => setSingleForm((p) => ({ ...p, issue_date: e.target.value }))}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
                <div>
                  <label className="form-label">Họ và tên người nhận *</label>
                  <input
                    className="form-input"
                    required
                    placeholder="VD: Nguyễn Minh Khôi"
                    value={singleForm.recipient_name}
                    onChange={(e) => setSingleForm((p) => ({ ...p, recipient_name: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="form-label">Tên chương trình / Workshop *</label>
                  <input
                    className="form-input"
                    required
                    list="nitek-program-datalist"
                    placeholder="VD: Workshop STEM Mở Khóa Tiềm Năng 2026"
                    value={singleForm.program_name}
                    onChange={(e) => setSingleForm((p) => ({ ...p, program_name: e.target.value }))}
                  />
                  <datalist id="nitek-program-datalist">
                    {programOptions.map((prog) => (
                      <option key={prog} value={prog} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                <div>
                  <label className="form-label">Xếp loại / Danh hiệu</label>
                  <input
                    className="form-input"
                    list="nitek-grade-datalist"
                    value={singleForm.grade}
                    onChange={(e) => setSingleForm((p) => ({ ...p, grade: e.target.value }))}
                  />
                  <datalist id="nitek-grade-datalist">
                    <option value="Hoàn thành xuất sắc" />
                    <option value="Hoàn thành tốt" />
                    <option value="Thành viên tích cực" />
                    <option value="Đã tham gia trải nghiệm" />
                  </datalist>
                </div>
                <div>
                  <label className="form-label">Đơn vị cấp</label>
                  <input
                    className="form-input"
                    value={singleForm.issuer_name}
                    onChange={(e) => setSingleForm((p) => ({ ...p, issuer_name: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="form-label">Người ký xác thực</label>
                  <input
                    className="form-input"
                    value={singleForm.signed_by}
                    onChange={(e) => setSingleForm((p) => ({ ...p, signed_by: e.target.value }))}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
                <div>
                  <label className="form-label">Link Google Drive (chứng nhận gốc)</label>
                  <input
                    className="form-input"
                    placeholder="https://drive.google.com/file/d/..."
                    value={singleForm.drive_url}
                    onChange={(e) => setSingleForm((p) => ({ ...p, drive_url: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="form-label">Link PDF trực tiếp (tùy chọn)</label>
                  <input
                    className="form-input"
                    placeholder="https://..."
                    value={singleForm.certificate_pdf_url}
                    onChange={(e) => setSingleForm((p) => ({ ...p, certificate_pdf_url: e.target.value }))}
                  />
                </div>
              </div>

              <div>
                <label className="form-label">Ghi chú nội bộ</label>
                <input
                  className="form-input"
                  value={singleForm.notes}
                  onChange={(e) => setSingleForm((p) => ({ ...p, notes: e.target.value }))}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="submit" className="btn btn-primary" disabled={issuingSingle}>
                  {issuingSingle ? <span className="loading-spinner" /> : <IconAward size={16} />}
                  {issuingSingle ? 'Đang lưu...' : 'Cấp Chứng Nhận Mới'}
                </button>
              </div>
            </form>
          ) : (
            <div style={{ display: 'grid', gap: 16 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <div>
                  <label className="form-label">Nguồn danh sách</label>
                  <select
                    className="form-input"
                    value={rosterSource}
                    onChange={(e) => {
                      setRosterSource(e.target.value);
                      setSelectedRosterIds(new Set());
                    }}
                  >
                    <option value="club">Thành viên CLB NITEK ({members.length})</option>
                    <option value="event">Khách mời theo Sự kiện</option>
                  </select>
                </div>

                {rosterSource === 'event' && (
                  <div>
                    <label className="form-label">Chọn sự kiện</label>
                    <select
                      className="form-input"
                      value={selectedEventIdForBatch}
                      onChange={(e) => setSelectedEventIdForBatch(e.target.value)}
                    >
                      <option value="">-- Chọn sự kiện --</option>
                      {events.map((evt) => (
                        <option key={evt.id} value={evt.id}>{evt.name}</option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="form-label">Tiền tố mã đợt này</label>
                  <input
                    className="form-input"
                    value={batchMeta.prefix}
                    onChange={(e) => setBatchMeta((p) => ({ ...p, prefix: e.target.value }))}
                  />
                </div>

                <div>
                  <label className="form-label">Ngày cấp</label>
                  <input
                    type="date"
                    className="form-input"
                    value={batchMeta.issue_date}
                    onChange={(e) => setBatchMeta((p) => ({ ...p, issue_date: e.target.value }))}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                <div>
                  <label className="form-label">Tên chương trình cấp *</label>
                  <input
                    className="form-input"
                    list="nitek-program-datalist"
                    placeholder="VD: Chứng nhận Thành viên Tích cực 2026"
                    value={batchMeta.program_name}
                    onChange={(e) => setBatchMeta((p) => ({ ...p, program_name: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="form-label">Xếp loại mặc định</label>
                  <input
                    className="form-input"
                    value={batchMeta.grade}
                    onChange={(e) => setBatchMeta((p) => ({ ...p, grade: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="form-label">Người ký</label>
                  <input
                    className="form-input"
                    value={batchMeta.signed_by}
                    onChange={(e) => setBatchMeta((p) => ({ ...p, signed_by: e.target.value }))}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  className="form-input"
                  placeholder="Tìm trong danh sách..."
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  style={{ maxWidth: 280 }}
                />
                {rosterSource === 'event' && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={onlyCheckedIn}
                      onChange={(e) => setOnlyCheckedIn(e.target.checked)}
                    />
                    Chỉ lấy khách đã Check-in
                  </label>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    if (selectedRosterIds.size === rosterCandidates.length) {
                      setSelectedRosterIds(new Set());
                    } else {
                      setSelectedRosterIds(new Set(rosterCandidates.map((c) => c.id)));
                    }
                  }}
                >
                  {selectedRosterIds.size === rosterCandidates.length && rosterCandidates.length > 0
                    ? 'Bỏ chọn tất cả'
                    : `Chọn tất cả (${rosterCandidates.length})`}
                </button>
              </div>

              <div style={{ maxHeight: 280, overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: 10 }}>
                {loadingEventAttendees ? (
                  <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary)' }}>Đang tải danh sách khách mời...</div>
                ) : rosterCandidates.length === 0 ? (
                  <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary)' }}>Không có dữ liệu phù hợp.</div>
                ) : (
                  rosterCandidates.map((person) => {
                    const checked = selectedRosterIds.has(person.id);
                    return (
                      <label
                        key={person.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '10px 14px',
                          borderBottom: '1px solid var(--border-color)',
                          cursor: 'pointer',
                          gap: 10,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setSelectedRosterIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(person.id)) next.delete(person.id);
                                else next.add(person.id);
                                return next;
                              });
                            }}
                          />
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 13 }}>{person.name}</div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{person.sub}</div>
                          </div>
                        </div>
                        <span style={{ fontSize: 11, color: person.checkedIn ? '#10b981' : 'var(--text-muted)' }}>
                          {person.checkedIn ? 'Sẵn sàng' : 'Chưa check-in'}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={issuingBatch || selectedRosterIds.size === 0}
                  onClick={handleBatchRosterSubmit}
                >
                  {issuingBatch ? <span className="loading-spinner" /> : <IconAward size={16} />}
                  {issuingBatch
                    ? 'Đang phát hành...'
                    : `Cấp hàng loạt cho ${selectedRosterIds.size} người đã chọn`}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: EXCEL IMPORT */}
      {subTab === 'import' && (
        <div className="card" style={{ display: 'grid', gap: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Nhập Chứng Nhận Hàng Loạt từ Excel</h3>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                Hỗ trợ các cột tiếng Việt/Anh (`Mã chứng nhận`, `Họ và tên`, `Chương trình`, `Ngày cấp`, `Xếp loại`, `Link Google Drive`, `Người ký`).
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleDownloadSampleExcel}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <IconDownload size={14} /> Tải file Excel mẫu chuẩn NITEK
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
            <div>
              <label className="form-label">Tiền tố tự sinh mã (nếu file trống cột Mã)</label>
              <input className="form-input" value={importPrefix} onChange={(e) => setImportPrefix(e.target.value)} />
            </div>
            <div>
              <label className="form-label">Chương trình mặc định (nếu file thiếu)</label>
              <input
                className="form-input"
                placeholder="VD: Workshop STEM 2026"
                value={importDefaultProgram}
                onChange={(e) => setImportDefaultProgram(e.target.value)}
              />
            </div>
            <div>
              <label className="form-label">Xếp loại mặc định</label>
              <input className="form-input" value={importDefaultGrade} onChange={(e) => setImportDefaultGrade(e.target.value)} />
            </div>
          </div>

          <div
            onClick={() => excelInputRef.current?.click()}
            style={{
              border: '1.5px dashed var(--border-color)',
              borderRadius: 14,
              padding: 28,
              textAlign: 'center',
              cursor: 'pointer',
              background: 'var(--bg-secondary)',
            }}
          >
            <input
              ref={excelInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              style={{ display: 'none' }}
              onChange={(e) => handleExcelFileChange(e.target.files?.[0])}
            />
            <IconUpload size={26} color="var(--accent-primary)" />
            <div style={{ fontWeight: 700, marginTop: 8 }}>
              {importFileName ? `Đã chọn: ${importFileName} (${parsedImportRows.length} dòng)` : 'Bấm để chọn file .xlsx / .xls / .csv'}
            </div>
          </div>

          {parsedImportRows.length > 0 && (
            <>
              <div style={{ maxHeight: 300, overflow: 'auto', border: '1px solid var(--border-color)', borderRadius: 10 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-secondary)' }}>
                      <th style={{ padding: 8 }}>#</th>
                      <th style={{ padding: 8 }}>Mã (dự kiến)</th>
                      <th style={{ padding: 8 }}>Họ tên</th>
                      <th style={{ padding: 8 }}>Chương trình</th>
                      <th style={{ padding: 8 }}>Ngày cấp</th>
                      <th style={{ padding: 8 }}>Xếp loại</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsedImportRows.slice(0, 50).map((row, idx) => (
                      <tr key={`${row.certificate_code}-${idx}`} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: 8 }}>{idx + 1}</td>
                        <td style={{ padding: 8, fontFamily: 'monospace' }}>{row.certificate_code}</td>
                        <td style={{ padding: 8, fontWeight: 700 }}>{row.recipient_name}</td>
                        <td style={{ padding: 8 }}>{row.program_name || <span style={{ color: '#ef4444' }}>Thiếu chương trình</span>}</td>
                        <td style={{ padding: 8 }}>{row.issue_date}</td>
                        <td style={{ padding: 8 }}>{row.grade}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={importingExcel}
                  onClick={handleImportExcelSubmit}
                >
                  {importingExcel ? <span className="loading-spinner" /> : <IconFileSpreadsheet size={16} />}
                  {importingExcel ? 'Đang nhập...' : `Nhập ${parsedImportRows.length} chứng nhận vào hệ thống`}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 4: AUDIT LOGS */}
      {subTab === 'audit' && (
        <div className="card">
          <h3 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconFileText size={17} color="var(--accent-primary)" /> Nhật Ký Kiểm Soát Hệ Thống (`__SYSTEM_AUDIT_LOGS__`)
          </h3>
          {auditLogs.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-secondary)' }}>
              Chưa có bản ghi nhật ký nào.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {auditLogs.map((log, i) => {
                const cfg = AUDIT_ACTION_BADGE[log.action] || {
                  label: log.action || 'EVENT',
                  color: '#94a3b8',
                  bg: 'rgba(148,163,184,0.14)',
                };
                return (
                  <div
                    key={log.id || i}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      border: '1px solid var(--border-color)',
                      background: 'var(--bg-secondary)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 6,
                            color: cfg.color,
                            background: cfg.bg,
                          }}
                        >
                          {cfg.label}
                        </span>
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                          {log.actor_name || log.actor_username || 'Admin'}
                        </span>
                      </div>
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                        {log.created_at ? new Date(log.created_at).toLocaleString('vi-VN') : ''}
                      </span>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>{log.description}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* QR & VERIFY LINK MODAL */}
      <CertModalOverlay isOpen={Boolean(qrCert)} onClose={() => setQrCert(null)} maxWidth={440}>
        {qrCert && (
          <div style={{ textAlign: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>QR Xác Thực Chứng Nhận</h3>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setQrCert(null)}>
                <IconX size={15} />
              </button>
            </div>

            <div
              ref={qrCanvasWrapRef}
              style={{
                display: 'inline-block',
                padding: 16,
                background: '#ffffff',
                borderRadius: 14,
                border: '1px solid var(--border-color)',
                marginBottom: 14,
              }}
            >
              <QRCodeCanvas value={buildCertificateVerifyUrl(qrCert.certificate_code)} size={200} level="H" />
            </div>

            <div style={{ fontFamily: 'monospace', fontWeight: 800, fontSize: 16 }}>{qrCert.certificate_code}</div>
            <div style={{ fontWeight: 700, marginTop: 4 }}>{qrCert.recipient_name}</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>{qrCert.program_name}</div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 18 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={async () => {
                  await copyToClipboard(buildCertificateVerifyUrl(qrCert.certificate_code));
                  setCopiedQrLink(true);
                  setTimeout(() => setCopiedQrLink(false), 1800);
                }}
              >
                {copiedQrLink ? <IconCheck size={14} color="#10b981" /> : <IconCopy size={14} />}
                {copiedQrLink ? 'Đã copy link' : 'Copy link xác thực'}
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleDownloadQrPng}>
                <IconDownload size={14} /> Tải ảnh QR PNG
              </button>
            </div>
          </div>
        )}
      </CertModalOverlay>

      {/* EDIT MODAL */}
      <CertModalOverlay isOpen={Boolean(editingCert)} onClose={() => setEditingCert(null)} maxWidth={600}>
        {editingCert && (
          <form onSubmit={handleSaveEdit} style={{ display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Chỉnh Sửa Chứng Nhận</h3>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingCert(null)}>
                <IconX size={15} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label className="form-label">Mã chứng nhận</label>
                <input
                  className="form-input"
                  required
                  value={editForm.certificate_code || ''}
                  onChange={(e) => setEditForm((p) => ({ ...p, certificate_code: e.target.value.toUpperCase() }))}
                />
              </div>
              <div>
                <label className="form-label">Ngày cấp</label>
                <input
                  type="date"
                  className="form-input"
                  required
                  value={editForm.issue_date || ''}
                  onChange={(e) => setEditForm((p) => ({ ...p, issue_date: e.target.value }))}
                />
              </div>
            </div>

            <div>
              <label className="form-label">Họ và tên người nhận</label>
              <input
                className="form-input"
                required
                value={editForm.recipient_name || ''}
                onChange={(e) => setEditForm((p) => ({ ...p, recipient_name: e.target.value }))}
              />
            </div>

            <div>
              <label className="form-label">Chương trình / Sự kiện</label>
              <input
                className="form-input"
                required
                value={editForm.program_name || ''}
                onChange={(e) => setEditForm((p) => ({ ...p, program_name: e.target.value }))}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label className="form-label">Xếp loại / Danh hiệu</label>
                <input
                  className="form-input"
                  value={editForm.grade || ''}
                  onChange={(e) => setEditForm((p) => ({ ...p, grade: e.target.value }))}
                />
              </div>
              <div>
                <label className="form-label">Đơn vị cấp</label>
                <input
                  className="form-input"
                  value={editForm.issuer_name || ''}
                  onChange={(e) => setEditForm((p) => ({ ...p, issuer_name: e.target.value }))}
                />
              </div>
            </div>

            <div>
              <label className="form-label">Người ký xác thực</label>
              <input
                className="form-input"
                value={editForm.signed_by || ''}
                onChange={(e) => setEditForm((p) => ({ ...p, signed_by: e.target.value }))}
              />
            </div>

            <div>
              <label className="form-label">Link Google Drive</label>
              <input
                className="form-input"
                value={editForm.drive_url || ''}
                onChange={(e) => setEditForm((p) => ({ ...p, drive_url: e.target.value }))}
              />
            </div>

            <div>
              <label className="form-label">Link PDF trực tiếp</label>
              <input
                className="form-input"
                value={editForm.certificate_pdf_url || ''}
                onChange={(e) => setEditForm((p) => ({ ...p, certificate_pdf_url: e.target.value }))}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setEditingCert(null)}>
                Hủy
              </button>
              <button type="submit" className="btn btn-primary" disabled={savingEdit}>
                {savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </div>
          </form>
        )}
      </CertModalOverlay>

      {/* REVOKE MODAL */}
      <CertModalOverlay isOpen={Boolean(revokingCert)} onClose={() => setRevokingCert(null)} maxWidth={460}>
        {revokingCert && (
          <form onSubmit={handleRevokeSubmit} style={{ display: 'grid', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#ef4444' }}>Thu Hồi Chứng Nhận</h3>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRevokingCert(null)}>
                <IconX size={15} />
              </button>
            </div>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
              Xác nhận thu hồi chứng nhận <strong>{revokingCert.certificate_code}</strong> của <strong>{revokingCert.recipient_name}</strong>. Khi người dùng tra cứu mã này sẽ hiển thị trạng thái <code>REVOKED</code> kèm lý do.
            </p>
            <div>
              <label className="form-label">Lý do thu hồi *</label>
              <input
                className="form-input"
                required
                placeholder="VD: Không tham gia sự kiện / Cấp nhầm thông tin"
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setRevokingCert(null)}>
                Đóng
              </button>
              <button type="submit" className="btn btn-primary" style={{ background: '#dc2626', borderColor: '#dc2626' }} disabled={submittingStatus}>
                {submittingStatus ? 'Đang xử lý...' : 'Xác nhận Thu hồi'}
              </button>
            </div>
          </form>
        )}
      </CertModalOverlay>
    </div>
  );
}
