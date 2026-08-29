ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS pos_supplier_name text,
  ADD COLUMN IF NOT EXISTS pos_supplier_tin text,
  ADD COLUMN IF NOT EXISTS pos_supplier_address text,
  ADD COLUMN IF NOT EXISTS pos_supplier_accreditation_no text,
  ADD COLUMN IF NOT EXISTS pos_supplier_accreditation_issued_at timestamp,
  ADD COLUMN IF NOT EXISTS pos_supplier_accreditation_valid_until timestamp;
