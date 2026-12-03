-- Product defaults only. Preserve company configuration and captured invoice identities.
ALTER TABLE public.companies
  ALTER COLUMN software_name SET DEFAULT 'Quanby E-Invoicing';

UPDATE public.system_provider_profile
SET software_name = 'Quanby E-Invoicing', updated_at = now()
WHERE id = 'quanby'
  AND lower(btrim(software_name)) IN (
    'quanby computerized accounting system', 'qaccounting', 'qacctng', 'qacctg'
  );
