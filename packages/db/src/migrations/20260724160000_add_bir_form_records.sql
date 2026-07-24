CREATE TABLE IF NOT EXISTS "bir_form_records" (
	"id" serial PRIMARY KEY NOT NULL,
	"company_id" text NOT NULL,
	"branch_id" integer,
	"form_type" text NOT NULL,
	"form_version" text NOT NULL,
	"form_number" text NOT NULL,
	"filing_year" integer NOT NULL,
	"period_start" timestamp,
	"period_end" timestamp,
	"taxpayer_tin" text,
	"taxpayer_name" text,
	"status" "report_status" DEFAULT 'draft' NOT NULL,
	"form_data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"template_path" text NOT NULL,
	"output_path" text,
	"created_by_id" text,
	"updated_by_id" text,
	"filed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "bir_form_records_company_id_companies_id_fk"
		FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
		ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "bir_form_records_branch_id_branches_id_fk"
		FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id")
		ON DELETE set null ON UPDATE no action,
	CONSTRAINT "bir_form_records_created_by_id_users_id_fk"
		FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id")
		ON DELETE set null ON UPDATE no action,
	CONSTRAINT "bir_form_records_updated_by_id_users_id_fk"
		FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id")
		ON DELETE set null ON UPDATE no action
);

CREATE UNIQUE INDEX IF NOT EXISTS "bir_form_records_company_number_idx"
	ON "bir_form_records" USING btree ("company_id", "form_number");

CREATE INDEX IF NOT EXISTS "bir_form_records_company_type_year_idx"
	ON "bir_form_records" USING btree ("company_id", "form_type", "filing_year");

CREATE INDEX IF NOT EXISTS "bir_form_records_status_idx"
	ON "bir_form_records" USING btree ("status");
