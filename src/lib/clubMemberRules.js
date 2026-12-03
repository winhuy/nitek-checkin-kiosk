const TEACHER_CLASS_REGEX = /giáo viên|giao vien|giảng viên|giang vien|cố vấn|co van/i;
const TEACHER_NAME_PREFIX_REGEX = /^(thầy|thay|cô|co)(\s|$)/i;
const PROMOTABLE_CLASS_REGEX = /^(\s*(?:lớp\s+)?)(10|11)(\s*[/.-]\s*\S+|\s*[A-Za-z]\d*\S*)\s*$/i;
const GEN_II_REGEX = /\bGEN\s*(?:II|2)\b/i;
const GEN_I_REGEX = /\bGEN\s*(?:I|1)\b/i;
const GEN_TOKEN_STRIP_REGEX = /\[?\bGEN\s*(?:II|I|2|1)\b\]?/gi;
const GEN_II_CUTOFF_DAY = '2026-12-01';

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

export function getMemberGenTag(member) {
  if (!member) return null;
  if (typeof member === 'object') {
    if (isTeacherMember(member)) return null;
    const raw = `${member.gen || ''} ${member.notes || ''}`.trim();
    if (!raw) return null;
    if (GEN_II_REGEX.test(raw)) return 'GEN II';
    if (GEN_I_REGEX.test(raw)) return 'GEN I';
    return null;
  }
  const str = String(member).trim();
  if (!str) return null;
  if (GEN_II_REGEX.test(str)) return 'GEN II';
  if (GEN_I_REGEX.test(str)) return 'GEN I';
  return null;
}

export function getMemberRoleDetail(member) {
  if (!member) return '';
  const raw = typeof member === 'object' ? String(member.notes || '') : String(member);
  if (!raw.trim()) return '';
  return raw
    .replace(GEN_TOKEN_STRIP_REGEX, '')
    .replace(/^[\s•·\-|,/]+/, '')
    .replace(/[\s•·\-|,/]+$/, '')
    .replace(/\s*[•·|]\s*[•·|]\s*/g, ' • ')
    .trim();
}

export function formatMemberNotesWithGen(rawNotes, genTag) {
  const detail = getMemberRoleDetail(rawNotes || '');
  const cleanGen = getMemberGenTag(genTag || '');
  if (cleanGen && detail) return `${cleanGen} • ${detail}`;
  if (cleanGen) return cleanGen;
  return detail || null;
}

