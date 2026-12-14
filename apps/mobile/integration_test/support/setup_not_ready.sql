-- WSP-3 device test seed. Run ONLY against a running sandbox (FND-2): its
-- harness database container (qe-e2e-<8 hex>), never a configured database.
--
--   docker exec -i <qe-e2e-container> psql -U postgres -d invoicing \
--     -v ON_ERROR_STOP=1 < apps/mobile/integration_test/support/setup_not_ready.sql
--
-- Makes the synthetic North seller not ready to issue, so the readiness view
-- has something to show: the completion marks are cleared, the primary
-- document series are switched off (a missing requirement), and the invoice
-- template is removed (the Invoice Template step needs setup). Synthetic
-- data only; the sandbox is thrown away afterwards.
BEGIN;
UPDATE companies SET setup_completed_at = NULL
  WHERE id = 'b6fe9000-253a-4a80-9fa6-000000000002';
UPDATE setup_checklist SET status = 'pending', completed_at = NULL
  WHERE company_id = 'b6fe9000-253a-4a80-9fa6-000000000002';
UPDATE document_series SET is_active = false
  WHERE company_id = 'b6fe9000-253a-4a80-9fa6-000000000002';
DELETE FROM receipt_templates
  WHERE company_id = 'b6fe9000-253a-4a80-9fa6-000000000002';
DELETE FROM company_onboarding_progress
  WHERE company_id = 'b6fe9000-253a-4a80-9fa6-000000000002';
COMMIT;
