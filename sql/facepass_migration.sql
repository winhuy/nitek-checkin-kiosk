-- ============================================================
-- NITEK CHECKIN × FACEPASS — Biometric Facepass Schema (Idempotent)
-- Chạy TOÀN BỘ script này trong Supabase Dashboard -> SQL Editor (New Query trắng, không bôi đen dòng lẻ)
-- Lưu ý: Chỉ dành cho hệ thống NITEK Checkin, tách biệt hoàn toàn với Facepass lớp học.
-- ============================================================

-- 1. TABLE: public.facepass_profiles (Lưu vector mẫu khuôn mặt 128-D SFace)
CREATE TABLE IF NOT EXISTS public.facepass_profiles (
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
  ON public.facepass_profiles(subject_type, subject_code);

CREATE INDEX IF NOT EXISTS idx_facepass_profiles_event
  ON public.facepass_profiles(event_id);

-- 2. TABLE: public.facepass_audit_logs (Nhật ký xác thực & chặn giả mạo)
CREATE TABLE IF NOT EXISTS public.facepass_audit_logs (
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
  ON public.facepass_audit_logs(created_at DESC);

-- 3. TABLE: public.system_settings (Cài đặt giao diện mặc định nếu chưa có)
CREATE TABLE IF NOT EXISTS public.system_settings (
  key         VARCHAR(100)  PRIMARY KEY,
  value       TEXT          NOT NULL,
  updated_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

INSERT INTO public.system_settings (key, value, updated_at)
VALUES
  ('default_landing_view', 'auto', NOW()),
  ('web_operation_mode', 'basic', NOW())
ON CONFLICT (key) DO NOTHING;

-- 4. GRANTS & ROW LEVEL SECURITY (Khớp chuẩn NITEK public/anon)
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.facepass_profiles, public.facepass_audit_logs, public.system_settings TO anon, authenticated, service_role;

ALTER TABLE public.facepass_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facepass_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "facepass_profiles_select_public" ON public.facepass_profiles;
DROP POLICY IF EXISTS "facepass_profiles_insert_public" ON public.facepass_profiles;
DROP POLICY IF EXISTS "facepass_profiles_update_public" ON public.facepass_profiles;
DROP POLICY IF EXISTS "facepass_profiles_delete_public" ON public.facepass_profiles;

CREATE POLICY "facepass_profiles_select_public" ON public.facepass_profiles FOR SELECT USING (true);
CREATE POLICY "facepass_profiles_insert_public" ON public.facepass_profiles FOR INSERT WITH CHECK (true);
CREATE POLICY "facepass_profiles_update_public" ON public.facepass_profiles FOR UPDATE USING (true);
CREATE POLICY "facepass_profiles_delete_public" ON public.facepass_profiles FOR DELETE USING (true);

DROP POLICY IF EXISTS "facepass_audit_select_public" ON public.facepass_audit_logs;
DROP POLICY IF EXISTS "facepass_audit_insert_public" ON public.facepass_audit_logs;

CREATE POLICY "facepass_audit_select_public" ON public.facepass_audit_logs FOR SELECT USING (true);
CREATE POLICY "facepass_audit_insert_public" ON public.facepass_audit_logs FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon select system_settings" ON public.system_settings;
DROP POLICY IF EXISTS "Allow anon all system_settings" ON public.system_settings;
CREATE POLICY "Allow anon select system_settings" ON public.system_settings FOR SELECT USING (true);
CREATE POLICY "Allow anon all system_settings" ON public.system_settings FOR ALL USING (true) WITH CHECK (true);

-- 5. REALTIME & SCHEMA CACHE RELOAD
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.facepass_profiles;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.system_settings;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

NOTIFY pgrst, 'reload schema';
