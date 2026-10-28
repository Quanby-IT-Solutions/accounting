-- Rename only known provider-owned product labels. Preserve supplier identity,
-- accreditation details, and existing company software configuration.
UPDATE public.system_provider_profile
SET software_name = 'Quanby Computerized Accounting System', updated_at = now()
WHERE id = 'quanby'
  AND lower(btrim(software_name)) IN (
    'qacctng',
    'qacctg',
    'qaccounting',
    'qacctng pos + accounting',
    'qacctg pos + accounting',
    'qaccounting pos + accounting',
    'quanby pos + accounting'
  );

ALTER TABLE public.companies
  ALTER COLUMN software_name SET DEFAULT 'Quanby Computerized Accounting System';
