-- 2307 certificates share the company-scoped BIR document store. Income and
-- business-tax amounts stay in their reviewed certificate snapshot; no ledger
-- amounts or tax configurations are changed by this migration.
BEGIN;

CREATE INDEX IF NOT EXISTS bir_2307_direction_period_idx
ON bir_form_records (company_id, (form_data->>'direction'), filing_year, period_start)
WHERE form_type = '2307' AND form_data->>'cwtVersion' = '1';

-- An optional counterparty reference can identify several certificates for the
-- same quarter. Blank draft references remain allowed, and voided certificates
-- do not prevent a corrected document with the same external reference.
CREATE UNIQUE INDEX IF NOT EXISTS bir_2307_reference_identity_idx
ON bir_form_records (
  company_id,
  (form_data->>'direction'),
  (regexp_replace(form_data->>'payeeTin', '[^0-9]', '', 'g')),
  (regexp_replace(form_data->>'payorTin', '[^0-9]', '', 'g')),
  (upper(trim(form_data->>'certificateReference'))),
  period_start,
  period_end
)
WHERE form_type = '2307' AND form_data->>'cwtVersion' = '1'
  AND status <> 'voided' AND trim(COALESCE(form_data->>'certificateReference', '')) <> '';

COMMIT;
