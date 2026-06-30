ALTER TABLE "setup_checklist"
	ADD COLUMN IF NOT EXISTS "document_series_completed" boolean NOT NULL DEFAULT false,
	ADD COLUMN IF NOT EXISTS "opening_trial_balance_completed" boolean NOT NULL DEFAULT false;

UPDATE "setup_checklist" checklist
SET
	"document_series_completed" = true,
	"opening_trial_balance_completed" = true,
	"updated_at" = now()
WHERE checklist.status = 'complete'
	AND EXISTS (
		SELECT 1
		FROM "document_series" ds
		WHERE ds.company_id = checklist.company_id
			AND ds.is_active = true
			AND ds.status = 'active'
			AND ds.is_primary = true
			AND ds.next_no <= ds.end_no
	)
	AND EXISTS (
		SELECT 1
		FROM "gl_journal_entries" je
		JOIN "gl_journal_entry_lines" line ON line.entry_id = je.id
		LEFT JOIN "users" opening_actor ON opening_actor.id = je.created_by_id
		WHERE (
				opening_actor.company_id = checklist.company_id
				OR je.created_by_id IS NULL
			)
			AND je.reference_no = 'JE-2026-0000'
			AND je.status = 'Posted'
		GROUP BY je.id
		HAVING
			ABS(
				COALESCE(SUM(line.debit_amount::numeric), 0)
				- COALESCE(SUM(line.credit_amount::numeric), 0)
			) < 0.01
			AND COALESCE(SUM(line.debit_amount::numeric), 0) > 0
	);
