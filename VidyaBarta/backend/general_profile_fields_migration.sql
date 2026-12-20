-- Extend Common Student DB (Part 1) with UDISE+ General Profile 4.1.1 - 4.1.11 fields
-- and expose them in centralized_student_directory view.

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS parent_status TEXT,
  ADD COLUMN IF NOT EXISTS state_code TEXT,
  ADD COLUMN IF NOT EXISTS aadhaar_name TEXT,
  ADD COLUMN IF NOT EXISTS admission_date DATE,
  ADD COLUMN IF NOT EXISTS alternate_mobile TEXT,
  ADD COLUMN IF NOT EXISTS is_cwsn BOOLEAN DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_students_school_aadhar_number
  ON public.students (school_id, TRIM(aadhar_number))
  WHERE aadhar_number IS NOT NULL AND TRIM(aadhar_number) <> '';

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
  COALESCE(s.is_cwsn, FALSE) AS is_cwsn
FROM public.students s
LEFT JOIN public.student_academic_records ar
  ON ar.student_id = s.id AND ar.is_current = TRUE
LEFT JOIN public.student_fee_profiles fp
  ON fp.student_id = s.id;
