-- Give the supplier directory the same company boundary as its purchasing records.
BEGIN;

ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS company_id text;

DO $guard$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint constraint_record
    JOIN pg_attribute owner_column
      ON owner_column.attrelid = constraint_record.conrelid
      AND owner_column.attnum = ANY(constraint_record.conkey)
    JOIN pg_attribute referenced_column
      ON referenced_column.attrelid = constraint_record.confrelid
      AND referenced_column.attnum = ANY(constraint_record.confkey)
    WHERE constraint_record.contype = 'f'
      AND constraint_record.conrelid = 'public.suppliers'::regclass
      AND constraint_record.confrelid = 'public.companies'::regclass
      AND cardinality(constraint_record.conkey) = 1
      AND owner_column.attname = 'company_id'
      AND referenced_column.attname = 'id'
  ) THEN
    ALTER TABLE public.suppliers
      ADD CONSTRAINT suppliers_company_id_companies_id_fk
      FOREIGN KEY (company_id) REFERENCES public.companies(id) ON DELETE CASCADE;
  END IF;
END;
$guard$;

CREATE INDEX IF NOT EXISTS suppliers_company_name_idx ON public.suppliers(company_id, name);

-- Use ownership recorded on actual documents, never the caller's role or company.
-- These exact seed identities also have explicit provenance in seed.ts, including
-- suppliers which have not yet been used on a purchasing document.
WITH seeded_suppliers(supplier_no, name, tin) AS (
  VALUES
    ('SUP-001', 'Quanby Office Supplies Partner', '123-456-789-000'),
    ('SUP-002', 'Quanby Legal Services Partner', '987-654-321-000'),
    ('SUP-003', 'Makati Business Systems Corporation', '456-789-123-000'),
    ('SUP-004', 'Pacific Office and Janitorial Supplies', '321-654-987-000'),
    ('SUP-005', 'Northstar IT Equipment Trading', '654-321-789-000'),
    ('SUP-006', 'Brightline Printing and Publishing', '789-123-456-000'),
    ('SUP-007', 'Cedar Facilities and Maintenance Services', '147-258-369-000')
), ownership_evidence AS (
  SELECT supplier_id, company_id FROM public.ap_purchase_orders
  WHERE supplier_id IS NOT NULL AND company_id IS NOT NULL
  UNION
  SELECT supplier_id, company_id FROM public.ap_supplier_invoices
  WHERE supplier_id IS NOT NULL AND company_id IS NOT NULL
  UNION
  SELECT supplier_id, company_id FROM public.gl_journal_entries
  WHERE supplier_id IS NOT NULL AND company_id IS NOT NULL
  UNION
  SELECT supplier.id, company.id
  FROM public.suppliers supplier
  JOIN seeded_suppliers seeded
    ON supplier.supplier_no = seeded.supplier_no
    AND supplier.name = seeded.name
    AND supplier.tin = seeded.tin
  JOIN public.companies company ON company.id = 'quanby-company-demo'
), resolved_owners AS (
  SELECT supplier_id, min(company_id) AS company_id
  FROM ownership_evidence
  GROUP BY supplier_id
  HAVING count(DISTINCT company_id) = 1
)
UPDATE public.suppliers supplier
SET company_id = owner.company_id
FROM resolved_owners owner
WHERE supplier.id = owner.supplier_id AND supplier.company_id IS NULL;

-- Unknown or conflicting ownership remains quarantined from company directories.
COMMIT;
