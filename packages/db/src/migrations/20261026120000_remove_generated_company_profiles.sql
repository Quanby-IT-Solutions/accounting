-- Preserve full original rows before removing identities fabricated by the retired setup code.
-- No company, user, account, tax configuration or transaction is deleted.
CREATE TABLE IF NOT EXISTS public.company_profile_placeholder_backups (
  company_id text PRIMARY KEY,
  original_profile jsonb NOT NULL,
  cleaned_at timestamp NOT NULL DEFAULT now(),
  reason text NOT NULL DEFAULT 'Retired automatic setup identity'
);
ALTER TABLE public.company_profile_placeholder_backups ENABLE ROW LEVEL SECURITY;

WITH candidates AS MATERIALIZED (
  SELECT c.*, generated.suffix, generated.tin AS generated_tin
  FROM public.companies c
  CROSS JOIN LATERAL (
    SELECT upper(left(regexp_replace(c.created_by_id, '[^a-zA-Z0-9]', '', 'g'), 10)) AS suffix
  ) identity
  CROSS JOIN LATERAL (
    SELECT identity.suffix,
      'TMP-' || lpad((SELECT sum(ascii(substr(identity.suffix, n, 1)))::text
                      FROM generate_series(1, length(identity.suffix)) n), 9, '0')
        || '-' || left(identity.suffix, 4) AS tin
  ) generated
  WHERE c.created_by_id IS NOT NULL
    AND c.legal_name = 'Setup Company ' || generated.suffix
    AND c.trade_name = 'Setup Store ' || generated.suffix
    AND c.bir_certificate_of_registration_no = 'BIR-2303-SETUP-' || generated.suffix
    AND c.ptu_accreditation_no = 'PTU-2026-SETUP-' || generated.suffix
    AND c.tin = generated.tin
    AND c.status = 'draft'
    AND c.business_tax_regime = 'unconfigured'
    AND c.setup_completed_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.setup_checklist s WHERE s.company_id = c.id AND s.status = 'complete')
    AND NOT EXISTS (SELECT 1 FROM public.sales_invoices i WHERE i.company_id = c.id)
    AND NOT EXISTS (
      SELECT 1 FROM public.gl_journal_entries j
      WHERE j.company_id = c.id OR (j.company_id IS NULL AND j.created_by_id = c.created_by_id)
    )
    AND NOT EXISTS (SELECT 1 FROM public.company_profile_placeholder_backups b WHERE b.company_id = c.id)
  FOR UPDATE OF c
), preserved AS (
  INSERT INTO public.company_profile_placeholder_backups (company_id, original_profile)
  SELECT id, to_jsonb(candidates) - 'suffix' - 'generated_tin' FROM candidates
  ON CONFLICT (company_id) DO NOTHING
  RETURNING company_id
)
UPDATE public.companies c SET
  legal_name = '',
  trade_name = '',
  tin = 'PENDING:placeholder-cleanup:' || c.id,
  rdo_code = CASE WHEN c.rdo_code = '043' THEN '' ELSE c.rdo_code END,
  bir_certificate_of_registration_no = '',
  ptu_accreditation_no = '',
  -- Match the exact retired placeholder without retaining a displayable address.
  business_address = CASE
    WHEN encode(sha256(convert_to(c.business_address, 'UTF8')), 'hex') = '2b8ce27a4afa75531a51880193d4c5bd8c0ca3856700f7376d38ca1f6445fa41'
    THEN '' ELSE c.business_address END,
  registered_email = CASE WHEN c.registered_email = 'setup-' || lower(g.suffix) || '@quanbyit.com' THEN '' ELSE c.registered_email END,
  registered_phone = CASE WHEN c.registered_phone = '+63 2 8000 0000' THEN '' ELSE c.registered_phone END,
  logo_alt = CASE WHEN c.logo_alt IN ('Company logo', 'Setup Store ' || g.suffix || ' logo') THEN NULL ELSE c.logo_alt END,
  vat_taxpayer_classification = CASE WHEN c.vat_taxpayer_classification = 'small' THEN '' ELSE c.vat_taxpayer_classification END,
  tax_relief = CASE WHEN c.tax_relief = 'no' THEN '' ELSE c.tax_relief END,
  updated_at = now()
FROM candidates g JOIN preserved p ON p.company_id = g.id
WHERE c.id = g.id;
