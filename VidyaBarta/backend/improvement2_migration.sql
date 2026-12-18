-- Improvement 2 Migration: Persist SaaS demo requests and school timetable break configs
-- Run in Supabase SQL Editor or via Supabase MCP apply_migration:

-- 1. Dedicated SaaS Demo / Consultation Inquiries table
CREATE TABLE IF NOT EXISTS public.saas_inquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tracking_number TEXT UNIQUE NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT DEFAULT '',
  email TEXT NOT NULL,
  organization TEXT NOT NULL,
  phone TEXT DEFAULT '',
  message TEXT NOT NULL,
  status TEXT DEFAULT 'New' CHECK (status IN ('New', 'Contacted', 'Scheduled', 'Closed')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.saas_inquiries ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_saas_inquiries_created_at ON public.saas_inquiries(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_saas_inquiries_status ON public.saas_inquiries(status);

-- 2. School-scoped Recess / Tiffin break config JSONB column on site_settings
ALTER TABLE public.site_settings
ADD COLUMN IF NOT EXISTS timetable_break_config JSONB DEFAULT NULL;
