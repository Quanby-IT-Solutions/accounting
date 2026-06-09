/**
 * One-time script to convert old user_role enum values to Quanby roles before drizzle-kit push.
 * Old values: superadmin, accounting, supply, inspection, enduser
 * New values: super_administrator, accountant, branch_manager, auditor, cashier, etc.
 */

import { config } from "dotenv"
import pg from "pg"

config()

const roleTargets = [
	{ tableName: "approval_workflow_steps", columnName: "approver_role" },
	{ tableName: "document_approval_steps", columnName: "approver_role" },
	{ tableName: "users", columnName: "role" },
] as const

type RoleTarget = (typeof roleTargets)[number]

function buildColumnExistsPredicate(targets: readonly RoleTarget[]) {
	return targets
		.map((target, index) => `(table_name = $${index * 2 + 1} AND column_name = $${index * 2 + 2})`)
		.join(" OR ")
}

function buildColumnExistsParams(targets: readonly RoleTarget[]) {
	return targets.flatMap(target => [target.tableName, target.columnName])
}

async function main() {
	const databaseUrl = process.env.DATABASE_URL
	if (!databaseUrl) {
		throw new Error("DATABASE_URL environment variable is not set")
	}

	const client = new pg.Client({ connectionString: databaseUrl })
	await client.connect()

	try {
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
			return
		}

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
			return
		}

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
	} finally {
		await client.end()
	}
}

main().catch(err => {
	console.error("Migration failed:", err)
	process.exit(1)
})
