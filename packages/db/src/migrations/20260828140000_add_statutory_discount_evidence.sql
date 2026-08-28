ALTER TABLE "sales_discounts"
  ADD COLUMN IF NOT EXISTS "beneficiary_evidence" text,
  ADD COLUMN IF NOT EXISTS "discount_basis" text;

CREATE INDEX IF NOT EXISTS "sales_discounts_type_created_idx"
  ON "sales_discounts" ("discount_type", "created_at");
