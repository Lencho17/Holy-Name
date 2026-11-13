-- Migration: Add UPI and Bank Reconciliation fields to transactions and school_bank_details

-- 1. Enhance school_bank_details with UPI ID and Bank Name
ALTER TABLE school_bank_details
ADD COLUMN IF NOT EXISTS upi_id TEXT,
ADD COLUMN IF NOT EXISTS bank_name TEXT,
ADD COLUMN IF NOT EXISTS qr_code_url TEXT;

-- 2. Enhance transactions table with transaction ID, UTR, and reconciliation audit fields
ALTER TABLE transactions
ADD COLUMN IF NOT EXISTS transaction_id TEXT,
ADD COLUMN IF NOT EXISTS utr_number TEXT,
ADD COLUMN IF NOT EXISTS payment_date DATE,
ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS verification_method TEXT,
ADD COLUMN IF NOT EXISTS bank_statement_ref TEXT,
ADD COLUMN IF NOT EXISTS admin_remarks TEXT;

-- 3. Create indices for fast lookup
CREATE INDEX IF NOT EXISTS idx_transactions_sbi_ref ON transactions(sbi_reference_id);
CREATE INDEX IF NOT EXISTS idx_transactions_order_id ON transactions(order_id);
CREATE INDEX IF NOT EXISTS idx_transactions_status ON transactions(status);

