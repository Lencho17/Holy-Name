-- Suite 2, 3 & 4 Migration:
-- 1. Homework & Study Materials extensions + completion status
-- 2. Student Support / Helpdesk Tickets (UTR / Attendance / Fee / General)
-- 3. Library Books Catalog & Book Issues
-- 4. Transport Routes, Stops & Student Transport Assignments
-- 5. School Expense & Petty Cash Ledger
-- 6. SaaS Plan Quotas & Invoices

-- ============================================================================
-- 1. HOMEWORK, SYLLABUS & STUDY MATERIALS
-- ============================================================================
ALTER TABLE public.assignments
  ADD COLUMN IF NOT EXISTS school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS material_type TEXT DEFAULT 'Homework'
    CHECK (material_type IN ('Homework', 'Study Material', 'Syllabus', 'Worksheet')),
  ADD COLUMN IF NOT EXISTS is_published BOOLEAN DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_assignments_school_class_created
  ON public.assignments (school_id, class_level, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_assignments_staff_id
  ON public.assignments (staff_id);

CREATE TABLE IF NOT EXISTS public.student_homework_status (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed')),
  submission_note TEXT,
  attachment_url TEXT,
  completed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_homework_status_pair
  ON public.student_homework_status (assignment_id, student_id);
CREATE INDEX IF NOT EXISTS idx_student_hw_status_school_id ON public.student_homework_status (school_id);
CREATE INDEX IF NOT EXISTS idx_student_hw_status_student_id ON public.student_homework_status (student_id);

ALTER TABLE public.student_homework_status ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Backend service_role access" ON public.student_homework_status;
CREATE POLICY "Backend service_role access" ON public.student_homework_status
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ============================================================================
-- 2. STUDENT SUPPORT / HELPDESK TICKETS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.student_support_tickets (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  ticket_number TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN (
    'UPI / Payment Dispute',
    'Attendance Correction',
    'Fee / Receipt Query',
    'Profile / Certificate Request',
    'General Support'
  )),
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  reference_code TEXT,
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'In Review', 'Resolved', 'Closed')),
  admin_reply TEXT,
  resolved_by UUID,
  resolved_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_support_ticket_number
  ON public.student_support_tickets (school_id, UPPER(TRIM(ticket_number)));
