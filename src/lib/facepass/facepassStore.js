import { createClient } from '@supabase/supabase-js';
import { supabase as mainSupabase } from '../supabaseClient.js';
import { isTeacherMember } from '../clubMemberRules.js';
import { reloadBridgeTemplates } from './bridgeClient.js';

const DEFAULT_FACEPASS_URL = 'https://iddzqynagemldsykkitq.supabase.co';
const DEFAULT_FACEPASS_KEY = 'sb_publishable_uNLamagiQJn9AkF9inYsKg_YKvkcKLh';

const fpUrl =
  import.meta?.env?.VITE_FACEPASS_SUPABASE_URL ||
  import.meta?.env?.VITE_SUPABASE_URL ||
  DEFAULT_FACEPASS_URL;

const fpKey =
  import.meta?.env?.VITE_FACEPASS_SUPABASE_KEY ||
  import.meta?.env?.VITE_SUPABASE_ANON_KEY ||
  import.meta?.env?.VITE_SUPABASE_PUBLISHABLE_KEY ||
  DEFAULT_FACEPASS_KEY;

export const FACEPASS_ENGINE_VERSION = 'facepass_sface_v1';
export const FACEPASS_EMBEDDING_DIM = 128;

const LOCAL_ATTENDEE_KEY = 'nitek_facepass_attendee_profiles_v1';

export const facepassSupabase =
  fpUrl && fpKey
    ? createClient(fpUrl, fpKey, {
        realtime: { params: { eventsPerSecond: 6 } },
      })
    : mainSupabase;

let _tableProbeState = null; // null | true | false

/**
 * Normalizes stored Facepass descriptor into a validated array of templates:
 * [{ category: 'normal'|'glasses'|'mask', angle: 'frontal'|..., vector: number[128], created_at: string }]
 * Legacy bare float arrays (from old non-SFace demos like CLB-TEST) are intentionally ignored
 * so they never cause false identity matches.
 */
export function extractValidTemplates(descriptor) {
  if (!descriptor || typeof descriptor !== 'object' || Array.isArray(descriptor)) {
    return [];
  }
  if (descriptor.engine !== FACEPASS_ENGINE_VERSION || !Array.isArray(descriptor.templates)) {
    return [];
  }
  return descriptor.templates
    .filter((tpl) => tpl && Array.isArray(tpl.vector) && tpl.vector.length === FACEPASS_EMBEDDING_DIM)
    .map((tpl) => {
      const vec = new Float32Array(FACEPASS_EMBEDDING_DIM);
      let normSq = 0;
      for (let i = 0; i < FACEPASS_EMBEDDING_DIM; i += 1) {
        const v = Number(tpl.vector[i]) || 0;
        vec[i] = v;
        normSq += v * v;
      }
      const norm = Math.sqrt(normSq);
      if (norm > 1e-6) {
        for (let i = 0; i < FACEPASS_EMBEDDING_DIM; i += 1) {
          vec[i] /= norm;
        }
      }
      return {
        category: tpl.category || 'normal',
        angle: tpl.angle || 'frontal',
        vector: Array.from(vec),
        created_at: tpl.created_at || new Date().toISOString(),
      };
    });
}

export function getTemplateCounts(descriptorOrTemplates) {
  const list = Array.isArray(descriptorOrTemplates)
    ? descriptorOrTemplates
    : extractValidTemplates(descriptorOrTemplates);

  const counts = { total: list.length, normal: 0, glasses: 0, mask: 0 };
  for (const tpl of list) {
    if (tpl.category === 'glasses') counts.glasses += 1;
    else if (tpl.category === 'mask') counts.mask += 1;
    else counts.normal += 1;
  }
  return counts;
}

export function buildDescriptorPayload(templates) {
  return {
    engine: FACEPASS_ENGINE_VERSION,
    dim: FACEPASS_EMBEDDING_DIM,
    updated_at: new Date().toISOString(),
    templates: extractValidTemplates({
      engine: FACEPASS_ENGINE_VERSION,
      templates,
    }),
  };
}

export async function probeFacepassTableReady(force = false) {
  if (_tableProbeState !== null && !force) return _tableProbeState;
  if (!facepassSupabase) {
    _tableProbeState = false;
    return false;
  }
  try {
    const { error } = await facepassSupabase
      .from('facepass_profiles')
      .select('id')
      .limit(1);

    if (error && (error.code === 'PGRST205' || error.code === '42P01' || error.message?.includes('does not exist'))) {
      _tableProbeState = false;
      return false;
    }
    _tableProbeState = !error;
    return _tableProbeState;
  } catch (_err) {
    _tableProbeState = false;
    return false;
  }
}

