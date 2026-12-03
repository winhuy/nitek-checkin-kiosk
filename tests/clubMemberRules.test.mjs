import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isTeacherMember,
  promoteMemberClassName,
  getMemberGenTag,
  getMemberRoleDetail,
  formatMemberNotesWithGen,
  normalizeScannedMemberCode,
  wasSessionBeforeMemberJoined,
  calculateMemberAbsenceStats,
  calculateMemberDiligenceScore,
} from '../src/lib/clubMemberRules.js';
import { buildClubFaceCandidates, buildDescriptorPayload } from '../src/lib/facepass/facepassStore.js';

test('isTeacherMember identifies Thầy Lân and Cô Đạm without false-matching student names', () => {
  assert.equal(
    isTeacherMember({ member_code: 'CLB-018', full_name: 'Thầy Lân', class_name: 'Giáo viên' }),
    true
  );
  assert.equal(
    isTeacherMember({ member_code: 'CLB-019', full_name: 'Cô Đạm', class_name: 'Giáo viên' }),
    true
  );
  assert.equal(
    isTeacherMember({ member_code: 'CLB-099', full_name: 'Trần Thiện Lân', class_name: 'Ban Cố vấn' }),
    true
  );

  // Must NOT false-match students whose name contains/starts with "Công" or "Thái"
  assert.equal(
    isTeacherMember({ member_code: 'CLB-007', full_name: 'Phan Công Hoàng', class_name: '11/7' }),
    false
  );
  assert.equal(
    isTeacherMember({ member_code: 'CLB-020', full_name: 'Công Minh', class_name: '10/2' }),
    false
  );
  assert.equal(
    isTeacherMember({ member_code: 'CLB-021', full_name: 'Thái Bảo', class_name: '11/3' }),
    false
  );
});

test('buildClubFaceCandidates excludes teacher members even if face_descriptor is present', async () => {
  const vec = Array.from({ length: 128 }, (_, i) => (i === 0 ? 1 : 0));
  const faceDescriptor = buildDescriptorPayload([
    { category: 'bare', angle: 'frontal', vector: vec },
  ]);

  const candidates = await buildClubFaceCandidates([
    {
      id: 'teacher-1',
      member_code: 'CLB-018',
      full_name: 'Thầy Lân',
      class_name: 'Giáo viên',
      status: 'active',
      face_descriptor: faceDescriptor,
    },
    {
      id: 'teacher-2',
      member_code: 'CLB-019',
      full_name: 'Cô Đạm',
      class_name: 'Giáo viên',
      status: 'active',
      face_descriptor: faceDescriptor,
    },
    {
      id: 'student-1',
      member_code: 'CLB-001',
      full_name: 'Hồ Lê Hoàng Minh',
      class_name: '12/5',
      status: 'active',
      face_descriptor: faceDescriptor,
    },
  ]);

  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].subjectId, 'student-1');
  assert.equal(candidates[0].code, 'CLB-001');
});

test('promoteMemberClassName promotes grades 10 and 11 by 1 without touching grade 12 or teachers', () => {
  assert.equal(promoteMemberClassName('10/5'), '11/5');
  assert.equal(promoteMemberClassName('11/5'), '12/5');
  assert.equal(promoteMemberClassName('11/13'), '12/13');
  assert.equal(promoteMemberClassName('Lớp 10/2'), 'Lớp 11/2');
  assert.equal(promoteMemberClassName('10A1'), '11A1');

  // Must NOT turn grade 12 into 13
  assert.equal(promoteMemberClassName('12/5'), '12/5');
  assert.equal(promoteMemberClassName('Lớp 12/13'), 'Lớp 12/13');

  // Non-grade strings and null/empty stay unchanged
  assert.equal(promoteMemberClassName('Giáo viên'), 'Giáo viên');
  assert.equal(promoteMemberClassName('Ban Cố vấn'), 'Ban Cố vấn');
  assert.equal(promoteMemberClassName(''), '');
  assert.equal(promoteMemberClassName(null), null);

  // Member objects: students promote, teachers stay exempt
  assert.equal(
    promoteMemberClassName({ member_code: 'CLB-001', full_name: 'Hoàng Ngọc Tuấn Anh', class_name: '10/5' }),
    '11/5'
  );
  assert.equal(
    promoteMemberClassName({ member_code: 'CLB-012', full_name: 'Hồ Lê Hoàng Minh', class_name: '11/5' }),
    '12/5'
  );
  assert.equal(
    promoteMemberClassName({ member_code: 'CLB-018', full_name: 'Thầy Lân', class_name: 'Giáo viên' }),
    'Giáo viên'
  );
  assert.equal(
    promoteMemberClassName({ member_code: 'CLB-019', full_name: 'Cô Đạm', class_name: 'Giáo viên' }),
    'Giáo viên'
  );
});

