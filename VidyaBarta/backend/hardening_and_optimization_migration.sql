-- Comprehensive Database Hardening, Indexing, Security, Summary Triggers, Session Promotion & Audit Migration
-- Target project: VidyaBarta (Supabase PostgreSQL 17)

-- ============================================================================
-- 1. BACKFILL NULL school_id ON STUDENTS & SYNC ACROSS PARTS 1, 2, AND 3
-- ============================================================================
UPDATE public.students
SET school_id = 'b0fbd2ff-17c1-4b04-8a0d-0167cce6020a'::uuid
WHERE school_id IS NULL
  AND admission_id LIKE 'HNS-%'
  AND EXISTS (SELECT 1 FROM public.schools WHERE id = 'b0fbd2ff-17c1-4b04-8a0d-0167cce6020a'::uuid);

UPDATE public.student_academic_records ar
SET school_id = s.school_id
FROM public.students s
WHERE ar.student_id = s.id
  AND ar.school_id IS NULL
  AND s.school_id IS NOT NULL;

UPDATE public.student_fee_profiles fp
SET school_id = s.school_id
FROM public.students s
WHERE fp.student_id = s.id
  AND fp.school_id IS NULL
  AND s.school_id IS NOT NULL;

-- ============================================================================
-- 2. DATA INTEGRITY UNIQUE CONSTRAINTS (SCOPED PARTIAL UNIQUE INDEXES)
-- ============================================================================
CREATE UNIQUE INDEX IF NOT EXISTS uq_students_school_admission_id
  ON public.students (school_id, UPPER(TRIM(admission_id)))
  WHERE admission_id IS NOT NULL AND TRIM(admission_id) <> '';

CREATE UNIQUE INDEX IF NOT EXISTS uq_students_school_pen_number
  ON public.students (school_id, UPPER(TRIM(pen_number)))
  WHERE pen_number IS NOT NULL AND TRIM(pen_number) <> '';

CREATE UNIQUE INDEX IF NOT EXISTS uq_transactions_sbi_reference_id
  ON public.transactions (UPPER(TRIM(sbi_reference_id)))
  WHERE sbi_reference_id IS NOT NULL AND TRIM(sbi_reference_id) <> '';

