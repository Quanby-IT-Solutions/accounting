-- Keep certificate facts optional and preserve existing company profiles without guesses.
ALTER TABLE companies
    ADD COLUMN IF NOT EXISTS taxpayer_type text,
    ADD COLUMN IF NOT EXISTS psic_code text,
    ADD COLUMN IF NOT EXISTS business_registration_category text,
    ADD COLUMN IF NOT EXISTS business_registration_date date,
    ADD COLUMN IF NOT EXISTS registered_tax_types jsonb NOT NULL DEFAULT '[]'::jsonb;