export function isDedicatedTableReady() {
  return _tableProbeState === true;
}

function readLocalAttendeeMap() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(LOCAL_ATTENDEE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (_e) {
    return {};
  }
}

function writeLocalAttendeeMap(mapObj) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_ATTENDEE_KEY, JSON.stringify(mapObj));
  } catch (_e) {
    // Ignore quota errors cleanly
  }
}

export async function fetchFacepassProfiles({ subjectType = null, eventId = null } = {}) {
  const tableReady = await probeFacepassTableReady();
  const profileMap = new Map();

  if (tableReady && facepassSupabase) {
    try {
      let q = facepassSupabase.from('facepass_profiles').select('*');
      if (subjectType) q = q.eq('subject_type', subjectType);
      if (eventId && eventId !== 'all') {
        q = q.or(`event_id.eq.${eventId},subject_type.eq.club_member`);
      }
      const { data, error } = await q;
      if (!error && Array.isArray(data)) {
        for (const row of data) {
          const valid = extractValidTemplates({
            engine: row.engine_version || FACEPASS_ENGINE_VERSION,
            templates: row.templates,
          });
          if (valid.length > 0) {
            profileMap.set(`${row.subject_type}:${row.subject_id}`, {
              ...row,
              templates: valid,
            });
          }
        }
      }
    } catch (err) {
      console.warn('[FacepassStore] fetchFacepassProfiles fallback:', err);
    }
  }

  // Merge local attendee fallback (used before sql/facepass_migration.sql is applied)
  if (!subjectType || subjectType === 'event_attendee') {
    const localMap = readLocalAttendeeMap();
    for (const [id, row] of Object.entries(localMap)) {
      const key = `event_attendee:${id}`;
      if (!profileMap.has(key)) {
        const valid = extractValidTemplates({
          engine: row.engine_version || FACEPASS_ENGINE_VERSION,
          templates: row.templates,
        });
        if (valid.length > 0) {
          if (eventId && eventId !== 'all' && row.event_id && row.event_id !== eventId) continue;
          profileMap.set(key, { ...row, subject_type: 'event_attendee', subject_id: id, templates: valid });
        }
      }
    }
  }

  return Array.from(profileMap.values());
}

/**
 * Merges club_members (from NITEK ClubContext) + dedicated facepass_profiles into normalized candidates:
 * [{ subjectType, subjectId, code, fullName, subtitle, isVip, isStaff, templates, rawRecord }]
 */
export async function buildClubFaceCandidates(members = []) {
  const remoteProfiles = await fetchFacepassProfiles({ subjectType: 'club_member' });
  const byId = new Map(remoteProfiles.map((p) => [String(p.subject_id), p]));

  const candidates = [];
  for (const m of members) {
    if (!m || m.status === 'inactive' || isTeacherMember(m)) continue;
    const remote = byId.get(String(m.id));
    const directTemplates = extractValidTemplates(m.face_descriptor);
    const templates = remote?.templates?.length ? remote.templates : directTemplates;
    if (templates.length > 0) {
      candidates.push({
        subjectType: 'club_member',
        subjectId: String(m.id),
        code: m.member_code,
        fullName: m.full_name,
        subtitle: m.class_name || 'Thành viên CLB',
        isVip: false,
        isStaff: true,
        templates,
        rawRecord: m,
      });
    }
  }
  return candidates;
}