-- ============================================================================
-- 3. CANONICAL CLASS CODE NORMALIZATION + BACKFILL + TRIGGERS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.normalize_class_code(raw_grade TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  clean TEXT;
  head_part TEXT;
  tail_part TEXT;
  m TEXT[];
  roman_val TEXT;
BEGIN
  IF raw_grade IS NULL OR TRIM(raw_grade) = '' THEN
    RETURN NULL;
  END IF;

  clean := REGEXP_REPLACE(TRIM(raw_grade), '^(Class|Grade|Std|Standard)\s+', '', 'i');
  clean := TRIM(clean);

  -- Strip optional trailing "(A)" section suffix
  IF clean ~ '^(.*?)\s*\(\s*[A-Za-z]{1,2}\s*\)\s*$' THEN
    clean := TRIM(REGEXP_REPLACE(clean, '\s*\(\s*[A-Za-z]{1,2}\s*\)\s*$', ''));
  END IF;

  -- Strip trailing single-letter section ("IV A", "IV-A") except ambiguous standalone Roman ("Class I", etc.)
  IF clean ~ '^(.+?)[\s-]+([A-Za-z])$' THEN
    m := REGEXP_MATCH(clean, '^(.+?)[\s-]+([A-Za-z])$');
    IF m IS NOT NULL AND UPPER(TRIM(m[1])) NOT IN ('KG', 'K.G.', 'CLASS', 'GRADE', 'STD', 'STANDARD') THEN
      clean := TRIM(m[1]);
    END IF;
  END IF;

  clean := UPPER(REGEXP_REPLACE(clean, '\s+', ' ', 'g'));

  -- Pre-primary normalization
  IF clean IN ('PPE-NURSERY', 'NURSERY', 'NUR', 'NUR.') THEN RETURN 'NURSERY'; END IF;
  IF clean IN ('KG-I', 'KG-1', 'KG I', 'KG 1', 'KGI', 'KG1') THEN RETURN 'KG-I'; END IF;
  IF clean IN ('KG-II', 'KG-2', 'KG II', 'KG 2', 'KGII', 'KG2') THEN RETURN 'KG-II'; END IF;
  IF clean IN ('LKG', 'L.K.G', 'L.K.G.') THEN RETURN 'LKG'; END IF;
  IF clean IN ('UKG', 'U.K.G', 'U.K.G.') THEN RETURN 'UKG'; END IF;

  -- Senior Secondary streams e.g. "XI-Science", "11 Science", "XII - Com", "XII Commerce"
  IF clean ~ '^([0-9]{1,2}|XI|XII)[\s-]+(SCIENCE|SCI|ARTS|COMMERCE|COM)$' THEN
    m := REGEXP_MATCH(clean, '^([0-9]{1,2}|XI|XII)[\s-]+(SCIENCE|SCI|ARTS|COMMERCE|COM)$');
    head_part := m[1];
    tail_part := m[2];
    IF head_part = '11' THEN head_part := 'XI'; ELSIF head_part = '12' THEN head_part := 'XII'; END IF;
    IF tail_part = 'SCI' THEN tail_part := 'SCIENCE';
    ELSIF tail_part = 'COMMERCE' THEN tail_part := 'COM';
    END IF;
    RETURN head_part || '-' || tail_part;
  END IF;

  roman_val := CASE clean
    WHEN '1' THEN 'I' WHEN '2' THEN 'II' WHEN '3' THEN 'III' WHEN '4' THEN 'IV'
    WHEN '5' THEN 'V' WHEN '6' THEN 'VI' WHEN '7' THEN 'VII' WHEN '8' THEN 'VIII'
    WHEN '9' THEN 'IX' WHEN '10' THEN 'X' WHEN '11' THEN 'XI' WHEN '12' THEN 'XII'
    ELSE clean
  END;

  RETURN roman_val;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_class_code_trigger()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  new_json JSONB;
BEGIN
  new_json := TO_JSONB(NEW);
  NEW.class_code := public.normalize_class_code(COALESCE(new_json->>'grade', new_json->>'class_level'));
  RETURN NEW;
END;
$$;

ALTER TABLE public.student_academic_records ADD COLUMN IF NOT EXISTS class_code TEXT;
ALTER TABLE public.fee_structures ADD COLUMN IF NOT EXISTS class_code TEXT;
ALTER TABLE public.school_class_configs ADD COLUMN IF NOT EXISTS class_code TEXT;
ALTER TABLE public.exam_timetable ADD COLUMN IF NOT EXISTS class_code TEXT;

UPDATE public.student_academic_records SET class_code = public.normalize_class_code(grade) WHERE grade IS NOT NULL;
UPDATE public.fee_structures SET class_code = public.normalize_class_code(class_level) WHERE class_level IS NOT NULL;
UPDATE public.school_class_configs SET class_code = public.normalize_class_code(class_level) WHERE class_level IS NOT NULL;
UPDATE public.exam_timetable SET class_code = public.normalize_class_code(class_level) WHERE class_level IS NOT NULL;

DROP TRIGGER IF EXISTS trg_academic_records_class_code ON public.student_academic_records;
CREATE TRIGGER trg_academic_records_class_code
  BEFORE INSERT OR UPDATE OF grade ON public.student_academic_records
  FOR EACH ROW EXECUTE FUNCTION public.sync_class_code_trigger();

DROP TRIGGER IF EXISTS trg_fee_structures_class_code ON public.fee_structures;
CREATE TRIGGER trg_fee_structures_class_code
  BEFORE INSERT OR UPDATE OF class_level ON public.fee_structures
  FOR EACH ROW EXECUTE FUNCTION public.sync_class_code_trigger();

DROP TRIGGER IF EXISTS trg_school_class_configs_class_code ON public.school_class_configs;
CREATE TRIGGER trg_school_class_configs_class_code
  BEFORE INSERT OR UPDATE OF class_level ON public.school_class_configs
  FOR EACH ROW EXECUTE FUNCTION public.sync_class_code_trigger();

DROP TRIGGER IF EXISTS trg_exam_timetable_class_code ON public.exam_timetable;
CREATE TRIGGER trg_exam_timetable_class_code
  BEFORE INSERT OR UPDATE OF class_level ON public.exam_timetable
  FOR EACH ROW EXECUTE FUNCTION public.sync_class_code_trigger();

CREATE INDEX IF NOT EXISTS idx_student_academic_school_class_code
  ON public.student_academic_records (school_id, class_code, section)
  WHERE is_current = TRUE;

CREATE INDEX IF NOT EXISTS idx_fee_structures_school_class_code
  ON public.fee_structures (school_id, class_code);

CREATE INDEX IF NOT EXISTS idx_school_class_configs_school_class_code
  ON public.school_class_configs (school_id, class_code);

CREATE INDEX IF NOT EXISTS idx_exam_timetable_school_class_code
  ON public.exam_timetable (exam_id, school_id, class_code);

-- Update centralized view cleanly with class_code included
CREATE OR REPLACE VIEW public.centralized_student_directory
WITH (security_invoker = true) AS
SELECT
  s.id,
  s.school_id,
  s.admission_id,
  s.student_name,
  s.father_name,
  s.mother_name,
  s.guardian_name,
  s.guardian_phone,
  s.contact_number,
  s.email,
  s.aadhar_number,
  s.pen_number,
  s.address,
  s.date_of_birth,
  s.gender,
  s.blood_group,
  s.photo_url,
  s.religion,
  s.caste,
  COALESCE(ar.grade, s.grade) AS grade,
  COALESCE(ar.section, s.section) AS section,
  COALESCE(ar.roll_number, s.roll_number) AS roll_number,
  ar.stream,
  COALESCE(ar.enrollment_status, s.enrollment_status, 'active') AS enrollment_status,
  COALESCE(ar.mil_subject, s.mil_subject) AS mil_subject,
  COALESCE(ar.elective_subject, s.elective_subject) AS elective_subject,
  ar.selected_subjects,
  ar.academic_session,
  ar.previous_school,
  ar.attendance_percentage,
  COALESCE(fp.admission_fee_paid, s.admission_fee_paid, FALSE) AS admission_fee_paid,
  COALESCE(fp.readmission_deadline, s.readmission_deadline) AS readmission_deadline,
  COALESCE(fp.readmission_verified, s.readmission_verified, FALSE) AS readmission_verified,
  COALESCE(fp.fee_category, 'Regular') AS fee_category,
  COALESCE(fp.concession_percentage, 0) AS concession_percentage,
  COALESCE(fp.concession_note, '') AS concession_note,
  COALESCE(fp.total_paid, 0) AS total_paid,
  COALESCE(fp.total_pending, 0) AS total_pending,
  COALESCE(fp.total_fines_due, 0) AS total_fines_due,
  fp.last_payment_at,
  s.created_at,
  GREATEST(s.updated_at, COALESCE(ar.updated_at, s.updated_at), COALESCE(fp.updated_at, s.updated_at)) AS updated_at,
  COALESCE(ar.class_code, public.normalize_class_code(s.grade)) AS class_code
FROM public.students s
LEFT JOIN public.student_academic_records ar
  ON ar.student_id = s.id AND ar.is_current = TRUE
LEFT JOIN public.student_fee_profiles fp
  ON fp.student_id = s.id;

-- ============================================================================
-- 4. COVERING INDEXES FOR ALL 62 UNINDEXED FOREIGN KEYS IN public
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_activity_logs_admin_id ON public.activity_logs (admin_id);
CREATE INDEX IF NOT EXISTS idx_admin_activity_admin_id ON public.admin_activity (admin_id);
CREATE INDEX IF NOT EXISTS idx_admins_school_id ON public.admins (school_id);
CREATE INDEX IF NOT EXISTS idx_admins_user_id ON public.admins (user_id);
CREATE INDEX IF NOT EXISTS idx_admissions_school_id ON public.admissions (school_id);
CREATE INDEX IF NOT EXISTS idx_admit_cards_exam_id ON public.admit_cards (exam_id);
CREATE INDEX IF NOT EXISTS idx_alumni_school_id ON public.alumni (school_id);
CREATE INDEX IF NOT EXISTS idx_announcements_school_id ON public.announcements (school_id);
CREATE INDEX IF NOT EXISTS idx_announcements_staff_id ON public.announcements (staff_id);
CREATE INDEX IF NOT EXISTS idx_assignments_staff_id ON public.assignments (staff_id);
CREATE INDEX IF NOT EXISTS idx_center_of_excellence_school_id ON public.center_of_excellence (school_id);
CREATE INDEX IF NOT EXISTS idx_certificates_issued_student_id ON public.certificates_issued (student_id);
CREATE INDEX IF NOT EXISTS idx_class_assignments_class_teacher_id ON public.class_assignments (class_teacher_id);
CREATE INDEX IF NOT EXISTS idx_class_timetable_staff_id ON public.class_timetable (staff_id);
CREATE INDEX IF NOT EXISTS idx_courses_school_id ON public.courses (school_id);
CREATE INDEX IF NOT EXISTS idx_domain_purchases_school_id ON public.domain_purchases (school_id);
CREATE INDEX IF NOT EXISTS idx_emeritus_school_id ON public.emeritus (school_id);
CREATE INDEX IF NOT EXISTS idx_event_participants_event_id ON public.event_participants (event_id);
CREATE INDEX IF NOT EXISTS idx_events_school_id ON public.events (school_id);
CREATE INDEX IF NOT EXISTS idx_exam_duties_exam_id ON public.exam_duties (exam_id);
CREATE INDEX IF NOT EXISTS idx_exam_duties_examiner_id ON public.exam_duties (examiner_id);
CREATE INDEX IF NOT EXISTS idx_exam_duties_reliever_id ON public.exam_duties (reliever_id);
CREATE INDEX IF NOT EXISTS idx_exam_results_student_id ON public.exam_results (student_id);
CREATE INDEX IF NOT EXISTS idx_exam_timetable_school_id ON public.exam_timetable (school_id);
CREATE INDEX IF NOT EXISTS idx_exams_default_exam_id ON public.exams (default_exam_id);
CREATE INDEX IF NOT EXISTS idx_faculty_school_id ON public.faculty (school_id);
CREATE INDEX IF NOT EXISTS idx_faqs_school_id ON public.faqs (school_id);
CREATE INDEX IF NOT EXISTS idx_fee_records_approved_by ON public.fee_records (approved_by);
CREATE INDEX IF NOT EXISTS idx_fee_records_student_id ON public.fee_records (student_id);
CREATE INDEX IF NOT EXISTS idx_gallery_school_id ON public.gallery (school_id);
CREATE INDEX IF NOT EXISTS idx_highlights_school_id ON public.highlights (school_id);
CREATE INDEX IF NOT EXISTS idx_job_applications_applied_for ON public.job_applications (applied_for);
CREATE INDEX IF NOT EXISTS idx_leave_applications_staff_id ON public.leave_applications (staff_id);
CREATE INDEX IF NOT EXISTS idx_marks_class_teacher_id ON public.marks (class_teacher_id);
CREATE INDEX IF NOT EXISTS idx_marks_exam_id ON public.marks (exam_id);
CREATE INDEX IF NOT EXISTS idx_marks_staff_id ON public.marks (staff_id);
CREATE INDEX IF NOT EXISTS idx_mcq_exams_staff_id ON public.mcq_exams (staff_id);
CREATE INDEX IF NOT EXISTS idx_mcq_questions_exam_id ON public.mcq_questions (exam_id);
CREATE INDEX IF NOT EXISTS idx_messages_school_id ON public.messages (school_id);
CREATE INDEX IF NOT EXISTS idx_notices_school_id ON public.notices (school_id);
CREATE INDEX IF NOT EXISTS idx_question_papers_staff_id ON public.question_papers (staff_id);
CREATE INDEX IF NOT EXISTS idx_result_grievances_exam_id ON public.result_grievances (exam_id);
CREATE INDEX IF NOT EXISTS idx_result_grievances_student_id ON public.result_grievances (student_id);
CREATE INDEX IF NOT EXISTS idx_school_elective_groups_school_id ON public.school_elective_groups (school_id);
CREATE INDEX IF NOT EXISTS idx_school_notifications_platform_announcement_id ON public.school_notifications (platform_announcement_id);
CREATE INDEX IF NOT EXISTS idx_school_subjects_elective_group_id ON public.school_subjects (elective_group_id);
CREATE INDEX IF NOT EXISTS idx_school_subjects_subject_id ON public.school_subjects (subject_id);
CREATE INDEX IF NOT EXISTS idx_schools_package_id ON public.schools (package_id);
CREATE INDEX IF NOT EXISTS idx_site_settings_school_id ON public.site_settings (school_id);
CREATE INDEX IF NOT EXISTS idx_staff_exam_duties_staff_id ON public.staff_exam_duties (staff_id);
CREATE INDEX IF NOT EXISTS idx_stats_school_id ON public.stats (school_id);
CREATE INDEX IF NOT EXISTS idx_student_notifications_announcement_id ON public.student_notifications (announcement_id);
CREATE INDEX IF NOT EXISTS idx_student_notifications_school_id ON public.student_notifications (school_id);
CREATE INDEX IF NOT EXISTS idx_student_reports_staff_id ON public.student_reports (staff_id);
CREATE INDEX IF NOT EXISTS idx_student_subjects_subject_id ON public.student_subjects (subject_id);
CREATE INDEX IF NOT EXISTS idx_subject_marks_exam_result_id ON public.subject_marks (exam_result_id);
CREATE INDEX IF NOT EXISTS idx_subject_marks_subject_id ON public.subject_marks (subject_id);
CREATE INDEX IF NOT EXISTS idx_teachers_user_id ON public.teachers (user_id);
CREATE INDEX IF NOT EXISTS idx_tender_applications_tender_id ON public.tender_applications (tender_id);
CREATE INDEX IF NOT EXISTS idx_transactions_school_id ON public.transactions (school_id);
CREATE INDEX IF NOT EXISTS idx_transactions_student_id ON public.transactions (student_id);
CREATE INDEX IF NOT EXISTS idx_vidyabarta_employee_tasks_employee_id ON public.vidyabarta_employee_tasks (employee_id);

-- ============================================================================
-- 5. STUDENT CHANGE AUDIT LOG TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.student_audit_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  domain TEXT NOT NULL DEFAULT 'general' CHECK (domain IN ('common', 'academic', 'fees', 'promotion', 'general')),
  action TEXT NOT NULL,
  changed_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  old_values JSONB NOT NULL DEFAULT '{}'::jsonb,
  new_values JSONB NOT NULL DEFAULT '{}'::jsonb,
  actor_id TEXT,
  actor_email TEXT,
  actor_role TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_audit_logs_student_created
  ON public.student_audit_logs (student_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_student_audit_logs_school_created
  ON public.student_audit_logs (school_id, created_at DESC);

ALTER TABLE public.student_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins have full access to student_audit_logs" ON public.student_audit_logs;
CREATE POLICY "Admins have full access to student_audit_logs"
  ON public.student_audit_logs
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) IN (SELECT user_id FROM public.admins))
  WITH CHECK ((SELECT auth.uid()) IN (SELECT user_id FROM public.admins));

