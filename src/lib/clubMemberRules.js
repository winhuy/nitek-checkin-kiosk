const TEACHER_CLASS_REGEX = /giáo viên|giao vien|giảng viên|giang vien|cố vấn|co van/i;
const TEACHER_NAME_PREFIX_REGEX = /^(thầy|thay|cô|co)(\s|$)/i;

export function isTeacherMember(member) {
  if (!member || typeof member !== 'object') return false;
  const code = String(member.member_code || '').trim().toUpperCase();
  const className = String(member.class_name || '').trim();
  const name = String(member.full_name || '').trim();

  return (
    code === 'CLB-018' ||
    code === 'CLB-019' ||
    TEACHER_CLASS_REGEX.test(className) ||
    TEACHER_NAME_PREFIX_REGEX.test(name)
  );
}
