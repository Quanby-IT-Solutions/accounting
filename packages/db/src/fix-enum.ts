/**
 * One-time script to convert old user_role enum values to Quanby roles before drizzle-kit push.
 * Old values: superadmin, accounting, supply, inspection, enduser
 * New values: super_administrator, accountant, branch_manager, auditor, cashier, etc.
 */

import { config } from "dotenv"
import pg from "pg"

import { historicalDocumentNumberFunctionSql } from "./historical-schema.js"
import { assertInvoiceRetirementPushReady } from "./invoice-retirement.js"
import { assertLegacyUserTypePushReady } from "./legacy-user-type.js"

config()

const roleTargets = [
	{ tableName: "approval_workflow_steps", columnName: "approver_role" },
	{ tableName: "document_approval_steps", columnName: "approver_role" },
	{ tableName: "users", columnName: "role" },
] as const

type RoleTarget = (typeof roleTargets)[number]

type ColumnTarget = {
	tableName: string
	columnName: string
}

function buildColumnExistsPredicate(targets: readonly RoleTarget[]) {
	return targets
		.map((target, index) => `(table_name = $${index * 2 + 1} AND column_name = $${index * 2 + 2})`)
		.join(" OR ")
}

function buildColumnExistsParams(targets: readonly RoleTarget[]) {
	return targets.flatMap(target => [target.tableName, target.columnName])
}

async function columnExists(client: pg.Client, tableName: string, columnName: string) {
	const result = await client.query<{ exists: boolean }>(
		`SELECT EXISTS (
			SELECT 1
			  FROM information_schema.columns
			 WHERE table_schema = current_schema()
			   AND table_name = $1
			   AND column_name = $2
		) AS exists`,
		[tableName, columnName]
	)

	return result.rows[0]?.exists === true
}

async function tableExists(client: pg.Client, tableName: string) {
	const result = await client.query<{ exists: boolean }>(
		`SELECT EXISTS (
			SELECT 1
			  FROM information_schema.tables
			 WHERE table_schema = current_schema()
			   AND table_name = $1
		) AS exists`,
		[tableName]
	)

	return result.rows[0]?.exists === true
}

async function runIfColumnExists(client: pg.Client, target: ColumnTarget, sql: string) {
	if (await columnExists(client, target.tableName, target.columnName)) {
		await client.query(sql)
	}
}

