import test from 'node:test';
import assert from 'node:assert/strict';

import { isTeacherMember } from '../src/lib/clubMemberRules.js';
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