test('GEN I / GEN II tagging, role extraction, and QR code normalization work reliably', () => {
  assert.equal(getMemberGenTag({ member_code: 'CLB-001', full_name: 'Hoàng Ngọc Tuấn Anh', notes: 'GEN I' }), 'GEN I');
  assert.equal(getMemberGenTag({ member_code: 'CLB-012', full_name: 'Hồ Lê Hoàng Minh', notes: 'GEN I • Chủ nhiệm' }), 'GEN I');
  assert.equal(getMemberGenTag({ member_code: 'CLB-020', full_name: 'Trần Quang Hoàng Nhật', notes: 'GEN II • Ban Hậu Cần' }), 'GEN II');
  assert.equal(getMemberGenTag({ member_code: 'CLB-029', full_name: 'Trần Văn Minh Trí', notes: 'GEN II' }), 'GEN II');
  assert.equal(getMemberGenTag({ member_code: 'CLB-018', full_name: 'Thầy Lân', class_name: 'Giáo viên', notes: 'GEN I • BCV' }), null);

  assert.equal(getMemberRoleDetail({ notes: 'GEN II • Ban Hậu Cần' }), 'Ban Hậu Cần');
  assert.equal(getMemberRoleDetail({ notes: 'GEN I • Chủ nhiệm' }), 'Chủ nhiệm');
  assert.equal(getMemberRoleDetail({ notes: 'GEN II' }), '');

  assert.equal(formatMemberNotesWithGen('Chủ nhiệm', 'GEN I'), 'GEN I • Chủ nhiệm');
  assert.equal(formatMemberNotesWithGen('GEN I • Chủ nhiệm', 'GEN I'), 'GEN I • Chủ nhiệm');
  assert.equal(formatMemberNotesWithGen('Ban Thiết Kế', 'GEN II'), 'GEN II • Ban Thiết Kế');
  assert.equal(formatMemberNotesWithGen('', 'GEN II'), 'GEN II');

  assert.equal(normalizeScannedMemberCode('  clb-020  '), 'CLB-020');
  assert.equal(normalizeScannedMemberCode('https://nitekclubnh.vercel.app/?code=clb-029'), 'CLB-029');
  assert.equal(normalizeScannedMemberCode('0394252804'), '0394252804');
});

test('GEN II members are not penalized for closed mandatory sessions before they joined', () => {
  const gen1Member = {
    id: 'm-gen1',
    member_code: 'CLB-001',
    full_name: 'Hoàng Ngọc Tuấn Anh',
    class_name: '11/5',
    notes: 'GEN I',
    created_at: '2026-08-10T03:06:41.843428+00:00',
  };
  const gen2Member = {
    id: 'm-gen2',
    member_code: 'CLB-020',
    full_name: 'Trần Quang Hoàng Nhật',
    class_name: '10/14',
    notes: 'GEN II • Ban Hậu Cần',
    created_at: '2026-12-02T01:00:00.000Z',
  };

  const sessions = [
    {
      id: 's1',
      title: 'Mở khoá tiềm năng 1',
      session_date: '2026-08-16T00:30:00+00:00',
      status: 'closed',
      is_mandatory: true,
      club_attendance_records: [{ member_id: 'm-gen1', checkin_status: 'on_time' }],
    },
    {
      id: 's2',
      title: 'Phỏng vấn GEN II',
      session_date: '2026-11-29T01:00:00+00:00',
      status: 'closed',
      is_mandatory: true,
      club_attendance_records: [],
    },
    {
      id: 's3',
      title: 'Chào đón GEN II',
      session_date: '2026-12-02T08:00:00+00:00',
      status: 'closed',
      is_mandatory: true,
      club_attendance_records: [
        { member_id: 'm-gen1', checkin_status: 'on_time' },
        { member_id: 'm-gen2', checkin_status: 'on_time' },
      ],
    },
  ];

  assert.equal(wasSessionBeforeMemberJoined(sessions[0], gen2Member), true);
  assert.equal(wasSessionBeforeMemberJoined(sessions[1], gen2Member), true);
  assert.equal(wasSessionBeforeMemberJoined(sessions[2], gen2Member), false);
  assert.equal(wasSessionBeforeMemberJoined(sessions[0], gen1Member), false);

  // GEN II attended s3 (+2), ignored pre-join s1 & s2 (0 penalty, 0 absences)
  assert.equal(calculateMemberDiligenceScore(gen2Member, sessions), 2);
  const gen2Stats = calculateMemberAbsenceStats(gen2Member, sessions);
  assert.equal(gen2Stats.totalAbsent, 0);
  assert.equal(gen2Stats.totalSessions, 1);
  assert.equal(gen2Stats.attendedCount, 1);

  // GEN I attended s1 (+2), missed s2 (-1), attended s3 (+2) => +3
  assert.equal(calculateMemberDiligenceScore(gen1Member, sessions), 3);
  const gen1Stats = calculateMemberAbsenceStats(gen1Member, sessions);
  assert.equal(gen1Stats.totalAbsent, 1);
  assert.equal(gen1Stats.totalSessions, 3);
  assert.equal(gen1Stats.attendedCount, 2);
});
