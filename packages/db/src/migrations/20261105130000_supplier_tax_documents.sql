-- Optional supplier tax details and BIR registration document metadata.
-- Existing directory records remain valid and retain their saved values.
ALTER TABLE "suppliers"
  ADD COLUMN IF NOT EXISTS "taxpayer_classification" text,
  ADD COLUMN IF NOT EXISTS "vat_registration" text,
  ADD COLUMN IF NOT EXISTS "atc" text,
  ADD COLUMN IF NOT EXISTS "tax_type_code" text,
  ADD COLUMN IF NOT EXISTS "bir_2303_key" text,
  ADD COLUMN IF NOT EXISTS "bir_2303_file_name" text,
  ADD COLUMN IF NOT EXISTS "bir_2303_mime_type" text;
