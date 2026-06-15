CREATE TABLE IF NOT EXISTS "receipt_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"company_id" text NOT NULL,
	"brand_name" text DEFAULT 'Quanby' NOT NULL,
	"brand_subtitle" text DEFAULT 'POS + Accounting' NOT NULL,
	"document_title" text DEFAULT 'Official Receipt' NOT NULL,
	"accent_color" text DEFAULT '#1da1f2' NOT NULL,
	"footer_html" text DEFAULT '<p>This receipt is system-generated and recorded in the accounting ledger. Keep this copy for audit and BIR compliance.</p>' NOT NULL,
	"show_vat_breakdown" boolean DEFAULT true NOT NULL,
	"show_draft_badge" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "receipt_templates_company_id_companies_id_fk"
		FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE cascade
);

CREATE UNIQUE INDEX IF NOT EXISTS "receipt_templates_company_idx"
	ON "receipt_templates" ("company_id");