-- ============================================================================
-- 6. SECURITY HARDENING: MUTABLE search_path, initplan & RLS POLICIES
-- ============================================================================
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.increment_gallery_view(target_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  UPDATE public.gallery
  SET views = COALESCE(views, 0) + 1
  WHERE id = target_id;
END;
$$;

-- Attach handle_updated_at triggers to newly centralized student tables
DROP TRIGGER IF EXISTS update_student_academic_records_updated_at ON public.student_academic_records;
CREATE TRIGGER update_student_academic_records_updated_at
  BEFORE UPDATE ON public.student_academic_records
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS update_student_fee_profiles_updated_at ON public.student_fee_profiles;
CREATE TRIGGER update_student_fee_profiles_updated_at
  BEFORE UPDATE ON public.student_fee_profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS update_student_fines_updated_at ON public.student_fines;
CREATE TRIGGER update_student_fines_updated_at
  BEFORE UPDATE ON public.student_fines
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Fix auth_rls_initplan on public.students and scope authenticated admin policies cleanly
DROP POLICY IF EXISTS "Admins have full access to students" ON public.students;
CREATE POLICY "Admins have full access to students"
  ON public.students
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) IN (SELECT user_id FROM public.admins))
  WITH CHECK ((SELECT auth.uid()) IN (SELECT user_id FROM public.admins));

