import { createClient } from '@supabase/supabase-js';

const DEFAULT_CERT_URL = 'https://znymjnednpnknzijcmxr.supabase.co';
const DEFAULT_CERT_KEY = 'sb_publishable_AntsK08pP0F8AoGV2LgZuQ_euGYJCid';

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
  const nQuery = normalizeVietnameseText(rawQuery);
  if (!nQuery || !record) return false;
  const code = normalizeVietnameseText(record.certificate_code);
  const name = normalizeVietnameseText(record.recipient_name);
  const program = normalizeVietnameseText(record.program_name);
  return code.includes(nQuery) || name.includes(nQuery) || program.includes(nQuery);
}

/**
 * Tra cứu chứng nhận NITEK theo Mã chứng nhận (VD: N26-UTP1-5EEG) hoặc Họ và tên.
 * Hỗ trợ tìm cả tiếng Việt có dấu lẫn không dấu.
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
    .or(`certificate_code.ilike.%${sanitized}%,recipient_name.ilike.%${sanitized}%`)
    .order('issue_date', { ascending: false })
    .limit(12);

  if (error) {
    return { results: [], error };
  }

  if (Array.isArray(data) && data.length > 0) {
    return { results: data, error: null };
  }

  // Fallback không dấu: tải tập chứng nhận gần nhất để khớp tiếng Việt không dấu hoặc cụm từ gần đúng
  const { data: allRows, error: fallbackError } = await certSupabase
    .from('certificates')
    .select(CERT_SELECT)
    .order('issue_date', { ascending: false })
    .limit(150);

  if (fallbackError) {
    return { results: [], error: fallbackError };
  }

  const matched = (allRows || []).filter((row) => matchCertificateRecord(row, trimmed));
  return { results: matched.slice(0, 12), error: null };
}