CREATE INDEX IF NOT EXISTS idx_support_tickets_school_status
  ON public.student_support_tickets (school_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_student_id
  ON public.student_support_tickets (student_id);

ALTER TABLE public.student_support_tickets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Backend service_role access" ON public.student_support_tickets;
CREATE POLICY "Backend service_role access" ON public.student_support_tickets
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ============================================================================
-- 3. LIBRARY BOOKS & BOOK ISSUES (AUTO-FINES READY)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.library_books (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  isbn TEXT,
  title TEXT NOT NULL,
  author TEXT,
  category TEXT DEFAULT 'General',
  shelf_location TEXT,
  total_copies INTEGER NOT NULL DEFAULT 1 CHECK (total_copies >= 0),
  available_copies INTEGER NOT NULL DEFAULT 1 CHECK (available_copies >= 0),
  daily_fine_rate NUMERIC(10, 2) NOT NULL DEFAULT 5.00 CHECK (daily_fine_rate >= 0),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_library_books_school_id ON public.library_books (school_id);

ALTER TABLE public.library_books ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Backend service_role access" ON public.library_books;
CREATE POLICY "Backend service_role access" ON public.library_books
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.library_issues (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  book_id UUID NOT NULL REFERENCES public.library_books(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  issued_by UUID,
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE NOT NULL,
  returned_date DATE,
  status TEXT NOT NULL DEFAULT 'Issued' CHECK (status IN ('Issued', 'Returned', 'Overdue', 'Lost')),
  fine_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (fine_amount >= 0),
  fine_id UUID REFERENCES public.student_fines(id) ON DELETE SET NULL,
  remarks TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_library_issues_school_status ON public.library_issues (school_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_library_issues_book_id ON public.library_issues (book_id);
CREATE INDEX IF NOT EXISTS idx_library_issues_student_id ON public.library_issues (student_id);
CREATE INDEX IF NOT EXISTS idx_library_issues_fine_id ON public.library_issues (fine_id);

ALTER TABLE public.library_issues ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Backend service_role access" ON public.library_issues;
CREATE POLICY "Backend service_role access" ON public.library_issues
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ============================================================================
-- 4. TRANSPORT ROUTES, STOPS & STUDENT ASSIGNMENTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.transport_routes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  route_name TEXT NOT NULL,
  vehicle_number TEXT,
  driver_name TEXT,
  driver_phone TEXT,
  conductor_name TEXT,
  capacity INTEGER DEFAULT 40 CHECK (capacity > 0),
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transport_routes_school_id ON public.transport_routes (school_id);

ALTER TABLE public.transport_routes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Backend service_role access" ON public.transport_routes;
CREATE POLICY "Backend service_role access" ON public.transport_routes
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.transport_stops (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  route_id UUID NOT NULL REFERENCES public.transport_routes(id) ON DELETE CASCADE,
  stop_name TEXT NOT NULL,
  pickup_time TEXT,
  drop_time TEXT,
  monthly_fee NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (monthly_fee >= 0),
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transport_stops_school_id ON public.transport_stops (school_id);
CREATE INDEX IF NOT EXISTS idx_transport_stops_route_id ON public.transport_stops (route_id);

ALTER TABLE public.transport_stops ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Backend service_role access" ON public.transport_stops;
CREATE POLICY "Backend service_role access" ON public.transport_stops
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.student_transport_assignments (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  route_id UUID NOT NULL REFERENCES public.transport_routes(id) ON DELETE CASCADE,
  stop_id UUID NOT NULL REFERENCES public.transport_stops(id) ON DELETE CASCADE,
  monthly_fee NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (monthly_fee >= 0),
  academic_year TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  assigned_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_transport_active
  ON public.student_transport_assignments (student_id)
  WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_student_transport_school_id ON public.student_transport_assignments (school_id);
CREATE INDEX IF NOT EXISTS idx_student_transport_route_id ON public.student_transport_assignments (route_id);
CREATE INDEX IF NOT EXISTS idx_student_transport_stop_id ON public.student_transport_assignments (stop_id);

ALTER TABLE public.student_transport_assignments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Backend service_role access" ON public.student_transport_assignments;
CREATE POLICY "Backend service_role access" ON public.student_transport_assignments
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ============================================================================
-- 5. SCHOOL EXPENSE & PETTY CASH LEDGER
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.school_expenses (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  category TEXT NOT NULL CHECK (category IN (
    'Salaries & Allowances',
    'Utilities & Electricity',
    'Maintenance & Repairs',
    'Stationery & Supplies',
    'Transport & Fuel',
    'Events & Activities',
    'IT & Equipment',
    'Petty Cash',
    'Other'
  )),
  title TEXT NOT NULL,
  vendor_name TEXT,
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  payment_mode TEXT NOT NULL DEFAULT 'Cash' CHECK (payment_mode IN ('Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Card')),
  reference_no TEXT,
  notes TEXT,
  recorded_by UUID,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_school_expenses_school_date
  ON public.school_expenses (school_id, expense_date DESC);

ALTER TABLE public.school_expenses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Backend service_role access" ON public.school_expenses;
CREATE POLICY "Backend service_role access" ON public.school_expenses
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ============================================================================
-- 6. SAAS QUOTAS & INVOICES
-- ============================================================================
ALTER TABLE public.packages
  ADD COLUMN IF NOT EXISTS max_students INTEGER DEFAULT 500,
  ADD COLUMN IF NOT EXISTS max_staff INTEGER DEFAULT 50,
  ADD COLUMN IF NOT EXISTS monthly_price NUMERIC(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS annual_price NUMERIC(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gst_percentage NUMERIC(5, 2) DEFAULT 18.00;

ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS max_students INTEGER,
  ADD COLUMN IF NOT EXISTS max_staff INTEGER,
  ADD COLUMN IF NOT EXISTS subscription_start DATE,
  ADD COLUMN IF NOT EXISTS subscription_end DATE,
  ADD COLUMN IF NOT EXISTS trial_ends_at DATE,
  ADD COLUMN IF NOT EXISTS billing_cycle TEXT DEFAULT 'monthly',
  ADD COLUMN IF NOT EXISTS gst_number TEXT;

CREATE TABLE IF NOT EXISTS public.saas_invoices (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL,
  billing_month TEXT NOT NULL,
  plan_name TEXT,
  subtotal NUMERIC(10, 2) NOT NULL CHECK (subtotal >= 0),
  gst_rate NUMERIC(5, 2) NOT NULL DEFAULT 18.00 CHECK (gst_rate >= 0),
  gst_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (gst_amount >= 0),
  total_amount NUMERIC(10, 2) NOT NULL CHECK (total_amount >= 0),
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Paid', 'Overdue', 'Cancelled')),
  issued_at DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE,
  paid_at TIMESTAMP WITH TIME ZONE,
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_saas_invoices_number ON public.saas_invoices (invoice_number);
CREATE INDEX IF NOT EXISTS idx_saas_invoices_school_id ON public.saas_invoices (school_id, issued_at DESC);

ALTER TABLE public.saas_invoices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Backend service_role access" ON public.saas_invoices;
CREATE POLICY "Backend service_role access" ON public.saas_invoices
  FOR ALL TO service_role USING (true) WITH CHECK (true);
