// OFF-6 device test seed. Run ONLY against a running sandbox (FND-2): its
// harness database (container qe-e2e-<8 hex>), never a configured database.
//
//   node apps/mobile/integration_test/support/offline_reconciliation_seed.mjs
//
// Adds one synced offline invoice with its adjustment notice in branch
// staff's branch and one in another branch (SQL, sandbox database only: the
// rows stand for drafts already synced). Prints the dart-defines for
// offline_reconciliation_test.
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join, resolve } from "node:path"

const root = resolve(import.meta.dirname, "../../../..")
const credentials = JSON.parse(
	readFileSync(join(root, "packages/e2e-web/.auth/sandbox-accounts.json"), "utf8")
)
const account = role => credentials.accounts.find(item => item.role === role)

const container = execFileSync("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8" })
	.split("\n")
	.find(name => /^qe-e2e-[0-9a-f]{8}$/.test(name))
if (!container) throw new Error("No running sandbox database container (qe-e2e-*)")
const sql = statement =>
	execFileSync(
		"docker",
		["exec", container, "psql", "-U", "postgres", "-d", "invoicing", "-tAc", statement],
		{ encoding: "utf8" }
	)
		.trim()
		.split("\n")[0]

const staff = account("branch-staff")
const company = sql(`SELECT company_id FROM users WHERE email = '${staff.email}'`)
const staffBranch = Number(sql(`SELECT branch_id FROM users WHERE email = '${staff.email}'`))
const otherBranch = Number(
	sql(
		`SELECT id FROM branches WHERE company_id = '${company}' AND id <> ${staffBranch} AND is_active ORDER BY id LIMIT 1`
	)
)
const tag = Date.now().toString(36).toUpperCase()

function offline(branchId, key) {
	const id = Number(
		sql(`INSERT INTO sales_invoice (company_id, branch_id, receipt_no, transaction_no, invoice_no,
		   status, transaction_date, gross_amount, net_amount, offline_idempotency_key,
		   offline_provisional_number, final_number, client_device_id, server_received_at,
		   offline_device_created_at)
		 VALUES ('${company}', ${branchId}, 'R-${key}', 'OFFLINE-${key}', 'INV-${key}', 'draft', now(),
		   '112.00', '112.00', '${key}', 'OFF-${key}', 'FN-${key}', 'device-off6', now(),
		   now() - interval '1 hour') RETURNING id`)
	)
	const notice = Number(
		sql(`INSERT INTO offline_sync_adjustment_notices (company_id, document_no, sales_invoice_id,
		   idempotency_key, provisional_number, final_number, offline_created_at, synced_at, reason,
		   device_id, outcome)
		 VALUES ('${company}', 'OSAN-${key}', ${id}, '${key}', 'OFF-${key}', 'FN-${key}',
		   now() - interval '1 hour', now(), 'Server assigned the final serial', 'device-off6',
		   'renumbered') RETURNING id`)
	)
	return { id, notice }
}

const own = offline(staffBranch, `OWN${tag}`)
const other = offline(otherBranch, `OTH${tag}`)
console.log(
	[
		`--dart-define=OFF6_OWN_FINAL=FN-OWN${tag}`,
		`--dart-define=OFF6_OTHER_FINAL=FN-OTH${tag}`,
		`--dart-define=OFF6_OWN_NOTICE=${own.notice}`,
		`--dart-define=OFF6_OTHER_NOTICE=${other.notice}`,
	].join(" ")
)
