CREATE TABLE IF NOT EXISTS "e_journal_export_manifests" (
  "id" serial PRIMARY KEY,
  "company_id" text NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "branch_id" integer REFERENCES "branches"("id") ON DELETE SET NULL,
  "terminal_id" integer REFERENCES "pos_terminals"("id") ON DELETE SET NULL,
  "period_start" timestamp NOT NULL,
  "period_end" timestamp NOT NULL,
  "layout_version" text NOT NULL DEFAULT 'EJOURNAL-TXT-1.0-DRAFT',
  "filters" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "source_count" integer NOT NULL DEFAULT 0,
  "journal_line_count" integer NOT NULL DEFAULT 0,
  "checksum" text NOT NULL,
  "file_name" text NOT NULL,
  "generated_by_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "generated_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "e_journal_manifest_company_period_idx"
  ON "e_journal_export_manifests" ("company_id", "period_start", "period_end");
CREATE INDEX IF NOT EXISTS "e_journal_manifest_company_checksum_idx"
  ON "e_journal_export_manifests" ("company_id", "checksum");