export async function buildEventFaceCandidates({ selectedEventId = 'all', members = [] } = {}) {
  const dbClient = mainSupabase || facepassSupabase;
  if (!dbClient) return [];

  let attQuery = dbClient
    .from('attendees')
    .select('id, ticket_code, full_name, company, status, is_vip, event_id, email, phone');
  if (selectedEventId && selectedEventId !== 'all') {
    attQuery = attQuery.eq('event_id', selectedEventId);
  }
  const { data: attendees } = await attQuery;

  const [attendeeProfiles, clubCandidates] = await Promise.all([
    fetchFacepassProfiles({ subjectType: 'event_attendee', eventId: selectedEventId }),
    buildClubFaceCandidates(members),
  ]);

  const attProfileById = new Map(attendeeProfiles.map((p) => [String(p.subject_id), p]));
  const clubProfileByCode = new Map(clubCandidates.map((c) => [String(c.code).toUpperCase(), c]));

  const candidates = [];
  const seenIds = new Set();

  for (const att of attendees || []) {
    const prof = attProfileById.get(String(att.id));
    const clubMatch = clubProfileByCode.get(String(att.ticket_code || '').toUpperCase());
    const templates = prof?.templates?.length ? prof.templates : clubMatch?.templates || [];
    if (templates.length > 0) {
      const key = `event_attendee:${att.id}`;
      seenIds.add(key);
      candidates.push({
        subjectType: 'event_attendee',
        subjectId: String(att.id),
        code: att.ticket_code,
        fullName: att.full_name,
        subtitle: att.company || 'Khách mời sự kiện',
        isVip: Boolean(att.is_vip),
        isStaff: (att.company || '').includes('Staff') || (att.company || '').includes('Ban Tổ Chức'),
        templates,
        rawRecord: att,
      });
    }
  }

  // Also include active CLB members as Staff CLB check-in candidates in Event Scanner
  for (const c of clubCandidates) {
    const codeUpper = String(c.code || '').toUpperCase();
    const alreadyRepresented = candidates.some((x) => String(x.code || '').toUpperCase() === codeUpper);
    if (!alreadyRepresented && !seenIds.has(`club_member:${c.subjectId}`)) {
      candidates.push({
        ...c,
        subtitle: `Staff CLB • ${c.subtitle}`,
        isStaff: true,
      });
    }
  }

  return candidates;
}

export async function saveFacepassProfile({
  subjectType,
  subjectId,
  subjectCode,
  eventId = null,
  fullName,
  classOrCompany = null,
  templates = [],
  avatarData = null,
  existingMemberAvatarUrl = null,
}) {
  const payload = buildDescriptorPayload(templates);
  const tableReady = await probeFacepassTableReady();
  let savedToDedicatedTable = false;

  if (tableReady && facepassSupabase) {
    const upsertRow = {
      subject_type: subjectType,
      subject_id: subjectId,
      subject_code: subjectCode,
      event_id: eventId || null,
      full_name: fullName,
      class_or_company: classOrCompany || null,
      engine_version: FACEPASS_ENGINE_VERSION,
      templates: payload.templates,
      avatar_data: avatarData || null,
      updated_at: payload.updated_at,
    };

    const { error } = await facepassSupabase
      .from('facepass_profiles')
      .upsert(upsertRow, { onConflict: 'subject_type,subject_id' });

    if (!error) {
      savedToDedicatedTable = true;
    } else {
      console.warn('[FacepassStore] facepass_profiles upsert warning:', error.message);
    }
  }

  // Mirror club_member templates into club_members.face_descriptor so NITEK CLB syncs across all devices
  if (subjectType === 'club_member' && (mainSupabase || facepassSupabase)) {
    const client = mainSupabase || facepassSupabase;
    const memberUpdate = {
      face_descriptor: payload,
    };
    if (avatarData && !existingMemberAvatarUrl) {
      memberUpdate.avatar_url = avatarData;
    }
    const { error: memberErr } = await client
      .from('club_members')
      .update(memberUpdate)
      .eq('id', subjectId);

    if (memberErr) {
      return {
        error: memberErr,
        savedToDedicatedTable,
        payload,
      };
    }
  }

  // Persist local fallback copy for event attendees when SQL migration hasn't been run yet
  if (subjectType === 'event_attendee' && !savedToDedicatedTable) {
    const localMap = readLocalAttendeeMap();
    if (payload.templates.length === 0) {
      delete localMap[String(subjectId)];
    } else {
      localMap[String(subjectId)] = {
        subject_type: 'event_attendee',
        subject_id: subjectId,
        subject_code: subjectCode,
        event_id: eventId || null,
        full_name: fullName,
        class_or_company: classOrCompany || null,
        engine_version: FACEPASS_ENGINE_VERSION,
        templates: payload.templates,
        avatar_data: avatarData || null,
        updated_at: payload.updated_at,
      };
    }
    writeLocalAttendeeMap(localMap);
  }

  reloadBridgeTemplates();

  return {
    error: null,
    savedToDedicatedTable,
    payload,
  };
}