async function backfillSetupRequiredFields(client: pg.Client) {
	console.log("Backfilling setup data required by stricter schema...")
	await client.query("BEGIN")

	try {
		await runIfColumnExists(
			client,
			{ tableName: "users", columnName: "isAdmin" },
			`UPDATE "users" SET "isAdmin" = true WHERE "isAdmin" IS NULL`
		)

		await runIfColumnExists(
			client,
			{ tableName: "companies", columnName: "rdo_code" },
			`UPDATE "companies" SET "rdo_code" = '000' WHERE NULLIF(trim("rdo_code"), '') IS NULL`
		)
		await runIfColumnExists(
			client,
			{ tableName: "companies", columnName: "bir_certificate_of_registration_no" },
			`UPDATE "companies"
			    SET "bir_certificate_of_registration_no" = 'PENDING-BIR-COR'
			  WHERE NULLIF(trim("bir_certificate_of_registration_no"), '') IS NULL`
		)
		await runIfColumnExists(
			client,
			{ tableName: "companies", columnName: "registered_email" },
			`UPDATE "companies"
			    SET "registered_email" = 'setup@quanby.local'
			  WHERE NULLIF(trim("registered_email"), '') IS NULL`
		)
		await runIfColumnExists(
			client,
			{ tableName: "companies", columnName: "registered_phone" },
			`UPDATE "companies"
			    SET "registered_phone" = '+63 0 0000 0000'
			  WHERE NULLIF(trim("registered_phone"), '') IS NULL`
		)

		await runIfColumnExists(
			client,
			{ tableName: "branches", columnName: "rdo_code" },
			`UPDATE "branches" SET "rdo_code" = '000' WHERE NULLIF(trim("rdo_code"), '') IS NULL`
		)
		await runIfColumnExists(
			client,
			{ tableName: "branches", columnName: "permit_to_use_no" },
			`UPDATE "branches"
			    SET "permit_to_use_no" = 'PENDING-PTU'
			  WHERE NULLIF(trim("permit_to_use_no"), '') IS NULL`
		)

		await runIfColumnExists(
			client,
			{ tableName: "pos_terminals", columnName: "serial_no" },
			`UPDATE "pos_terminals"
			    SET "serial_no" = 'SN-' || "id"::text
			  WHERE NULLIF(trim("serial_no"), '') IS NULL`
		)
		await runIfColumnExists(
			client,
			{ tableName: "pos_terminals", columnName: "model" },
			`UPDATE "pos_terminals"
			    SET "model" = 'Quanby POS Terminal'
			  WHERE NULLIF(trim("model"), '') IS NULL`
		)
		await runIfColumnExists(
			client,
			{ tableName: "pos_terminals", columnName: "permit_to_use_no" },
			`UPDATE "pos_terminals"
			    SET "permit_to_use_no" = 'PENDING-PTU'
			  WHERE NULLIF(trim("permit_to_use_no"), '') IS NULL`
		)
		await runIfColumnExists(
			client,
			{ tableName: "pos_terminals", columnName: "accreditation_no" },
			`UPDATE "pos_terminals"
			    SET "accreditation_no" = 'PENDING-ACCREDITATION'
			  WHERE NULLIF(trim("accreditation_no"), '') IS NULL`
		)

		if (
			(await tableExists(client, "companies")) &&
			(await tableExists(client, "chart_of_accounts")) &&
			(await columnExists(client, "chart_of_accounts", "account_code"))
		) {
			await client.query(`
				INSERT INTO "chart_of_accounts" (
					"company_id",
					"account_code",
					"account_name",
					"account_type",
					"normal_balance",
					"is_posting_account",
					"is_active",
					"created_at",
					"updated_at"
				)
				SELECT
					company_id,
					account_code,
					account_name,
					account_type::account_type,
					normal_balance::account_normal_balance,
					true,
					true,
					now(),
					now()
				FROM (
					SELECT c."id" AS company_id, '1300' AS account_code, 'Inventory' AS account_name, 'asset' AS account_type, 'debit' AS normal_balance FROM "companies" c
					UNION ALL
					SELECT c."id", '2100', 'Output VAT Payable', 'liability', 'credit' FROM "companies" c
					UNION ALL
					SELECT c."id", '4000', 'Sales Revenue', 'income', 'credit' FROM "companies" c
					UNION ALL
					SELECT c."id", '5000', 'Cost of Sales', 'expense', 'debit' FROM "companies" c
				) defaults
				WHERE NOT EXISTS (
					SELECT 1
					FROM "chart_of_accounts" existing
					WHERE existing."company_id" = defaults.company_id
						AND existing."account_code" = defaults.account_code
				)
			`)
		}

		if (
			(await tableExists(client, "tax_configurations")) &&
			(await tableExists(client, "chart_of_accounts"))
		) {
			await client.query(`
				UPDATE "tax_configurations" tax
				SET "output_vat_account_id" = account."id"
				FROM "chart_of_accounts" account
				WHERE tax."output_vat_account_id" IS NULL
					AND account."company_id" = tax."company_id"
					AND account."account_code" = '2100'
			`)

			await client.query(`
				INSERT INTO "tax_configurations" (
					"company_id",
					"code",
					"name",
					"tax_type",
					"rate",
					"output_vat_account_id",
					"is_default",
					"is_active",
					"effective_from",
					"created_at",
					"updated_at"
				)
				SELECT c."id", 'VAT12', 'VAT 12%', 'vatable'::tax_type, '0.1200', account."id", true, true, now(), now(), now()
				FROM "companies" c
				INNER JOIN "chart_of_accounts" account
					ON account."company_id" = c."id" AND account."account_code" = '2100'
				WHERE NOT EXISTS (
					SELECT 1 FROM "tax_configurations" tax WHERE tax."company_id" = c."id"
				)
			`)
		}

		await runIfColumnExists(
			client,
			{ tableName: "products_services", columnName: "barcode" },
			`UPDATE "products_services"
			    SET "barcode" = COALESCE(NULLIF(trim("sku"), ''), 'ITEM-' || "id"::text)
			  WHERE NULLIF(trim("barcode"), '') IS NULL`
		)
		await runIfColumnExists(
			client,
			{ tableName: "products_services", columnName: "description" },
			`UPDATE "products_services"
			    SET "description" = COALESCE(NULLIF(trim("name"), ''), 'Setup item')
			  WHERE NULLIF(trim("description"), '') IS NULL`
		)

		if (
			(await tableExists(client, "products_services")) &&
			(await tableExists(client, "tax_configurations"))
		) {
			await client.query(`
				UPDATE "products_services" product
				SET "tax_config_id" = tax."id"
				FROM "tax_configurations" tax
				WHERE product."tax_config_id" IS NULL
					AND tax."company_id" = product."company_id"
					AND tax."id" = (
						SELECT preferred_tax."id"
						FROM "tax_configurations" preferred_tax
						WHERE preferred_tax."company_id" = product."company_id"
						ORDER BY preferred_tax."is_default" DESC, preferred_tax."id" ASC
						LIMIT 1
					)
			`)
		}

		if (
			(await tableExists(client, "products_services")) &&
			(await tableExists(client, "chart_of_accounts"))
		) {
			await client.query(`
				UPDATE "products_services" product
				SET "sales_account_id" = account."id"
				FROM "chart_of_accounts" account
				WHERE product."sales_account_id" IS NULL
					AND account."company_id" = product."company_id"
					AND account."account_code" = '4000'
			`)
			await client.query(`
				UPDATE "products_services" product
				SET "inventory_account_id" = account."id"
				FROM "chart_of_accounts" account
				WHERE product."inventory_account_id" IS NULL
					AND account."company_id" = product."company_id"
					AND account."account_code" = '1300'
			`)
			await client.query(`
				UPDATE "products_services" product
				SET "cogs_account_id" = account."id"
				FROM "chart_of_accounts" account
				WHERE product."cogs_account_id" IS NULL
					AND account."company_id" = product."company_id"
					AND account."account_code" = '5000'
			`)
		}

		await runIfColumnExists(
			client,
			{ tableName: "customers", columnName: "tin" },
			`UPDATE "customers" SET "tin" = '000-000-000-000' WHERE NULLIF(trim("tin"), '') IS NULL`
		)
		await runIfColumnExists(
			client,
			{ tableName: "customers", columnName: "email" },
			`UPDATE "customers"
			    SET "email" = 'customer-' || "id"::text || '@quanby.local'
			  WHERE NULLIF(trim("email"), '') IS NULL`
		)
		await runIfColumnExists(
			client,
			{ tableName: "customers", columnName: "phone" },
			`UPDATE "customers" SET "phone" = '+63 0 0000 0000' WHERE NULLIF(trim("phone"), '') IS NULL`
		)
		await runIfColumnExists(
			client,
			{ tableName: "customers", columnName: "address" },
			`UPDATE "customers" SET "address" = 'Pending setup address' WHERE NULLIF(trim("address"), '') IS NULL`
		)
		await runIfColumnExists(
			client,
			{ tableName: "receipt_sequences", columnName: "end_no" },
			`UPDATE "receipt_sequences"
			    SET "end_no" = GREATEST(COALESCE("next_no", 1), COALESCE("start_no", 1)) + 999999
			  WHERE "end_no" IS NULL`
		)

		await client.query("COMMIT")
		console.log("✓ Setup data backfill completed.")
	} catch (err) {
		await client.query("ROLLBACK")
		throw err
	}
}

