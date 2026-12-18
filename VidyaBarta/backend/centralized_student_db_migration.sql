-- Centralized 3-Part Student Database Migration
-- Divides canonical student management into 3 synchronized parts linked by student_id:
--   Part 1: public.students (Common Student Identity, Contact & Guardian Profile)
--   Part 2: public.student_academic_records (Class, Section, Roll, Stream, Subjects, Session Status)
--   Part 3: public.student_fee_profiles (Admission/Readmission Flags, Category, Concession, Fee Balances)

-- Part 1 enhancements: optional common profile columns referenced across modules
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS photo_url TEXT,
  ADD COLUMN IF NOT EXISTS guardian_phone TEXT,
  ADD COLUMN IF NOT EXISTS religion TEXT,
  ADD COLUMN IF NOT EXISTS caste TEXT;

-- Part 2: Academic Record Database
CREATE TABLE IF NOT EXISTS public.student_academic_records (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  academic_session TEXT NOT NULL DEFAULT '2026-2027',
  grade TEXT,
  section TEXT,
  roll_number TEXT,
  stream TEXT,
  enrollment_status TEXT NOT NULL DEFAULT 'active',
  mil_subject TEXT,
  elective_subject TEXT,
  selected_subjects JSONB NOT NULL DEFAULT '[]'::jsonb,
  previous_school TEXT,
  attendance_percentage DECIMAL(5, 2),
  remarks TEXT DEFAULT '',
  is_current BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT uq_student_academic_session UNIQUE (student_id, academic_session)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_student_academic_one_current
  ON public.student_academic_records(student_id)
  WHERE is_current = TRUE;

CREATE INDEX IF NOT EXISTS idx_student_academic_student_id
  ON public.student_academic_records(student_id);

CREATE INDEX IF NOT EXISTS idx_student_academic_school_class
  ON public.student_academic_records(school_id, grade, section);

CREATE INDEX IF NOT EXISTS idx_student_academic_school_status
  ON public.student_academic_records(school_id, enrollment_status);

ALTER TABLE public.student_academic_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins have full access to student_academic_records" ON public.student_academic_records;
CREATE POLICY "Admins have full access to student_academic_records"
  ON public.student_academic_records
  FOR ALL
  USING ((select auth.uid()) IN (SELECT user_id FROM public.admins))
  WITH CHECK ((select auth.uid()) IN (SELECT user_id FROM public.admins));

-- Part 3: Fees Related Database
CREATE TABLE IF NOT EXISTS public.student_fee_profiles (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL UNIQUE REFERENCES public.students(id) ON DELETE CASCADE,
  admission_fee_paid BOOLEAN NOT NULL DEFAULT FALSE,
  readmission_deadline DATE,
  readmission_verified BOOLEAN NOT NULL DEFAULT FALSE,
  fee_category TEXT NOT NULL DEFAULT 'Regular',
  concession_percentage DECIMAL(5, 2) NOT NULL DEFAULT 0,
  concession_note TEXT DEFAULT '',
  total_paid DECIMAL(12, 2) NOT NULL DEFAULT 0,
  total_pending DECIMAL(12, 2) NOT NULL DEFAULT 0,
  total_fines_due DECIMAL(12, 2) NOT NULL DEFAULT 0,
  last_payment_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_fee_profiles_school_id
  ON public.student_fee_profiles(school_id);

CREATE INDEX IF NOT EXISTS idx_student_fee_profiles_student_id
  ON public.student_fee_profiles(student_id);

ALTER TABLE public.student_fee_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins have full access to student_fee_profiles" ON public.student_fee_profiles;
CREATE POLICY "Admins have full access to student_fee_profiles"
  ON public.student_fee_profiles
  FOR ALL
  USING ((select auth.uid()) IN (SELECT user_id FROM public.admins))
  WITH CHECK ((select auth.uid()) IN (SELECT user_id FROM public.admins));

-- Backfill all existing students into Part 2 (Academic Record DB)
INSERT INTO public.student_academic_records (
  school_id,
  student_id,
  academic_session,
  grade,
  section,
  roll_number,
  enrollment_status,
  mil_subject,
  elective_subject,
  is_current,
  created_at,
  updated_at
)
SELECT
  s.school_id,
  s.id,
  '2026-2027',
  s.grade,
  s.section,
  s.roll_number,
  COALESCE(NULLIF(TRIM(s.enrollment_status), ''), 'active'),
  s.mil_subject,
  s.elective_subject,
  TRUE,
  COALESCE(s.created_at, NOW()),
  COALESCE(s.updated_at, NOW())
FROM public.students s
ON CONFLICT (student_id, academic_session) DO NOTHING;

-- Backfill all existing students into Part 3 (Fees Related DB)
INSERT INTO public.student_fee_profiles (
  school_id,
  student_id,
  admission_fee_paid,
  readmission_deadline,
  readmission_verified,
  created_at,
  updated_at
)
SELECT
  s.school_id,
  s.id,
  COALESCE(s.admission_fee_paid, FALSE),
  s.readmission_deadline,
  COALESCE(s.readmission_verified, FALSE),
  COALESCE(s.created_at, NOW()),
  COALESCE(s.updated_at, NOW())
FROM public.students s
ON CONFLICT (student_id) DO NOTHING;

-- Unified read-only directory view joining all 3 parts cleanly with security_invoker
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
  GREATEST(s.updated_at, COALESCE(ar.updated_at, s.updated_at), COALESCE(fp.updated_at, s.updated_at)) AS updated_at
FROM public.students s
LEFT JOIN public.student_academic_records ar
  ON ar.student_id = s.id AND ar.is_current = TRUE
LEFT JOIN public.student_fee_profiles fp
  ON fp.student_id = s.id;
