-- Connected Workflows Migration:
-- 1. Real dispatch telemetry for communication_logs
-- 2. Multi-tenant scoping, serial numbers, and QR verification tokens for certificates_issued
-- 3. Teacher substitution / proxy assignment table for approved leaves

-- ============================================================================
-- 1. COMMUNICATION LOGS TELEMETRY
-- ============================================================================
ALTER TABLE public.communication_logs
  ADD COLUMN IF NOT EXISTS school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS subject TEXT,
  ADD COLUMN IF NOT EXISTS template_key TEXT,
  ADD COLUMN IF NOT EXISTS recipient_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delivered_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS failed_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delivery_details JSONB DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_communication_logs_school_created
  ON public.communication_logs (school_id, created_at DESC);

-- ============================================================================
-- 2. DIGITAL QR-VERIFIABLE CERTIFICATES
-- ============================================================================
ALTER TABLE public.certificates_issued
  ADD COLUMN IF NOT EXISTS school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS certificate_number TEXT,
  ADD COLUMN IF NOT EXISTS qr_token TEXT,
  ADD COLUMN IF NOT EXISTS qr_token_revoked_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS academic_year TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS uq_certificates_qr_token
  ON public.certificates_issued (qr_token)
  WHERE qr_token IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_certificates_school_number
  ON public.certificates_issued (school_id, UPPER(TRIM(certificate_number)))
  WHERE certificate_number IS NOT NULL AND TRIM(certificate_number) <> '';

CREATE INDEX IF NOT EXISTS idx_certificates_school_created
  ON public.certificates_issued (school_id, created_at DESC);

-- ============================================================================
-- 3. TEACHER SUBSTITUTIONS (DAILY PROXY PLANNER)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.teacher_substitutions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  substitution_date DATE NOT NULL,
  day_of_week TEXT NOT NULL,
  period_number INTEGER NOT NULL CHECK (period_number >= 1),
  class_level TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT 'A',
  subject TEXT NOT NULL,
  absent_staff_id UUID REFERENCES public.staff(id) ON DELETE CASCADE,
  substitute_staff_id UUID REFERENCES public.staff(id) ON DELETE CASCADE,
  leave_id UUID REFERENCES public.leave_applications(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned', 'completed', 'cancelled')),
  notes TEXT,
  assigned_by UUID,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_teacher_sub_slot_date
  ON public.teacher_substitutions (substitution_date, UPPER(TRIM(class_level)), UPPER(TRIM(section)), period_number)
  WHERE status = 'assigned';

CREATE INDEX IF NOT EXISTS idx_teacher_sub_date_substitute
  ON public.teacher_substitutions (substitution_date, substitute_staff_id)
  WHERE status = 'assigned';

CREATE INDEX IF NOT EXISTS idx_teacher_sub_school_id ON public.teacher_substitutions (school_id);
CREATE INDEX IF NOT EXISTS idx_teacher_sub_absent_staff_id ON public.teacher_substitutions (absent_staff_id);
CREATE INDEX IF NOT EXISTS idx_teacher_sub_substitute_staff_id ON public.teacher_substitutions (substitute_staff_id);
CREATE INDEX IF NOT EXISTS idx_teacher_sub_leave_id ON public.teacher_substitutions (leave_id);

ALTER TABLE public.teacher_substitutions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Backend service_role access" ON public.teacher_substitutions;
CREATE POLICY "Backend service_role access"
  ON public.teacher_substitutions
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