DROP POLICY IF EXISTS "Admins have full access to student_academic_records" ON public.student_academic_records;
CREATE POLICY "Admins have full access to student_academic_records"
  ON public.student_academic_records
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) IN (SELECT user_id FROM public.admins))
  WITH CHECK ((SELECT auth.uid()) IN (SELECT user_id FROM public.admins));

DROP POLICY IF EXISTS "Admins have full access to student_fee_profiles" ON public.student_fee_profiles;
CREATE POLICY "Admins have full access to student_fee_profiles"
  ON public.student_fee_profiles
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) IN (SELECT user_id FROM public.admins))
  WITH CHECK ((SELECT auth.uid()) IN (SELECT user_id FROM public.admins));

-- Fix multiple_permissive_policies + remove open write access on saas_faqs / saas_features
DROP POLICY IF EXISTS "Allow all access to saas_faqs" ON public.saas_faqs;
DROP POLICY IF EXISTS "Allow public read access to saas_faqs" ON public.saas_faqs;
CREATE POLICY "Allow public read access to saas_faqs"
  ON public.saas_faqs
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Allow all access to saas_features" ON public.saas_features;
DROP POLICY IF EXISTS "Allow public read access to saas_features" ON public.saas_features;
CREATE POLICY "Allow public read access to saas_features"
  ON public.saas_features
  FOR SELECT
  USING (true);

