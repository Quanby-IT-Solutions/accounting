// Load packages/db/.env before the shared client resolves TLS, exactly as
// drizzle.config.ts does (DB_SSL_MODE, DB_SSL_CA[_FILE], dev TLS opt-in).
import "dotenv/config"

import { readFileSync } from "node:fs"
import { sql } from "drizzle-orm"

import { createDBClient } from "./client.js"
import { RETIRED_ACCOUNTING_RECORDS_DDL } from "./invoice-retirement.js"
import { adaptInvoiceTableSql } from "./invoice-schema.js"

// Keep reviewed historical SQL intact while executing its physical identifiers
// against today's schema. This runner remains an explicit operator command.
function compatibleSql(file: URL, encoding: "utf8") {
	return adaptInvoiceTableSql(readFileSync(file, encoding))
}

const db = createDBClient()

// Fresh explicit bootstrap installs evidence guards too; this does not retire
// source tables or archive/backfill records. Application startup never runs it.
await db.execute(sql.raw(RETIRED_ACCOUNTING_RECORDS_DDL))

await db.execute(
	sql.raw(
		compatibleSql(
			new URL("./migrations/20260916110000_company_setup_initialization.sql", import.meta.url),
			"utf8"
		)
	)
)

await db.execute(
	sql.raw(
		compatibleSql(
			new URL("./migrations/20260916123000_accounting_invoice_optional_pos.sql", import.meta.url),
			"utf8"
		)
	)
)

await db.execute(
	sql.raw(
		compatibleSql(
			new URL("./migrations/20261017090000_add_product_inventory_counts.sql", import.meta.url),
			"utf8"
		)
	)
)

await db.execute(
	sql.raw(
		compatibleSql(
			new URL("./migrations/20261023120000_chart_of_accounts_status.sql", import.meta.url),
			"utf8"
		)
	)
)

await db.execute(
	sql.raw(
		compatibleSql(
			new URL("./migrations/20261023140000_suppliers_directory_fields.sql", import.meta.url),
			"utf8"
		)
	)
)

await db.execute(
	sql.raw(
		compatibleSql(
			new URL("./migrations/20261023143000_discount_notes.sql", import.meta.url),
			"utf8"
		)
	)
)

for (const migration of [
	"20260828120000_add_adjustment_documents.sql",
	"20261023130000_tax_configurations_status.sql",
	"20261023133000_customer_status.sql",
	"20261026100000_system_provider_profile.sql",
	"20261026110000_company_onboarding_accountant.sql",
	"20261026120000_remove_generated_company_profiles.sql",
	"20261026130000_company_cor_registration_fields.sql",
	"20261026140000_company_cor_tax_details.sql",
	"20261028100000_invoice_number_digits.sql",
	"20261028110000_system_product_name.sql",
	"20261028120000_invoice_footer_authorizations.sql",
	"20261103130000_transaction_document_archive.sql",
	"20261104010000_add_ap_voucher_payment_proofs.sql",
	"20261105090000_supplier_company_ownership.sql",
	"20261105100000_company_bi_dashboards.sql",
	"20261105110000_non_vat_tax_account_mapping.sql",
	"20261105120000_invoice_tax_snapshots.sql",
	"20261105130000_supplier_tax_documents.sql",
	"20261105140000_historical_transaction_capture.sql",
	"20261106120000_final_withholding_register.sql",
	"20261106160000_company_client_workspaces.sql",
	"20261106160000_quarterly_final_withholding.sql",
	"20261109090000_bir_2307_certificates.sql",
	"20261109140000_purchase_invoice_atc.sql",
	"20261110120000_purchase_invoice_line_atc.sql",
	"20261110150000_trial_balance_annual_ledger.sql",
	"20261111120000_ap_purchase_order_payments.sql",
	"20261112120000_client_workspace_deletion.sql",
	"20261128120000_invoice_beneficiary_identity.sql",
	"20261128123000_invoice_statutory_discount_breakdown.sql",
	"20261128130000_statutory_benefit_classifications.sql",
	"20261128140000_invoice_offline_reference.sql",
	"20261128150000_bir_eis_submissions.sql",
	"20261129100000_chart_of_accounts_contra_asset.sql",
	"20261129110000_chart_of_accounts_contra_equity.sql",
	// Own statement, not inside db.transaction. ADD VALUE must commit before use.
	"20261130120000_add_commercial_invoice_document_type.sql",
	"20261130140000_unapplied_receipts.sql",
	"20261130160000_bir_functional_requirements.sql",
	"20261130180000_transaction_document_repairs.sql",
	// Own statements, not inside db.transaction. ADD VALUE must commit before use.
	"20261130180000_adjustment_series_types.sql",
	"20261130181000_adjustment_serial_series.sql",
	"20261130180000_offline_serial_reconcile.sql",
	"20261130223000_per_branch_sales_invoice_series.sql",
	"20261201100000_product_is_food.sql",
	"20261201120000_bir_technical_checklist.sql",
	"20261203180000_invoicing_product_defaults.sql",
	"20261203223000_invoicing_seed_imports.sql",
	"20261207103000_incident_review.sql",
	"20261207104000_release_log_material_review.sql",
	"20261207105000_company_service_notices.sql",
	"20261207110000_operations_samples.sql",
	"20261209110000_invoice_withholding_allocation.sql",
	"20261209120000_eis_document_identity.sql",
	"20261209130000_invoice_audit_dispatch.sql",
	"20261209140000_operations_report_filings.sql",
	"20261209150000_operations_report_filing_deliveries.sql",
]) {
	await db.execute(
		sql.raw(compatibleSql(new URL(`./migrations/${migration}`, import.meta.url), "utf8"))
	)
}

