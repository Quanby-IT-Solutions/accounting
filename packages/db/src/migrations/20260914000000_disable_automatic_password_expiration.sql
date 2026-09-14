-- Password expiry is no longer enforced. Existing accounts created under the
-- prior policy keep their credentials and history, but no longer receive an
-- automatic forced-change prompt. Explicit administrator-set flags without an
-- expiry date are left untouched.
ALTER TABLE "users"
  ALTER COLUMN "must_change_password" SET DEFAULT false;

UPDATE "users"
SET
  "password_expires_at" = NULL,
  "must_change_password" = false,
  "updated_at" = now()
WHERE "password_expires_at" IS NOT NULL;