function toIsoCalendarDay(val) {
  if (!val) return null;
  if (typeof val === 'string') {
    const match = val.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (match) return match[1];
  }
  const d = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

export function wasSessionBeforeMemberJoined(session, member) {
  if (!session?.session_date || !member || typeof member !== 'object') return false;
  const sessionDay = toIsoCalendarDay(session.session_date);
  if (!sessionDay) return false;

  if (getMemberGenTag(member) === 'GEN II' && sessionDay < GEN_II_CUTOFF_DAY) {
    return true;
  }

  const joinedDay = toIsoCalendarDay(member.created_at);
  if (joinedDay && sessionDay < joinedDay) {
    return true;
  }

  return false;
}

export function normalizeScannedMemberCode(rawCode) {
  const cleaned = String(rawCode || '').trim().toUpperCase();
  if (!cleaned) return '';
  const clbMatch = cleaned.match(/\bCLB-\d+\b/);
  if (clbMatch) return clbMatch[0];
  return cleaned;
}

export function parseClubSessionDate(sessionDateVal) {
  if (!sessionDateVal) return new Date();
  if (sessionDateVal instanceof Date) return sessionDateVal;

  if (typeof sessionDateVal === 'string') {
    const parts = sessionDateVal.split('T')[0].split('-');
    if (parts.length === 3) {
      const y = Number(parts[0]);
      const m = Number(parts[1]) - 1;
      const d = Number(parts[2]);
      if (!Number.isNaN(y) && !Number.isNaN(m) && !Number.isNaN(d)) {
        return new Date(y, m, d);
      }
    }
  }
  return new Date(sessionDateVal);
}

export function calculateMemberAbsenceStats(memberInput, sessionsList = [], attendanceRecordsList = []) {
  const memberObj = memberInput && typeof memberInput === 'object' ? memberInput : null;
  if (memberObj && isTeacherMember(memberObj)) {
    return { isExempt: true, totalAbsent: 0, consecutiveAbsent: 0, excusedCount: 0, unexcusedCount: 0, attendedCount: 0, totalSessions: 0 };
  }
  const memberId = memberObj ? memberObj.id : memberInput;
  if (!memberId || !Array.isArray(sessionsList) || sessionsList.length === 0) {
    return { totalAbsent: 0, consecutiveAbsent: 0, excusedCount: 0, unexcusedCount: 0, attendedCount: 0, totalSessions: 0 };
  }

  const now = new Date();
  const closedSessions = sessionsList
    .filter((s) => {
      if (s.status !== 'closed') return false;
      if (s.session_date) {
        const d = parseClubSessionDate(s.session_date);
        d.setHours(23, 59, 59, 999);
        if (d > now) return false;
      }
      return true;
    })
    .sort((a, b) => new Date(b.session_date || b.created_at) - new Date(a.session_date || a.created_at));

  if (closedSessions.length === 0) {
    return { totalAbsent: 0, consecutiveAbsent: 0, excusedCount: 0, unexcusedCount: 0, attendedCount: 0, totalSessions: 0 };
  }

  let totalAbsent = 0;
  let excusedCount = 0;
  let unexcusedCount = 0;
  let consecutiveAbsent = 0;
  let attendedCount = 0;
  let eligibleSessions = 0;
  let countingStreak = true;

  for (const s of closedSessions) {
    const isMandatory = s.is_mandatory !== false;
    const records = s.club_attendance_records || [];
    const rec =
      records.find((r) => r.member_id === memberId) ||
      attendanceRecordsList.find((r) => r.session_id === s.id && r.member_id === memberId);

    if (!rec && memberObj && wasSessionBeforeMemberJoined(s, memberObj)) {
      continue;
    }

    eligibleSessions++;

    const isPresent =
      rec &&
      (rec.checkin_status === 'on_time' ||
        rec.checkin_status === 'late' ||
        (rec.checked_in_at && rec.checkin_status !== 'excused' && rec.checkin_status !== 'unexcused'));

    if (isPresent) {
      attendedCount++;
      countingStreak = false;
    } else if (isMandatory) {
      totalAbsent++;
      if (rec?.checkin_status === 'excused') {
        excusedCount++;
      } else {
        unexcusedCount++;
      }

      if (countingStreak) {
        consecutiveAbsent++;
      }
    }
  }

  return {
    totalAbsent,
    consecutiveAbsent,
    excusedCount,
    unexcusedCount,
    attendedCount,
    totalSessions: eligibleSessions,
  };
}

export function calculateMemberDiligenceScore(memberInput, sessionsList = [], attendanceRecordsList = []) {
  if (!memberInput) return null;
  const memberObj = typeof memberInput === 'object' ? memberInput : null;
  const memberId = memberObj ? memberObj.id : memberInput;

  if (memberObj && isTeacherMember(memberObj)) {
    return null;
  }

  if (!memberId || !Array.isArray(sessionsList) || sessionsList.length === 0) {
    return 0;
  }

  let totalScore = 0;
  const now = new Date();

  sessionsList.forEach((s) => {
    const isMandatory = s.is_mandatory !== false;
    const records = s.club_attendance_records || [];
    const rec =
      records.find((r) => r.member_id === memberId) ||
      attendanceRecordsList.find((r) => r.session_id === s.id && r.member_id === memberId);

    if (rec) {
      if (rec.checkin_status === 'on_time') {
        totalScore += isMandatory ? 2 : 1;
      } else if (rec.checkin_status === 'late') {
        totalScore += isMandatory ? 1 : 0.5;
      } else if (rec.checkin_status === 'excused' || rec.checkin_status === 'pending_excuse') {
        totalScore += 0;
      } else if (rec.checkin_status === 'unexcused') {
        totalScore += isMandatory ? -1 : 0;
      }
    } else if (isMandatory && s.status === 'closed') {
      if (memberObj && wasSessionBeforeMemberJoined(s, memberObj)) {
        return;
      }
      if (!s.session_date || new Date(s.session_date) <= now) {
        totalScore -= 1;
      }
    }
  });

  return Math.round(totalScore * 10) / 10;
}

export function promoteMemberClassName(input) {
  if (input && typeof input === 'object') {
    if (isTeacherMember(input)) {
      return input.class_name ?? null;
    }
    return promoteMemberClassName(input.class_name);
  }

  if (input === null || input === undefined) {
    return input ?? null;
  }

  const raw = String(input);
  const trimmed = raw.trim();
  if (!trimmed || TEACHER_CLASS_REGEX.test(trimmed)) {
    return raw;
  }

  const match = raw.match(PROMOTABLE_CLASS_REGEX);
  if (!match) {
    return raw;
  }

  const [, prefix, gradeStr, suffix] = match;
  const nextGrade = Number(gradeStr) + 1;
  return `${prefix}${nextGrade}${suffix}`;
}
