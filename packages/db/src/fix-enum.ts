/**
 * One-time script to convert old user_role enum values to new ones before drizzle-kit push.
 * Old values: superadmin, accounting, supply, inspection, enduser
 * New values: system_admin, accounting_officer, supply_property_officer, inspection_officer, department_user, etc.
 */

import { config } from "dotenv"
import pg from "pg"

config()

async function main() {
	const databaseUrl = process.env.DATABASE_URL
	if (!databaseUrl) {
		throw new Error("DATABASE_URL environment variable is not set")
	}

	const client = new pg.Client({ connectionString: databaseUrl })
	await client.connect()

	try {
		// Check if old role values exist in the actual column data (columns may already be text type)
		const oldValues = ["superadmin", "accounting", "supply", "inspection", "enduser"]
		const placeholders = oldValues.map((_, i) => `$${i + 1}`).join(", ")

		const { rows } = await client.query<{ table_name: string; count: string }>(
			`SELECT 'approval_workflow_steps' AS table_name, COUNT(*)::text AS count
			   FROM approval_workflow_steps WHERE approver_role::text IN (${placeholders})
			 UNION ALL
			 SELECT 'document_approval_steps', COUNT(*)::text
			   FROM document_approval_steps WHERE approver_role::text IN (${placeholders})
			 UNION ALL
			 SELECT 'users', COUNT(*)::text
			   FROM users WHERE role::text IN (${placeholders})`,
			oldValues
		)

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
			superadmin: "system_admin",
			accounting: "accounting_officer",
			supply: "supply_property_officer",
			inspection: "inspection_officer",
			enduser: "department_user",
		}

		await client.query("BEGIN")
		try {
			for (const [oldVal, newVal] of Object.entries(mapping)) {
				await client.query(
					`UPDATE approval_workflow_steps SET approver_role = $1 WHERE approver_role::text = $2`,
					[newVal, oldVal]
				)
				await client.query(
					`UPDATE document_approval_steps SET approver_role = $1 WHERE approver_role::text = $2`,
					[newVal, oldVal]
				)
				await client.query(`UPDATE users SET role = $1 WHERE role::text = $2`, [newVal, oldVal])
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
