-- UDISE+ style Import Module columns for schools & centralized student directory
-- Supports Within-State Import, Outside-State Import, Dropbox Student List, and Tentative Admission List.

ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS state TEXT DEFAULT 'Assam',
  ADD COLUMN IF NOT EXISTS district TEXT,
  ADD COLUMN IF NOT EXISTS block TEXT;

UPDATE public.schools
SET state = 'Assam'
WHERE state IS NULL OR TRIM(state) = '';

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS import_scope TEXT,
  ADD COLUMN IF NOT EXISTS imported_from_school_id UUID,
  ADD COLUMN IF NOT EXISTS imported_from_school_name TEXT,
  ADD COLUMN IF NOT EXISTS imported_from_state TEXT,
  ADD COLUMN IF NOT EXISTS imported_from_udise_code TEXT,
  ADD COLUMN IF NOT EXISTS dropbox_reason TEXT,
  ADD COLUMN IF NOT EXISTS dropbox_marked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS imported_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_students_school_import_scope
  ON public.students (school_id, import_scope, imported_at DESC)
  WHERE import_scope IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_students_dropbox_pen
  ON public.students (enrollment_status, TRIM(pen_number))
  WHERE enrollment_status = 'dropbox' AND pen_number IS NOT NULL AND TRIM(pen_number) <> '';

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
  COALESCE(ar.class_code, public.normalize_class_code(s.grade)) AS class_code,
  s.parent_status,
  s.state_code,
  s.aadhaar_name,
  s.admission_date,
  s.alternate_mobile,
  COALESCE(s.is_cwsn, FALSE) AS is_cwsn,
  COALESCE(s.aadhaar_status, 'Pending') AS aadhaar_status,
  COALESCE(s.apaar_status, 'Pending') AS apaar_status,
  COALESCE(s.name_change_count_school, 0) AS name_change_count_school,
  COALESCE(s.name_change_count_admin, 0) AS name_change_count_admin,
  s.import_scope,
  s.imported_from_school_id,
  s.imported_from_school_name,
  s.imported_from_state,
  s.imported_from_udise_code,
  s.dropbox_reason,
  s.dropbox_marked_at,
  s.imported_at
FROM public.students s
LEFT JOIN public.student_academic_records ar
  ON ar.student_id = s.id AND ar.is_current = TRUE
LEFT JOIN public.student_fee_profiles fp
  ON fp.student_id = s.id;