-- Revoke RPC execution of SECURITY DEFINER event trigger function from API roles
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

-- Add explicit service_role policies on RLS-enabled tables that have 0 policies so defaults stay explicit
DO $$
DECLARE
  rec RECORD;
BEGIN
  FOR rec IN
    SELECT t.relname
    FROM pg_class t
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relkind = 'r'
      AND t.relrowsecurity = TRUE
      AND NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = t.oid)
  LOOP
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true);',
      'Backend service_role access',
      rec.relname
    );
  END LOOP;
END;
$$;

-- ============================================================================
-- 7. AUTOMATIC SUMMARY ROLLUP TRIGGERS (ATTENDANCE %, FEE PAID & FINES DUE)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.recompute_student_attendance_pct(p_student_id UUID)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_total INT;
  v_present INT;
  v_pct DECIMAL(5, 2);
BEGIN
  IF p_student_id IS NULL THEN
    RETURN;
  END IF;

  SELECT COUNT(*), COUNT(*) FILTER (WHERE LOWER(status) = 'present')
  INTO v_total, v_present
  FROM public.student_attendance
  WHERE student_id = p_student_id;

  v_pct := CASE WHEN COALESCE(v_total, 0) > 0 THEN ROUND((v_present::numeric / v_total::numeric) * 100, 2) ELSE NULL END;

  UPDATE public.student_academic_records
  SET attendance_percentage = v_pct,
      updated_at = NOW()
  WHERE student_id = p_student_id
    AND is_current = TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_refresh_student_attendance_pct()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_student_id UUID;
