import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const SYSTEM_AUDIT_CODE = '__SYSTEM_AUDIT_LOGS__';
const SYSTEM_AUDIT_PROGRAM = 'SYSTEM_INTERNAL_AUDIT';
const DEFAULT_CERT_URL = 'https://znymjnednpnknzijcmxr.supabase.co';
const DEFAULT_ISSUER = 'CLB Robotics & IoT NITEK - THPT Nguyễn Huệ';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function sendJson(res, statusCode, payload) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(statusCode).json(payload);
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
  return undefined;
}

function getHeader(req, name) {
  const val = req.headers?.[name] ?? req.headers?.[name.toLowerCase()];
  if (Array.isArray(val)) return val[0] || '';
  return String(val || '').trim();
}

function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return req.body;
}

function generateCode(prefix = 'N26-STEM') {
  const clean = String(prefix || 'N26-STEM')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const base = clean || 'N26-STEM';
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += CODE_CHARS.charAt(Math.floor(Math.random() * CODE_CHARS.length));
  }
  return `${base}-${suffix}`;
}

function computeCertificateHash({ certificate_code, recipient_name, program_name, issue_date }) {
  return crypto
    .createHash('sha256')
    .update(`${certificate_code}|${recipient_name}|${program_name}|${issue_date}`)
    .digest('hex');
}

function isSystemAuditRow(row) {
  return (
    row?.certificate_code === SYSTEM_AUDIT_CODE ||
    row?.program_name === SYSTEM_AUDIT_PROGRAM
  );
}

async function verifyAdminSession(req) {
  const adminId = getHeader(req, 'x-nitek-admin-id');
  const adminUser = getHeader(req, 'x-nitek-admin-user');
  if (!adminId || !adminUser) {
    return { ok: false, status: 401, error: 'Thiếu thông tin xác thực quản trị viên.' };
  }

  const mainUrl = process.env.VITE_SUPABASE_URL;
  const mainKey = process.env.VITE_SUPABASE_ANON_KEY;
  if (!mainUrl || !mainKey) {
    return { ok: false, status: 500, error: 'Thiếu cấu hình Supabase xác thực Admin trên server.' };
  }

  const mainClient = createClient(mainUrl, mainKey, {
    auth: { persistSession: false },
  });

  const { data, error } = await mainClient
    .from('app_users')
    .select('id, username, role')
    .eq('id', adminId)
    .eq('username', adminUser.toLowerCase())
    .eq('role', 'admin')
    .limit(1);

  if (error) {
    return { ok: false, status: 500, error: `Lỗi xác thực Admin: ${error.message}` };
  }
  if (!data || data.length === 0) {
    return { ok: false, status: 401, error: 'Phiên đăng nhập không có quyền Quản trị viên.' };
  }

  return { ok: true, admin: data[0] };
}

function getCertAdminClient() {
  const url = process.env.CERT_SUPABASE_URL || process.env.VITE_CERT_SUPABASE_URL || DEFAULT_CERT_URL;
  const secretKey = process.env.CERT_SUPABASE_SECRET_KEY;
  if (!secretKey) {
    return null;
  }
  return createClient(url, secretKey, {
    auth: { persistSession: false },
  });
}

