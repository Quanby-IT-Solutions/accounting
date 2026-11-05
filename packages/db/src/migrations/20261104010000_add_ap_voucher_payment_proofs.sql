-- Optional supporting documents for AP payments. Existing vouchers and amounts remain unchanged.
BEGIN;
ALTER TABLE public.ap_vouchers
  ADD COLUMN IF NOT EXISTS proof_attachment_key text,
  ADD COLUMN IF NOT EXISTS proof_attachment_file_name text,
  ADD COLUMN IF NOT EXISTS proof_attachment_mime_type text,
  ADD COLUMN IF NOT EXISTS proof_attachment_size integer;

DO $guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'ap_vouchers_proof_attachment_size_check'
      AND conrelid = 'public.ap_vouchers'::regclass
  ) THEN
    ALTER TABLE public.ap_vouchers
      ADD CONSTRAINT ap_vouchers_proof_attachment_size_check
      CHECK (proof_attachment_size IS NULL OR proof_attachment_size BETWEEN 1 AND 5242880);
  END IF;
END;
$guard$;
COMMIT;
