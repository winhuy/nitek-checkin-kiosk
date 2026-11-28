import { createClient } from '@supabase/supabase-js';

const DEFAULT_CERT_URL = 'https://znymjnednpnknzijcmxr.supabase.co';
const DEFAULT_CERT_KEY = 'sb_publishable_AntsK08pP0F8AoGV2LgZuQ_euGYJCid';
const SYSTEM_AUDIT_CODE = '__SYSTEM_AUDIT_LOGS__';
const SYSTEM_AUDIT_PROGRAM = 'SYSTEM_INTERNAL_AUDIT';
const CERT_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const certUrl = import.meta?.env?.VITE_CERT_SUPABASE_URL || DEFAULT_CERT_URL;
const certKey =
  import.meta?.env?.VITE_CERT_SUPABASE_PUBLISHABLE_KEY || DEFAULT_CERT_KEY;

export const certSupabase =
  certUrl && certKey
    ? createClient(certUrl, certKey, {
        auth: { persistSession: false },
      })
    : null;

const CERT_SELECT =
  'id, certificate_code, recipient_name, program_name, issue_date, drive_url, certificate_image_url, certificate_pdf_url, status, revocation_reason, issuer_name, metadata';

export function isSystemAuditRow(record) {
  if (!record) return true;
  return (
    record.certificate_code === SYSTEM_AUDIT_CODE ||
    record.program_name === SYSTEM_AUDIT_PROGRAM
  );
}

export function normalizeVietnameseText(text) {
  if (!text) return '';
  return String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function matchCertificateRecord(record, rawQuery) {
  if (!record || isSystemAuditRow(record)) return false;
  const nQuery = normalizeVietnameseText(rawQuery);
  if (!nQuery) return false;
  const code = normalizeVietnameseText(record.certificate_code);
  const name = normalizeVietnameseText(record.recipient_name);
  const program = normalizeVietnameseText(record.program_name);
  return code.includes(nQuery) || name.includes(nQuery) || program.includes(nQuery);
}

export function generateNitekCertificateCode(prefix = 'N26-STEM') {
  const clean = String(prefix || 'N26-STEM')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const base = clean || 'N26-STEM';
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += CERT_CODE_CHARS.charAt(
      Math.floor(Math.random() * CERT_CODE_CHARS.length)
    );
  }
  return `${base}-${suffix}`;
}

export function buildCertificateVerifyUrl(code, origin = '') {
  const cleanCode = String(code || '').trim();
  const baseOrigin =
    origin ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://qr-checkin-app-wheat.vercel.app');
  const trimmedOrigin = String(baseOrigin).replace(/\/+$/, '');
  return `${trimmedOrigin}/?cert=${encodeURIComponent(cleanCode)}`;
}

function normalizeSpreadsheetDate(rawVal, fallbackDate) {
  if (rawVal === undefined || rawVal === null || rawVal === '') {
    return fallbackDate;
  }
  if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
    const utcMs = Math.round((rawVal - 25569) * 86400 * 1000);
    const dt = new Date(utcMs);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toISOString().slice(0, 10);
    }
  }
  const str = String(rawVal).trim();
  if (!str) return fallbackDate;
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const vnMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (vnMatch) {
    const [, d, m, y] = vnMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return fallbackDate;
}