async function appendAuditLog(certClient, adminUser, entry) {
  try {
    const { data: existing } = await certClient
      .from('certificates')
      .select('id, metadata')
      .eq('certificate_code', SYSTEM_AUDIT_CODE)
      .limit(1)
      .maybeSingle();

    const newLog = {
      id: crypto.randomUUID(),
      action: entry.action,
      actor_name: adminUser,
      actor_username: adminUser,
      created_at: new Date().toISOString(),
      description: entry.description,
      ...(entry.certificate_code ? { certificate_code: entry.certificate_code } : {}),
      ...(entry.recipient_name ? { recipient_name: entry.recipient_name } : {}),
      ...(entry.changes ? { changes: entry.changes } : {}),
    };

    if (!existing) {
      await certClient.from('certificates').insert({
        certificate_code: SYSTEM_AUDIT_CODE,
        recipient_name: 'HỆ THỐNG NHẬT KÝ KIỂM SOÁT NITEK',
        program_name: SYSTEM_AUDIT_PROGRAM,
        issue_date: '2026-01-01',
        status: 'VALID',
        issuer_name: 'NITEK System',
        metadata: { audit_logs: [newLog] },
      });
      return;
    }

    const prevLogs = Array.isArray(existing.metadata?.audit_logs)
      ? existing.metadata.audit_logs
      : [];
    const nextLogs = [newLog, ...prevLogs].slice(0, 500);
    await certClient
      .from('certificates')
      .update({
        metadata: {
          ...(existing.metadata || {}),
          audit_logs: nextLogs,
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', existing.id);
  } catch (err) {
    console.warn('[api/certificates] Audit log write skipped:', err?.message);
  }
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const authCheck = await verifyAdminSession(req);
  if (!authCheck.ok) {
    return sendJson(res, authCheck.status, { error: authCheck.error });
  }

  const certClient = getCertAdminClient();
  if (!certClient) {
    return sendJson(res, 500, {
      error: 'Server chưa cấu hình CERT_SUPABASE_SECRET_KEY để ghi dữ liệu chứng nhận.',
    });
  }

  const actor = authCheck.admin.username || 'admin';

  try {
    if (req.method === 'GET') {
      const { data, error } = await certClient
        .from('certificates')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        return sendJson(res, 500, { error: error.message });
      }

      const auditRow = (data || []).find(isSystemAuditRow);
      const certificates = (data || []).filter((row) => !isSystemAuditRow(row));
      const auditLogs = Array.isArray(auditRow?.metadata?.audit_logs)
        ? auditRow.metadata.audit_logs
        : [];

      return sendJson(res, 200, { certificates, auditLogs });
    }

    if (req.method !== 'POST') {
      return sendJson(res, 405, { error: 'Method Not Allowed' });
    }

    const body = parseBody(req);
    const { action, payload = {} } = body;

    if (action === 'create') {
      const recipient_name = String(payload.recipient_name || '').trim();
      const program_name = String(payload.program_name || '').trim();
      const issue_date = String(payload.issue_date || new Date().toISOString().slice(0, 10)).trim();
      if (!recipient_name || !program_name) {
        return sendJson(res, 400, { error: 'Vui lòng nhập đầy đủ Họ và tên người nhận và Tên chương trình.' });
      }

      let certificate_code = String(payload.certificate_code || '').trim().toUpperCase();
      if (!certificate_code) {
        certificate_code = generateCode(payload.prefix || 'N26-STEM');
      }
      if (certificate_code === SYSTEM_AUDIT_CODE) {
        return sendJson(res, 400, { error: 'Mã chứng nhận không hợp lệ.' });
      }

      const { data: dup } = await certClient
        .from('certificates')
        .select('id')
        .eq('certificate_code', certificate_code)
        .limit(1);
      if (dup && dup.length > 0) {
        return sendJson(res, 409, { error: `Mã chứng nhận "${certificate_code}" đã tồn tại.` });
      }

      const row = {
        certificate_code,
        recipient_name,
        program_name,
        issue_date,
        drive_url: String(payload.drive_url || '').trim(),
        certificate_pdf_url: String(payload.certificate_pdf_url || '').trim(),
        certificate_image_url: String(payload.certificate_image_url || '').trim(),
        certificate_hash: computeCertificateHash({
          certificate_code,
          recipient_name,
          program_name,
          issue_date,
        }),
        status: 'VALID',
        revocation_reason: '',
        issuer_name: String(payload.issuer_name || DEFAULT_ISSUER).trim() || DEFAULT_ISSUER,
        metadata: {
          grade: String(payload.grade || '').trim(),
          signed_by: String(payload.signed_by || '').trim(),
          notes: String(payload.notes || '').trim(),
          created_from_admin: true,
        },
      };

      const { data: inserted, error: insertError } = await certClient
        .from('certificates')
        .insert(row)
        .select()
        .single();

      if (insertError) {
        return sendJson(res, 500, { error: insertError.message });
      }

      await appendAuditLog(certClient, actor, {
        action: 'CREATE_CERTIFICATE',
        certificate_code,
        recipient_name,
        description: `Cấp mới chứng nhận [${certificate_code}] cho ${recipient_name} — ${program_name}`,
      });

      return sendJson(res, 201, { certificate: inserted });
    }

    if (action === 'bulk_import') {
      const items = Array.isArray(payload.items) ? payload.items : [];
      if (items.length === 0 || items.length > 500) {
        return sendJson(res, 400, { error: 'Danh sách nhập cần từ 1 đến 500 chứng nhận.' });
      }

      const { data: existingCodesData } = await certClient
        .from('certificates')
        .select('certificate_code');
      const existingCodes = new Set(
        (existingCodesData || []).map((r) => String(r.certificate_code || '').toUpperCase())
      );

      const batchRows = [];
      let skippedDuplicates = 0;

      for (const item of items) {
        const recipient_name = String(item.recipient_name || '').trim();
        const program_name = String(item.program_name || '').trim();
        if (!recipient_name || !program_name) continue;

        let code = String(item.certificate_code || '').trim().toUpperCase();
        if (!code) {
          do {
            code = generateCode(item.prefix || payload.prefix || 'N26-STEM');
          } while (existingCodes.has(code));
        }

        if (code === SYSTEM_AUDIT_CODE || existingCodes.has(code)) {
          skippedDuplicates += 1;
          continue;
        }
        existingCodes.add(code);

        const issue_date = String(item.issue_date || new Date().toISOString().slice(0, 10)).trim();
        batchRows.push({
          certificate_code: code,
          recipient_name,
          program_name,
          issue_date,
          drive_url: String(item.drive_url || '').trim(),
          certificate_pdf_url: String(item.certificate_pdf_url || '').trim(),
          certificate_image_url: String(item.certificate_image_url || '').trim(),
          certificate_hash: computeCertificateHash({
            certificate_code: code,
            recipient_name,
            program_name,
            issue_date,
          }),
          status: 'VALID',
          revocation_reason: '',
          issuer_name: String(item.issuer_name || DEFAULT_ISSUER).trim() || DEFAULT_ISSUER,
          metadata: {
            grade: String(item.grade || '').trim(),
            signed_by: String(item.signed_by || '').trim(),
            notes: String(item.notes || '').trim(),
            import_file_name: String(payload.file_name || '').trim(),
            import_batch_time: new Date().toISOString(),
            imported_from_excel: Boolean(payload.file_name),
          },
        });
      }

      if (batchRows.length === 0) {
        return sendJson(res, 400, {
          error: 'Không có dòng hợp lệ nào để nhập (hoặc tất cả mã đã tồn tại).',
        });
      }

      const { data: insertedRows, error: batchError } = await certClient
        .from('certificates')
        .insert(batchRows)
        .select();

      if (batchError) {
        return sendJson(res, 500, { error: batchError.message });
      }

      const sampleCodes = batchRows.slice(0, 3).map((r) => r.certificate_code).join(', ');
      await appendAuditLog(certClient, actor, {
        action: 'BULK_IMPORT_CERTIFICATES',
        description: `Nhập hàng loạt ${batchRows.length} chứng nhận${payload.file_name ? ` từ "${payload.file_name}"` : ''} bởi ${actor}`,
        changes: {
          ...(payload.file_name ? { file_name: { old: null, new: payload.file_name } } : {}),
          total_imported: { old: 0, new: batchRows.length },
          sample_codes: { old: null, new: `${sampleCodes}${batchRows.length > 3 ? '...' : ''}` },
        },
      });

      return sendJson(res, 201, {
        insertedCount: insertedRows?.length || batchRows.length,
        skippedDuplicates,
        certificates: insertedRows || [],
      });
    }

    if (action === 'update') {
      const id = String(payload.id || '').trim();
      if (!id) return sendJson(res, 400, { error: 'Thiếu ID chứng nhận cần sửa.' });

      const { data: existing, error: fetchErr } = await certClient
        .from('certificates')
        .select('*')
        .eq('id', id)
        .single();

      if (fetchErr || !existing) {
        return sendJson(res, 404, { error: 'Không tìm thấy chứng nhận.' });
      }
      if (isSystemAuditRow(existing)) {
        return sendJson(res, 403, { error: 'Không thể chỉnh sửa bản ghi hệ thống.' });
      }

      const nextCode = String(payload.certificate_code ?? existing.certificate_code).trim().toUpperCase();
      const nextRecipient = String(payload.recipient_name ?? existing.recipient_name).trim();
      const nextProgram = String(payload.program_name ?? existing.program_name).trim();
      const nextDate = String(payload.issue_date ?? existing.issue_date).trim();
      const nextDrive = String(payload.drive_url ?? existing.drive_url ?? '').trim();
      const nextPdf = String(payload.certificate_pdf_url ?? existing.certificate_pdf_url ?? '').trim();
      const nextImg = String(payload.certificate_image_url ?? existing.certificate_image_url ?? '').trim();
      const nextIssuer = String(payload.issuer_name ?? existing.issuer_name ?? DEFAULT_ISSUER).trim();

      if (!nextCode || !nextRecipient || !nextProgram) {
        return sendJson(res, 400, { error: 'Mã, Họ tên và Chương trình không được để trống.' });
      }

      const nextMeta = {
        ...(existing.metadata || {}),
        grade: payload.grade !== undefined ? String(payload.grade).trim() : (existing.metadata?.grade || ''),
        signed_by: payload.signed_by !== undefined ? String(payload.signed_by).trim() : (existing.metadata?.signed_by || ''),
        notes: payload.notes !== undefined ? String(payload.notes).trim() : (existing.metadata?.notes || ''),
      };

      const { data: updated, error: updateErr } = await certClient
        .from('certificates')
        .update({
          certificate_code: nextCode,
          recipient_name: nextRecipient,
          program_name: nextProgram,
          issue_date: nextDate,
          drive_url: nextDrive,
          certificate_pdf_url: nextPdf,
          certificate_image_url: nextImg,
          issuer_name: nextIssuer,
          metadata: nextMeta,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select()
        .single();

      if (updateErr) {
        return sendJson(res, 500, { error: updateErr.message });
      }

      const changes = {};
      if (existing.recipient_name !== nextRecipient) changes.recipient_name = { old: existing.recipient_name, new: nextRecipient };
      if (existing.program_name !== nextProgram) changes.program_name = { old: existing.program_name, new: nextProgram };
      if ((existing.drive_url || '') !== nextDrive) changes.drive_url = { old: existing.drive_url || '', new: nextDrive };
      if ((existing.metadata?.grade || '') !== nextMeta.grade) changes.grade = { old: existing.metadata?.grade || '', new: nextMeta.grade };

      await appendAuditLog(certClient, actor, {
        action: 'UPDATE_CERTIFICATE',
        certificate_code: nextCode,
        recipient_name: nextRecipient,
        description: `Chỉnh sửa chứng nhận [${nextCode}] của ${nextRecipient}`,
        changes,
      });

      return sendJson(res, 200, { certificate: updated });
    }

    if (action === 'revoke' || action === 'restore') {
      const id = String(payload.id || '').trim();
      if (!id) return sendJson(res, 400, { error: 'Thiếu ID chứng nhận.' });

      const { data: existing } = await certClient
        .from('certificates')
        .select('*')
        .eq('id', id)
        .single();
      if (!existing || isSystemAuditRow(existing)) {
        return sendJson(res, 404, { error: 'Không tìm thấy chứng nhận hợp lệ.' });
      }

      const isRevoke = action === 'revoke';
      const reason = isRevoke ? String(payload.revocation_reason || '').trim() : '';
      if (isRevoke && !reason) {
        return sendJson(res, 400, { error: 'Vui lòng nhập lý do thu hồi chứng nhận.' });
      }

      const { data: updated, error: statusErr } = await certClient
        .from('certificates')
        .update({
          status: isRevoke ? 'REVOKED' : 'VALID',
          revocation_reason: reason,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select()
        .single();

      if (statusErr) {
        return sendJson(res, 500, { error: statusErr.message });
      }

      await appendAuditLog(certClient, actor, {
        action: isRevoke ? 'REVOKE_CERTIFICATE' : 'RESTORE_CERTIFICATE',
        certificate_code: existing.certificate_code,
        recipient_name: existing.recipient_name,
        description: isRevoke
          ? `Thu hồi chứng nhận [${existing.certificate_code}] của ${existing.recipient_name}. Lý do: "${reason}"`
          : `Khôi phục hiệu lực chứng nhận [${existing.certificate_code}] của ${existing.recipient_name}`,
        changes: {
          status: { old: existing.status, new: isRevoke ? 'REVOKED' : 'VALID' },
          ...(isRevoke ? { revocation_reason: { old: existing.revocation_reason || '', new: reason } } : {}),
        },
      });

      return sendJson(res, 200, { certificate: updated });
    }

    if (action === 'delete') {
      const id = String(payload.id || '').trim();
      if (!id) return sendJson(res, 400, { error: 'Thiếu ID chứng nhận cần xóa.' });

      const { data: existing } = await certClient
        .from('certificates')
        .select('id, certificate_code, recipient_name, program_name')
        .eq('id', id)
        .single();
      if (!existing || isSystemAuditRow(existing)) {
        return sendJson(res, 404, { error: 'Không tìm thấy chứng nhận để xóa.' });
      }

      const { error: deleteErr } = await certClient
        .from('certificates')
        .delete()
        .eq('id', id);

      if (deleteErr) {
        return sendJson(res, 500, { error: deleteErr.message });
      }

      await appendAuditLog(certClient, actor, {
        action: 'DELETE_CERTIFICATE',
        certificate_code: existing.certificate_code,
        recipient_name: existing.recipient_name,
        description: `Xóa chứng nhận [${existing.certificate_code}] của ${existing.recipient_name}`,
      });

      return sendJson(res, 200, { ok: true });
    }

    return sendJson(res, 400, { error: `Hành động không hợp lệ: ${action}` });
  } catch (err) {
    return sendJson(res, 500, { error: err?.message || 'Lỗi máy chủ nội bộ.' });
  }
}
