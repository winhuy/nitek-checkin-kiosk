import { getSession, isAdmin } from './auth';

const API_ENDPOINT = '/api/certificates';

async function requestCertApi(method, body = null) {
  const session = getSession();
  if (!isAdmin(session)) {
    throw new Error('Phiên đăng nhập quản trị đã hết hạn. Vui lòng đăng nhập lại.');
  }

  const res = await fetch(API_ENDPOINT, {
    method,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  const text = await res.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Phản hồi không hợp lệ từ API Chứng nhận (HTTP ${res.status}).`);
  }

  if (!res.ok) {
    throw new Error(json?.error || `Lỗi xử lý Chứng nhận (HTTP ${res.status}).`);
  }
  return json;
}

export function listAdminCertificates() {
  return requestCertApi('GET');
}

export function createAdminCertificate(payload) {
  return requestCertApi('POST', { action: 'create', payload });
}

export function bulkImportAdminCertificates(items, fileName = '') {
  return requestCertApi('POST', {
    action: 'bulk_import',
    payload: { items, file_name: fileName },
  });
}

export function updateAdminCertificate(id, payload) {
  return requestCertApi('POST', {
    action: 'update',
    payload: { ...payload, id },
  });
}

export function revokeAdminCertificate(id, revocationReason) {
  return requestCertApi('POST', {
    action: 'revoke',
    payload: { id, revocation_reason: revocationReason },
  });
}

export function restoreAdminCertificate(id) {
  return requestCertApi('POST', {
    action: 'restore',
    payload: { id },
  });
}

export function deleteAdminCertificate(id) {
  return requestCertApi('POST', {
    action: 'delete',
    payload: { id },
  });
}
