-- Apply 2 Migration: Student Late Fees & Disciplinary Fines table
-- Run in Supabase SQL Editor or via Supabase MCP apply_migration:

CREATE TABLE IF NOT EXISTS public.student_fines (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  student_id UUID REFERENCES public.students(id) ON DELETE CASCADE NOT NULL,
  category TEXT NOT NULL DEFAULT 'Late Fee',
  reason TEXT NOT NULL,
  amount DECIMAL(10, 2) NOT NULL CHECK (amount > 0),
  due_date DATE,
  quarter INT CHECK (quarter IS NULL OR quarter IN (1, 2, 3, 4)),
  status TEXT NOT NULL DEFAULT 'Unpaid' CHECK (status IN ('Unpaid', 'Paid', 'Waived')),
  admin_remarks TEXT DEFAULT '',
  created_by TEXT DEFAULT '',
  paid_at TIMESTAMPTZ,
  waived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.student_fines ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_student_fines_school_status ON public.student_fines(school_id, status);
CREATE INDEX IF NOT EXISTS idx_student_fines_student_id ON public.student_fines(student_id);
CREATE INDEX IF NOT EXISTS idx_student_fines_student_unpaid ON public.student_fines(student_id) WHERE status = 'Unpaid';