async function main() {
	const databaseUrl = process.env.DATABASE_URL
	if (!databaseUrl) {
		throw new Error("DATABASE_URL environment variable is not set")
	}

	const client = new pg.Client({ connectionString: databaseUrl })
	await client.connect()

	try {
		// An existing DB must retire this column with the guarded command only
		// after older application instances have stopped selecting/writing it.
		await assertLegacyUserTypePushReady(client)
		// Legacy invoice tables are kept on purpose; push excludes them (see
		// schema-push-filters.ts) and this fails closed if any would be managed.
		const { preservedLegacyTables } = await assertInvoiceRetirementPushReady(client)
		if (preservedLegacyTables.length)
			console.log(
				`✓ Preserving ${preservedLegacyTables.length} legacy invoice table(s); schema push will not modify or drop them.`
			)
		// Drizzle creates an expression index using this function. A fresh
		// database needs the immutable helper before the table/index push.
		await client.query(historicalDocumentNumberFunctionSql())
		const availableColumnsResult = await client.query<{
			table_name: string
			column_name: string
		}>(
			`SELECT table_name, column_name
			   FROM information_schema.columns
			  WHERE table_schema = current_schema()
			    AND (${buildColumnExistsPredicate(roleTargets)})`,
			buildColumnExistsParams(roleTargets)
		)

		const availableColumns = new Set(
			availableColumnsResult.rows.map(row => `${row.table_name}.${row.column_name}`)
		)

		const availableTargets = roleTargets.filter(target =>
			availableColumns.has(`${target.tableName}.${target.columnName}`)
		)

		if (availableTargets.length === 0) {
			console.log("✓ No approval/user role columns exist yet — skipping migration.")
		} else {
			// Check if old role values exist in the actual column data (columns may already be text type)
			const oldValues = [
				"superadmin",
				"accounting",
				"supply",
				"inspection",
				"enduser",
				"system_admin",
				"department_user",
				"budget_officer",
				"accounting_officer",
				"treasury_collections_officer",
				"procurement_bac_officer",
				"supply_property_officer",
				"inspection_officer",
				"internal_auditor",
			]

			const rows: Array<{ table_name: string; count: string }> = []
			for (const target of availableTargets) {
				const { rows: countRows } = await client.query<{ count: string }>(
					`SELECT COUNT(*)::text AS count
					   FROM "${target.tableName}"
					  WHERE "${target.columnName}"::text = ANY($1::text[])`,
					[oldValues]
				)

				rows.push({
					table_name: target.tableName,
					count: countRows[0]?.count ?? "0",
				})
			}

			const totalOld = rows.reduce((sum, r) => sum + parseInt(r.count, 10), 0)

			if (totalOld === 0) {
				console.log("✓ No old role values in data — skipping migration.")
			} else {
				for (const r of rows) {
					if (parseInt(r.count, 10) > 0) {
						console.log(`  Found ${r.count} old value(s) in ${r.table_name}`)
					}
				}
				console.log("Running role conversion...")

				// Map old values to new values directly in the data
				const mapping: Record<string, string> = {
					superadmin: "super_administrator",
					accounting: "super_administrator",
					supply: "super_administrator",
					inspection: "super_administrator",
					enduser: "super_administrator",
					system_admin: "super_administrator",
					department_user: "super_administrator",
					budget_officer: "super_administrator",
					accounting_officer: "super_administrator",
					treasury_collections_officer: "super_administrator",
					procurement_bac_officer: "super_administrator",
					supply_property_officer: "super_administrator",
					inspection_officer: "super_administrator",
					internal_auditor: "super_administrator",
				}

				await client.query("BEGIN")
				try {
					for (const [oldVal, newVal] of Object.entries(mapping)) {
						for (const target of availableTargets) {
							await client.query(
								`UPDATE "${target.tableName}"
								    SET "${target.columnName}" = $1
								  WHERE "${target.columnName}"::text = $2`,
								[newVal, oldVal]
							)
						}
					}
					await client.query("COMMIT")
					console.log("✓ Old role values updated successfully.")
				} catch (err) {
					await client.query("ROLLBACK")
					throw err
				}
			}
		}

		await backfillSetupRequiredFields(client)
	} finally {
		await client.end()
	}
}

main().catch(err => {
	console.error("Migration failed:", err)
	process.exit(1)
})