BEGIN
  v_student_id := COALESCE(NEW.student_id, OLD.student_id);
  PERFORM public.recompute_student_attendance_pct(v_student_id);
  IF TG_OP = 'UPDATE' AND OLD.student_id IS DISTINCT FROM NEW.student_id THEN
    PERFORM public.recompute_student_attendance_pct(OLD.student_id);
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_student_attendance_rollup ON public.student_attendance;
CREATE TRIGGER trg_student_attendance_rollup
  AFTER INSERT OR UPDATE OR DELETE ON public.student_attendance
  FOR EACH ROW EXECUTE FUNCTION public.trg_refresh_student_attendance_pct();

CREATE OR REPLACE FUNCTION public.recompute_student_fee_summary(p_student_id UUID)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_school_id UUID;
  v_total_paid DECIMAL(12, 2);
  v_last_payment TIMESTAMPTZ;
  v_total_fines DECIMAL(12, 2);
BEGIN
  IF p_student_id IS NULL THEN
    RETURN;
  END IF;

  SELECT school_id INTO v_school_id FROM public.students WHERE id = p_student_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT
    COALESCE(SUM(gross_amount) FILTER (WHERE LOWER(status) IN ('success', 'verified', 'completed', 'paid')), 0),
    MAX(created_at) FILTER (WHERE LOWER(status) IN ('success', 'verified', 'completed', 'paid'))
  INTO v_total_paid, v_last_payment
  FROM public.transactions
  WHERE student_id = p_student_id;

  SELECT COALESCE(SUM(amount) FILTER (WHERE LOWER(status) = 'unpaid'), 0)
  INTO v_total_fines
  FROM public.student_fines
  WHERE student_id = p_student_id;

  INSERT INTO public.student_fee_profiles (
    school_id, student_id, total_paid, total_fines_due, last_payment_at, updated_at
  )
  VALUES (
    v_school_id, p_student_id, COALESCE(v_total_paid, 0), COALESCE(v_total_fines, 0), v_last_payment, NOW()
  )
  ON CONFLICT (student_id) DO UPDATE
  SET total_paid = EXCLUDED.total_paid,
      total_fines_due = EXCLUDED.total_fines_due,
      last_payment_at = COALESCE(EXCLUDED.last_payment_at, public.student_fee_profiles.last_payment_at),
      updated_at = NOW();
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_refresh_student_fee_summary()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_student_id UUID;
BEGIN
  v_student_id := COALESCE(NEW.student_id, OLD.student_id);
  PERFORM public.recompute_student_fee_summary(v_student_id);
  IF TG_OP = 'UPDATE' AND OLD.student_id IS DISTINCT FROM NEW.student_id THEN
    PERFORM public.recompute_student_fee_summary(OLD.student_id);
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_transactions_fee_rollup ON public.transactions;
CREATE TRIGGER trg_transactions_fee_rollup
  AFTER INSERT OR UPDATE OR DELETE ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.trg_refresh_student_fee_summary();