export async function deleteFacepassProfile({ subjectType, subjectId, category = null }) {
  const tableReady = await probeFacepassTableReady();
  let remainingTemplates = [];

  if (category) {
    // Partial delete by category ('normal' | 'glasses' | 'mask')
    const profiles = await fetchFacepassProfiles({ subjectType });
    const found = profiles.find((p) => String(p.subject_id) === String(subjectId));
    if (found) {
      remainingTemplates = found.templates.filter((t) => t.category !== category);
    } else if (subjectType === 'club_member' && (mainSupabase || facepassSupabase)) {
      const client = mainSupabase || facepassSupabase;
      const { data } = await client
        .from('club_members')
        .select('face_descriptor')
        .eq('id', subjectId)
        .limit(1);
      if (data?.[0]) {
        remainingTemplates = extractValidTemplates(data[0].face_descriptor).filter(
          (t) => t.category !== category
        );
      }
    }

    if (remainingTemplates.length > 0) {
      const first = found || {};
      return await saveFacepassProfile({
        subjectType,
        subjectId,
        subjectCode: first.subject_code || '',
        eventId: first.event_id || null,
        fullName: first.full_name || '',
        classOrCompany: first.class_or_company || null,
        templates: remainingTemplates,
        avatarData: first.avatar_data || null,
      });
    }
  }

  // Full deletion
  if (tableReady && facepassSupabase) {
    await facepassSupabase
      .from('facepass_profiles')
      .delete()
      .eq('subject_type', subjectType)
      .eq('subject_id', subjectId);
  }

  if (subjectType === 'club_member' && (mainSupabase || facepassSupabase)) {
    const client = mainSupabase || facepassSupabase;
    await client.from('club_members').update({ face_descriptor: null }).eq('id', subjectId);
  }

  if (subjectType === 'event_attendee') {
    const localMap = readLocalAttendeeMap();
    delete localMap[String(subjectId)];
    writeLocalAttendeeMap(localMap);
  }

  reloadBridgeTemplates();

  return { error: null, payload: buildDescriptorPayload([]) };
}

export async function logFacepassAudit({
  contextType,
  targetId = null,
  matchedSubjectId = null,
  matchedCode = null,
  decision,
  cosineDistance = null,
  livenessScore = null,
  spoofReason = null,
  engineMode = 'web_wasm',
}) {
  const tableReady = await probeFacepassTableReady();
  if (!tableReady || !facepassSupabase) return;
  try {
    await facepassSupabase.from('facepass_audit_logs').insert([
      {
        context_type: contextType,
        target_id: targetId || null,
        matched_subject_id: matchedSubjectId || null,
        matched_code: matchedCode || null,
        decision,
        cosine_distance: cosineDistance,
        liveness_score: livenessScore,
        spoof_reason: spoofReason || null,
        engine_mode: engineMode,
      },
    ]);
  } catch (_e) {
    // Non-blocking audit logging
  }
}

export const FACEPASS_MIGRATION_SQL_SNIPPET = `CREATE TABLE IF NOT EXISTS public.facepass_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_type VARCHAR(20) NOT NULL CHECK (subject_type IN ('club_member', 'event_attendee')),
  subject_id UUID NOT NULL,
  subject_code VARCHAR(80) NOT NULL,
  event_id UUID NULL,
  full_name VARCHAR(150) NOT NULL,
  class_or_company VARCHAR(150) NULL,
  engine_version VARCHAR(40) NOT NULL DEFAULT 'facepass_sface_v1',
  templates JSONB NOT NULL DEFAULT '[]'::jsonb,
  avatar_data TEXT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (subject_type, subject_id)
);

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.facepass_profiles TO anon, authenticated, service_role;
ALTER TABLE public.facepass_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "facepass_profiles_select_public" ON public.facepass_profiles;
DROP POLICY IF EXISTS "facepass_profiles_insert_public" ON public.facepass_profiles;
DROP POLICY IF EXISTS "facepass_profiles_update_public" ON public.facepass_profiles;
DROP POLICY IF EXISTS "facepass_profiles_delete_public" ON public.facepass_profiles;
CREATE POLICY "facepass_profiles_select_public" ON public.facepass_profiles FOR SELECT USING (true);
CREATE POLICY "facepass_profiles_insert_public" ON public.facepass_profiles FOR INSERT WITH CHECK (true);
CREATE POLICY "facepass_profiles_update_public" ON public.facepass_profiles FOR UPDATE USING (true);
CREATE POLICY "facepass_profiles_delete_public" ON public.facepass_profiles FOR DELETE USING (true);
NOTIFY pgrst, 'reload schema';`;
