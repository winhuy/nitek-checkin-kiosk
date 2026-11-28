-- ============================================================
-- NITEK CHECKIN × FACEPASS — Biometric Facepass Schema (Idempotent)
-- Chạy script này trong Supabase Dashboard → SQL Editor
-- Lưu ý: Chỉ dành cho hệ thống NITEK Checkin, tách biệt hoàn toàn với Facepass lớp học.
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ────────────────────────────────────────────────────────────
-- 1. TABLE: facepass_profiles (Lưu vector mẫu khuôn mặt 128-D SFace)
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS facepass_profiles (
  id                UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_type      VARCHAR(20)   NOT NULL CHECK (subject_type IN ('club_member', 'event_attendee')),
  subject_id        UUID          NOT NULL,
  subject_code      VARCHAR(80)   NOT NULL,
  event_id          UUID          NULL,
  full_name         VARCHAR(150)  NOT NULL,
  class_or_company  VARCHAR(150)  NULL,
  engine_version    VARCHAR(40)   NOT NULL DEFAULT 'facepass_sface_v1',
  templates         JSONB         NOT NULL DEFAULT '[]'::jsonb,
  avatar_data       TEXT          NULL,
  updated_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  UNIQUE (subject_type, subject_id)
);

CREATE INDEX IF NOT EXISTS idx_facepass_profiles_type_code
  ON facepass_profiles(subject_type, subject_code);

CREATE INDEX IF NOT EXISTS idx_facepass_profiles_event
  ON facepass_profiles(event_id);

-- ────────────────────────────────────────────────────────────
-- 2. TABLE: facepass_audit_logs (Nhật ký xác thực & chặn giả mạo)
-- ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS facepass_audit_logs (
  id                  UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  context_type        VARCHAR(30)   NOT NULL CHECK (context_type IN ('club_session', 'kiosk', 'event_scanner')),
  target_id           UUID          NULL,
  matched_subject_id  UUID          NULL,
  matched_code        VARCHAR(80)   NULL,
  decision            VARCHAR(30)   NOT NULL CHECK (decision IN ('VERIFIED', 'SPOOF_BLOCKED', 'UNKNOWN', 'AMBIGUOUS')),
  cosine_distance     REAL          NULL,
  liveness_score      REAL          NULL,
  spoof_reason        TEXT          NULL,
  engine_mode         VARCHAR(20)   NOT NULL DEFAULT 'web_wasm',
  created_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_facepass_audit_created
  ON facepass_audit_logs(created_at DESC);

-- ────────────────────────────────────────────────────────────
-- 3. ROW LEVEL SECURITY & POLICIES (Khớp chuẩn NITEK public/anon)
-- ────────────────────────────────────────────────────────────
ALTER TABLE facepass_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE facepass_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "facepass_profiles_select_public" ON facepass_profiles;
DROP POLICY IF EXISTS "facepass_profiles_insert_public" ON facepass_profiles;
DROP POLICY IF EXISTS "facepass_profiles_update_public" ON facepass_profiles;
DROP POLICY IF EXISTS "facepass_profiles_delete_public" ON facepass_profiles;

CREATE POLICY "facepass_profiles_select_public" ON facepass_profiles FOR SELECT USING (true);
CREATE POLICY "facepass_profiles_insert_public" ON facepass_profiles FOR INSERT WITH CHECK (true);
CREATE POLICY "facepass_profiles_update_public" ON facepass_profiles FOR UPDATE USING (true);
CREATE POLICY "facepass_profiles_delete_public" ON facepass_profiles FOR DELETE USING (true);

DROP POLICY IF EXISTS "facepass_audit_select_public" ON facepass_audit_logs;
DROP POLICY IF EXISTS "facepass_audit_insert_public" ON facepass_audit_logs;

CREATE POLICY "facepass_audit_select_public" ON facepass_audit_logs FOR SELECT USING (true);
CREATE POLICY "facepass_audit_insert_public" ON facepass_audit_logs FOR INSERT WITH CHECK (true);

-- ────────────────────────────────────────────────────────────
-- 4. REALTIME PUBLICATION
-- ────────────────────────────────────────────────────────────
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE facepass_profiles;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;