// Only after role-only code is deployed and every older instance is drained.
// Prefer the targeted retire:user-type command on existing environments.
if (process.env.REMOVE_LEGACY_USER_TYPE === "1") {
	await db.transaction(async tx => {
		await tx.execute(sql`SET LOCAL lock_timeout = '5s'`)
		await tx.execute(sql`SET LOCAL statement_timeout = '30s'`)
		await tx.execute(sql`SELECT set_config('app.retire_legacy_user_type', 'true', true)`)
		await tx.execute(
			sql.raw(
				compatibleSql(
					new URL("./migrations/20261106090000_retire_legacy_user_type.sql", import.meta.url),
					"utf8"
				)
			)
		)
	})
}

// Password expiry has been retired. Clear only records that were created by the
// former expiry policy; an explicit administrator-set must-change flag with no
// expiry date remains available for exceptional cases.
await db.execute(sql`
	ALTER TABLE users
		ALTER COLUMN must_change_password SET DEFAULT false;

	UPDATE users
	SET
		password_expires_at = NULL,
		must_change_password = false,
		updated_at = now()
	WHERE password_expires_at IS NOT NULL;
`)

// Drizzle's schema push does not represent PostgreSQL triggers. Keep the
// append-only audit control idempotent so `db:push` and `db:fresh` both leave
// accreditation evidence protected.
await db.execute(sql`
	CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
	RETURNS trigger
	LANGUAGE plpgsql
	AS $$
	BEGIN
		RAISE EXCEPTION 'audit_logs is append-only; % operations are not permitted', TG_OP
			USING ERRCODE = '55000';
	END;
	$$;
	DROP TRIGGER IF EXISTS audit_logs_prevent_mutation ON audit_logs;
	CREATE TRIGGER audit_logs_prevent_mutation
	BEFORE UPDATE OR DELETE ON audit_logs
	FOR EACH ROW
	EXECUTE FUNCTION prevent_audit_log_mutation();
`)