function pickRowField(row, candidates) {
  if (!row || typeof row !== 'object') return '';
  const keyMap = new Map();
  Object.keys(row).forEach((k) => {
    keyMap.set(normalizeVietnameseText(k).replace(/\s+/g, ' '), row[k]);
  });
  for (const candidate of candidates) {
    const val = keyMap.get(normalizeVietnameseText(candidate).replace(/\s+/g, ' '));
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

function pickRawRowField(row, candidates) {
  if (!row || typeof row !== 'object') return undefined;
  const keyMap = new Map();
  Object.keys(row).forEach((k) => {
    keyMap.set(normalizeVietnameseText(k).replace(/\s+/g, ' '), row[k]);
  });
  for (const candidate of candidates) {
    const val = keyMap.get(normalizeVietnameseText(candidate).replace(/\s+/g, ' '));
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return val;
    }
  }
  return undefined;
}

export function mapExcelRowToCertificate(rawRow, options = {}) {
  const defaultIssueDate =
    options.defaultIssueDate || new Date().toISOString().slice(0, 10);
  const prefix = options.prefix || 'N26-STEM';

  const recipient_name = pickRowField(rawRow, [
    'recipient_name',
    'full_name',
    'ho va ten',
    'ho ten',
    'ten hoc vien',
    'ten',
  ]);
  const rawCode = pickRowField(rawRow, [
    'certificate_code',
    'ma chung nhan',
    'ma',
    'code',
  ]);
  const program_name =
    pickRowField(rawRow, [
      'program_name',
      'chuong trinh',
      'su kien',
      'hoat dong',
      'program',
    ]) ||
    options.defaultProgram ||
    '';

  const rawDate = pickRawRowField(rawRow, [
    'issue_date',
    'ngay cap',
    'ngay',
    'date',
  ]);

  const grade =
    pickRowField(rawRow, ['grade', 'xep loai', 'danh hieu', 'thanh tich']) ||
    options.defaultGrade ||
    'Hoàn thành xuất sắc';

  const drive_url = pickRowField(rawRow, [
    'drive_url',
    'link drive',
    'link google drive',
    'google drive',
    'drive',
  ]);
  const certificate_pdf_url = pickRowField(rawRow, [
    'certificate_pdf_url',
    'link pdf',
    'pdf_url',
    'pdf',
  ]);
  const signed_by =
    pickRowField(rawRow, ['signed_by', 'nguoi ky', 'ky xac thuc']) ||
    options.defaultSignedBy ||
    '';
  const issuer_name =
    pickRowField(rawRow, ['issuer_name', 'don vi cap', 'don vi']) ||
    options.defaultIssuer ||
    'CLB Robotics & IoT NITEK - THPT Nguyễn Huệ';
  const notes = pickRowField(rawRow, ['notes', 'ghi chu', 'note']);

  return {
    certificate_code: rawCode
      ? rawCode.toUpperCase()
      : generateNitekCertificateCode(prefix),
    recipient_name,
    program_name,
    issue_date: normalizeSpreadsheetDate(rawDate, defaultIssueDate),
    drive_url,
    certificate_pdf_url,
    issuer_name,
    grade,
    signed_by,
    notes,
  };
}

/**
 * Thống kê số lượng chứng nhận hợp lệ phục vụ Landing Page công khai.
 */
export async function fetchPublicCertificateStats() {
  if (!certSupabase) {
    return { totalCount: 0, validCount: 0 };
  }
  const { data, error } = await certSupabase
    .from('certificates')
    .select('id, status, certificate_code, program_name');

  if (error || !Array.isArray(data)) {
    return { totalCount: 0, validCount: 0 };
  }

  const publicRows = data.filter((row) => !isSystemAuditRow(row));
  const validCount = publicRows.filter(
    (row) => String(row.status || 'VALID').toUpperCase() === 'VALID'
  ).length;

  return {
    totalCount: publicRows.length,
    validCount,
  };
}

/**
 * Tra cứu chứng nhận NITEK theo Mã chứng nhận (VD: N26-UTP1-5EEG) hoặc Họ và tên.
 * Hỗ trợ tìm cả tiếng Việt có dấu lẫn không dấu và luôn loại bỏ bản ghi hệ thống.
 */
export async function searchCertificates(query) {
  const trimmed = String(query || '').trim();
  if (!trimmed || !certSupabase) {
    return { results: [], error: null };
  }

  const sanitized = trimmed.replace(/[%_,()]/g, ' ').trim();
  if (!sanitized) return { results: [], error: null };

  const { data, error } = await certSupabase
    .from('certificates')
    .select(CERT_SELECT)
    .neq('certificate_code', SYSTEM_AUDIT_CODE)
    .or(`certificate_code.ilike.%${sanitized}%,recipient_name.ilike.%${sanitized}%`)
    .order('issue_date', { ascending: false })
    .limit(12);

  if (error) {
    return { results: [], error };
  }

  const cleanDirect = (data || []).filter((row) => !isSystemAuditRow(row));
  if (cleanDirect.length > 0) {
    return { results: cleanDirect, error: null };
  }

  // Fallback không dấu: tải tập chứng nhận gần nhất để khớp tiếng Việt không dấu hoặc cụm từ gần đúng
  const { data: allRows, error: fallbackError } = await certSupabase
    .from('certificates')
    .select(CERT_SELECT)
    .neq('certificate_code', SYSTEM_AUDIT_CODE)
    .order('issue_date', { ascending: false })
    .limit(200);

  if (fallbackError) {
    return { results: [], error: fallbackError };
  }

  const matched = (allRows || []).filter((row) => matchCertificateRecord(row, trimmed));
  return { results: matched.slice(0, 12), error: null };
}
