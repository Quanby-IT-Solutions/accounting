DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'business_tax_regime') THEN
		CREATE TYPE business_tax_regime AS ENUM ('unconfigured', 'vat', 'non_vat');
	END IF;
END $$;

ALTER TABLE "companies"
	ADD COLUMN IF NOT EXISTS "business_tax_regime" business_tax_regime NOT NULL DEFAULT 'unconfigured';

ALTER TABLE "tax_configurations"
	ADD COLUMN IF NOT EXISTS "bir_payment_tax_type_code" text,
	ADD COLUMN IF NOT EXISTS "bir_payment_atc" text;

-- Manual 0605 forms remain valid without a report link. A finalized return can
-- have one, and only one, generated payment form.
CREATE UNIQUE INDEX IF NOT EXISTS "bir_form_records_linked_0605_report_uidx"
	ON "bir_form_records" ("report_run_id")
	WHERE "form_type" = '0605' AND "report_run_id" IS NOT NULL;