await db.execute(sql`
	CREATE OR REPLACE FUNCTION create_notification_from_audit_log()
	RETURNS trigger
	LANGUAGE plpgsql
	AS $$
	DECLARE
		notification jsonb;
	BEGIN
		IF NEW.action = 'read' THEN
			RETURN NEW;
		END IF;

		notification := jsonb_build_object(
			'id', 'audit-notif-' || NEW.id::text,
			'title', initcap(replace(NEW.action::text, '_', ' ')) || ': ' || NEW.module,
			'message', NEW.activity,
			'createdAt', to_char(NEW.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
			'audience', 'all',
			'readByRoles', '[]'::jsonb,
			'readByUserIds', '[]'::jsonb,
			'deepLink', '/accounting/audit-trail?event=' || NEW.id::text,
			'context', jsonb_strip_nulls(jsonb_build_object(
				'auditLogId', NEW.id,
				'companyId', NEW.company_id,
				'branchId', NEW.branch_id,
				'module', NEW.module,
				'entityName', NEW.entity_name,
				'entityId', NEW.entity_id,
				'action', NEW.action
			))
		);

		INSERT INTO gam_page_collections (
			module_key, collection_key, payload, created_at, updated_at
		) VALUES (
			'system-notifications', 'items', jsonb_build_array(notification), now(), now()
		)
		ON CONFLICT (module_key, collection_key) DO UPDATE
		SET payload = (
				SELECT COALESCE(jsonb_agg(notification_rows.value ORDER BY notification_rows.ordinality), '[]'::jsonb)
				FROM (
					SELECT value, ordinality
					FROM jsonb_array_elements(
						jsonb_build_array(notification) || COALESCE(gam_page_collections.payload, '[]'::jsonb)
					) WITH ORDINALITY AS notifications(value, ordinality)
					ORDER BY ordinality
					LIMIT 500
				) AS notification_rows
			),
			updated_at = now();

		RETURN NEW;
	END;
	$$;
	DROP TRIGGER IF EXISTS audit_logs_create_notification ON audit_logs;
	CREATE TRIGGER audit_logs_create_notification
	AFTER INSERT ON audit_logs
	FOR EACH ROW
	EXECUTE FUNCTION create_notification_from_audit_log();
`)

await db.execute(sql`
	CREATE OR REPLACE FUNCTION audit_page_collection_mutation()
	RETURNS trigger
	LANGUAGE plpgsql
	AS $$
	DECLARE
		source_row gam_page_collections%ROWTYPE;
		actor_name text;
		actor_company_id text;
		actor_branch_id integer;
		old_summary jsonb;
		new_summary jsonb;
	BEGIN
		source_row := COALESCE(NEW, OLD);
		IF source_row.module_key = 'system-notifications'
			AND source_row.collection_key = 'items' THEN
			RETURN source_row;
		END IF;

		SELECT name, company_id, branch_id
		INTO actor_name, actor_company_id, actor_branch_id
		FROM users
		WHERE id = source_row.updated_by;

		IF source_row.module_key LIKE 'accounting:%' THEN
			IF actor_company_id IS DISTINCT FROM source_row.collection_key THEN
				actor_branch_id := NULL;
			END IF;
			SELECT id INTO actor_company_id FROM companies WHERE id = source_row.collection_key;
		END IF;

		IF TG_OP IN ('UPDATE', 'DELETE') THEN
			old_summary := jsonb_build_object(
				'collectionKey', OLD.collection_key,
				'recordCount', CASE WHEN jsonb_typeof(OLD.payload) = 'array' THEN jsonb_array_length(OLD.payload) ELSE NULL END,
				'payloadType', COALESCE(jsonb_typeof(OLD.payload), 'null')
			);
		END IF;

		IF TG_OP IN ('INSERT', 'UPDATE') THEN
			new_summary := jsonb_build_object(
				'collectionKey', NEW.collection_key,
				'recordCount', CASE WHEN jsonb_typeof(NEW.payload) = 'array' THEN jsonb_array_length(NEW.payload) ELSE NULL END,
				'payloadType', COALESCE(jsonb_typeof(NEW.payload), 'null')
			);
		END IF;

		INSERT INTO audit_logs (
			company_id, branch_id, user_id, user_name, action, module, entity_name,
			entity_id, activity, old_values, new_values, created_at
		) VALUES (
			actor_company_id, actor_branch_id, source_row.updated_by, actor_name,
			CASE TG_OP WHEN 'INSERT' THEN 'create' WHEN 'UPDATE' THEN 'update' ELSE 'delete' END::audit_action,
			source_row.module_key, 'page_collection',
			source_row.module_key || ':' || source_row.collection_key,
			CASE TG_OP WHEN 'INSERT' THEN 'Created' WHEN 'UPDATE' THEN 'Updated' ELSE 'Deleted' END
				|| ' ' || source_row.module_key || '/' || source_row.collection_key || ' page data',
			old_summary, new_summary, now()
		);

		RETURN source_row;
	END;
	$$;
	DROP TRIGGER IF EXISTS gam_page_collections_audit_mutation ON gam_page_collections;
	CREATE TRIGGER gam_page_collections_audit_mutation
	AFTER INSERT OR UPDATE OR DELETE ON gam_page_collections
	FOR EACH ROW
	EXECUTE FUNCTION audit_page_collection_mutation();
`)

console.log("✓ Audit log append-only and automatic notification controls applied.")