DROP TRIGGER IF EXISTS trg_student_fines_fee_rollup ON public.student_fines;
CREATE TRIGGER trg_student_fines_fee_rollup
  AFTER INSERT OR UPDATE OR DELETE ON public.student_fines
  FOR EACH ROW EXECUTE FUNCTION public.trg_refresh_student_fee_summary();

-- Initial backfill of summary rollups for all existing students
SELECT public.recompute_student_attendance_pct(id) FROM public.students;
SELECT public.recompute_student_fee_summary(id) FROM public.students;

-- ============================================================================
-- 8. ATOMIC ACADEMIC SESSION PROMOTION WORKFLOW
-- ============================================================================
CREATE OR REPLACE FUNCTION public.promote_school_academic_session(
  p_school_id UUID,
  p_from_session TEXT DEFAULT '2026-2027',
  p_to_session TEXT DEFAULT '2027-2028',
  p_reset_readmission BOOLEAN DEFAULT TRUE,
  p_deadline DATE DEFAULT NULL,
  p_reset_roll_numbers BOOLEAN DEFAULT FALSE,
  p_actor_id TEXT DEFAULT NULL,
  p_actor_email TEXT DEFAULT NULL,
  p_actor_role TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  rec RECORD;
  v_code TEXT;
  v_next_grade TEXT;
  v_stream_suf TEXT;
  v_promoted INT := 0;
  v_graduated INT := 0;
  v_skipped INT := 0;
  v_next_roll TEXT;
BEGIN
  IF p_school_id IS NULL THEN
    RAISE EXCEPTION 'p_school_id is required';
  END IF;
  IF TRIM(COALESCE(p_to_session, '')) = '' THEN
    RAISE EXCEPTION 'p_to_session is required';
  END IF;
  IF TRIM(COALESCE(p_from_session, '')) = TRIM(p_to_session) THEN
    RAISE EXCEPTION 'Source and target academic sessions must differ';
  END IF;

  FOR rec IN
    SELECT ar.*, s.grade AS student_grade, s.section AS student_section
    FROM public.student_academic_records ar
    JOIN public.students s ON s.id = ar.student_id
    WHERE ar.school_id = p_school_id
      AND ar.is_current = TRUE
      AND LOWER(COALESCE(ar.enrollment_status, s.enrollment_status, 'active')) = 'active'
      AND (p_from_session IS NULL OR ar.academic_session = p_from_session)
    FOR UPDATE OF ar
  LOOP
    -- Skip if already promoted to target session
    IF EXISTS (
      SELECT 1 FROM public.student_academic_records ex
      WHERE ex.student_id = rec.student_id AND ex.academic_session = p_to_session
    ) THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    v_code := COALESCE(rec.class_code, public.normalize_class_code(COALESCE(rec.grade, rec.student_grade)));

    -- Class XII graduates to Alumni
    IF v_code = 'XII' OR v_code LIKE 'XII-%' THEN
      UPDATE public.student_academic_records
      SET enrollment_status = 'alumni',
          updated_at = NOW()
      WHERE id = rec.id;

      UPDATE public.students
      SET enrollment_status = 'alumni',
          updated_at = NOW()
      WHERE id = rec.student_id;

      INSERT INTO public.student_audit_logs (
        school_id, student_id, domain, action, changed_fields, old_values, new_values,
        actor_id, actor_email, actor_role
      ) VALUES (
        p_school_id, rec.student_id, 'promotion', 'session_graduated',
        '["enrollment_status", "academic_session"]'::jsonb,
        jsonb_build_object('academic_session', rec.academic_session, 'grade', rec.grade, 'enrollment_status', rec.enrollment_status),
        jsonb_build_object('academic_session', rec.academic_session, 'grade', rec.grade, 'enrollment_status', 'alumni'),
        p_actor_id, p_actor_email, p_actor_role
      );

      v_graduated := v_graduated + 1;
      CONTINUE;
    END IF;

    -- Extract stream suffix if promoting XI-SCIENCE / XI-ARTS / XI-COM -> XII-*
    v_stream_suf := '';
    IF v_code LIKE 'XI-%' THEN
      v_stream_suf := '-' || INITCAP(SPLIT_PART(v_code, '-', 2));
    END IF;

    v_next_grade := CASE
      WHEN v_code = 'NURSERY' THEN 'LKG'
      WHEN v_code = 'LKG' THEN 'UKG'
      WHEN v_code = 'UKG' THEN 'I'
      WHEN v_code = 'I' THEN 'II'
      WHEN v_code = 'II' THEN 'III'
      WHEN v_code = 'III' THEN 'IV'
      WHEN v_code = 'IV' THEN 'V'
      WHEN v_code = 'V' THEN 'VI'
      WHEN v_code = 'VI' THEN 'VII'
      WHEN v_code = 'VII' THEN 'VIII'
      WHEN v_code = 'VIII' THEN 'IX'
      WHEN v_code = 'IX' THEN 'X'
      WHEN v_code = 'X' THEN 'XI'
      WHEN v_code = 'XI' THEN 'XII'
      WHEN v_code LIKE 'XI-%' THEN 'XII' || v_stream_suf
      ELSE NULL
    END;

    IF v_next_grade IS NULL THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    v_next_roll := CASE WHEN p_reset_roll_numbers THEN NULL ELSE rec.roll_number END;

    -- Close previous session record
    UPDATE public.student_academic_records
    SET is_current = FALSE,
        updated_at = NOW()
    WHERE id = rec.id;

    -- Insert new current academic session record
    INSERT INTO public.student_academic_records (
      school_id, student_id, academic_session, grade, section, roll_number,
      stream, enrollment_status, mil_subject, elective_subject, selected_subjects,
      previous_school, remarks, is_current, class_code
    ) VALUES (
      rec.school_id, rec.student_id, p_to_session, v_next_grade, rec.section, v_next_roll,
      rec.stream, 'active', rec.mil_subject, rec.elective_subject, COALESCE(rec.selected_subjects, '[]'::jsonb),
      rec.previous_school, '', TRUE, public.normalize_class_code(v_next_grade)
    );

    -- Keep master students mirror aligned
    UPDATE public.students
    SET grade = v_next_grade,
        roll_number = v_next_roll,
        admission_fee_paid = CASE WHEN p_reset_readmission THEN FALSE ELSE admission_fee_paid END,
        readmission_verified = CASE WHEN p_reset_readmission THEN FALSE ELSE readmission_verified END,
        readmission_deadline = CASE WHEN p_reset_readmission THEN p_deadline ELSE readmission_deadline END,
        updated_at = NOW()
    WHERE id = rec.student_id;

    IF p_reset_readmission THEN
      INSERT INTO public.student_fee_profiles (
        school_id, student_id, admission_fee_paid, readmission_verified, readmission_deadline, updated_at
      ) VALUES (
        rec.school_id, rec.student_id, FALSE, FALSE, p_deadline, NOW()
      )
      ON CONFLICT (student_id) DO UPDATE
      SET admission_fee_paid = FALSE,
          readmission_verified = FALSE,
          readmission_deadline = COALESCE(p_deadline, public.student_fee_profiles.readmission_deadline),
          updated_at = NOW();
    END IF;

    INSERT INTO public.student_audit_logs (
      school_id, student_id, domain, action, changed_fields, old_values, new_values,
      actor_id, actor_email, actor_role
    ) VALUES (
      p_school_id, rec.student_id, 'promotion', 'session_promoted',
      '["academic_session", "grade"]'::jsonb,
      jsonb_build_object('academic_session', rec.academic_session, 'grade', rec.grade, 'roll_number', rec.roll_number),
      jsonb_build_object('academic_session', p_to_session, 'grade', v_next_grade, 'roll_number', v_next_roll),
      p_actor_id, p_actor_email, p_actor_role
    );

    v_promoted := v_promoted + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'school_id', p_school_id,
    'from_session', p_from_session,
    'to_session', p_to_session,
    'promoted_count', v_promoted,
    'graduated_count', v_graduated,
    'skipped_count', v_skipped
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.promote_school_academic_session(UUID, TEXT, TEXT, BOOLEAN, DATE, BOOLEAN, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.promote_school_academic_session(UUID, TEXT, TEXT, BOOLEAN, DATE, BOOLEAN, TEXT, TEXT, TEXT) TO service_role;
