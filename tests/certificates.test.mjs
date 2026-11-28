import assert from 'node:assert/strict';
import test from 'node:test';
import {
  matchCertificateRecord,
  normalizeVietnameseText,
} from '../src/lib/certificateClient.js';

test('normalizeVietnameseText strips accents and đ cleanly for certificate lookup', () => {
  assert.equal(normalizeVietnameseText('Đặng Hoàng Thục Nghi'), 'dang hoang thuc nghi');
  assert.equal(normalizeVietnameseText('  N26-UTP1-5EEG '), 'n26-utp1-5eeg');
});

test('matchCertificateRecord matches both code and unaccented Vietnamese name', () => {
  const sample = {
    certificate_code: 'N26-UTP1-5EEG',
    recipient_name: 'Đặng Hoàng Thục Nghi',
    program_name: 'Tham quan trải nghiệm Phòng STEM',
  };
  assert.equal(matchCertificateRecord(sample, 'N26-UTP1-5EEG'), true);
  assert.equal(matchCertificateRecord(sample, 'thuc nghi'), true);
  assert.equal(matchCertificateRecord(sample, 'dang hoang'), true);
  assert.equal(matchCertificateRecord(sample, 'N99-XXXX'), false);
});
