import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCertificateVerifyUrl,
  generateNitekCertificateCode,
  isSystemAuditRow,
  mapExcelRowToCertificate,
  matchCertificateRecord,
  normalizeVietnameseText,
} from '../src/lib/certificateClient.js';

test('normalizeVietnameseText strips accents and đ cleanly for certificate lookup', () => {
  assert.equal(normalizeVietnameseText('Đặng Hoàng Thục Nghi'), 'dang hoang thuc nghi');
  assert.equal(normalizeVietnameseText('  N26-UTP1-5EEG '), 'n26-utp1-5eeg');
});

test('matchCertificateRecord matches code/name and excludes __SYSTEM_AUDIT_LOGS__', () => {
  const sample = {
    certificate_code: 'N26-UTP1-5EEG',
    recipient_name: 'Đặng Hoàng Thục Nghi',
    program_name: 'Tham quan trải nghiệm Phòng STEM',
  };
  const auditRow = {
    certificate_code: '__SYSTEM_AUDIT_LOGS__',
    recipient_name: 'HỆ THỐNG NHẬT KÝ KIỂM SOÁT NITEK',
    program_name: 'SYSTEM_INTERNAL_AUDIT',
  };

  assert.equal(isSystemAuditRow(sample), false);
  assert.equal(isSystemAuditRow(auditRow), true);
  assert.equal(matchCertificateRecord(sample, 'N26-UTP1-5EEG'), true);
  assert.equal(matchCertificateRecord(sample, 'thuc nghi'), true);
  assert.equal(matchCertificateRecord(sample, 'N99-XXXX'), false);
  assert.equal(matchCertificateRecord(auditRow, 'NITEK'), false);
  assert.equal(matchCertificateRecord(auditRow, '__SYSTEM_AUDIT_LOGS__'), false);
});

test('generateNitekCertificateCode formats unambiguous uppercase prefix + 4 chars', () => {
  const code = generateNitekCertificateCode('n26 stem!');
  assert.match(code, /^N26-STEM-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
});

test('buildCertificateVerifyUrl builds clean query link', () => {
  const url = buildCertificateVerifyUrl('N26-UTP1-5EEG', 'https://qr-checkin-app-wheat.vercel.app/');
  assert.equal(url, 'https://qr-checkin-app-wheat.vercel.app/?cert=N26-UTP1-5EEG');
});

test('mapExcelRowToCertificate maps Vietnamese spreadsheet columns and formats date', () => {
  const mapped = mapExcelRowToCertificate(
    {
      'Mã chứng nhận': '',
      'Họ và tên': 'Nguyễn Minh Khôi',
      'Chương trình': 'Workshop STEM 2026',
      'Ngày cấp': '28/11/2026',
      'Xếp loại': 'Hoàn thành xuất sắc',
      'Link Google Drive': 'https://drive.google.com/file/d/abc/view',
    },
    { prefix: 'N26-WS' }
  );

  assert.match(mapped.certificate_code, /^N26-WS-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
  assert.equal(mapped.recipient_name, 'Nguyễn Minh Khôi');
  assert.equal(mapped.program_name, 'Workshop STEM 2026');
  assert.equal(mapped.issue_date, '2026-11-28');
  assert.equal(mapped.grade, 'Hoàn thành xuất sắc');
  assert.equal(mapped.drive_url, 'https://drive.google.com/file/d/abc/view');
});
