// OFF-7 device test seed. Run ONLY against a running sandbox (FND-2): its
// backend on http://localhost:3000 and its harness database (container
// qe-e2e-<8 hex>), never a configured database.
//
//   node apps/mobile/integration_test/support/downtime_report_seed.mjs
//
// Adds, for today, one synced offline invoice and one legacy manual invoice
// in branch staff's branch and the same in another branch (SQL, sandbox
// database only), and records one paper register invoice through the real
// API (the North business administrator, All branches). Prints the
// dart-defines for downtime_report_test.
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join, resolve } from "node:path"

const root = resolve(import.meta.dirname, "../../../..")
const base = process.env.SANDBOX_API ?? "http://localhost:3000/api/v1"
const origin = new URL(base).origin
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

const jar = new Map()
async function call(method, route, body, headers = {}) {
	const response = await fetch(`${base}${route}`, {
		method,
		headers: {
			origin,
			cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "),
			...(body === undefined ? {} : { "content-type": "application/json" }),
			...headers,
		},
		body: body === undefined ? undefined : JSON.stringify(body),
	})
	for (const cookie of response.headers.getSetCookie()) {
		const [pair] = cookie.split(";")
		const at = pair.indexOf("=")
		jar.set(pair.slice(0, at), pair.slice(at + 1))
	}
	const text = await response.text()
	if (response.status >= 300) throw new Error(`${method} ${route}: ${response.status}`)
	return text ? JSON.parse(text) : null
}

const admin = account("business-admin")
const staff = account("branch-staff")
const company = sql(`SELECT company_id FROM users WHERE email = '${staff.email}'`)
const staffBranch = Number(sql(`SELECT branch_id FROM users WHERE email = '${staff.email}'`))
const otherBranch = Number(
	sql(
		`SELECT id FROM branches WHERE company_id = '${company}' AND id <> ${staffBranch} AND is_active ORDER BY id LIMIT 1`
	)
)
const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)
const tag = Date.now().toString(36).toUpperCase()

function seed(branchId, key) {
	sql(`INSERT INTO sales_invoice (company_id, branch_id, receipt_no, transaction_no, invoice_no,
	   status, transaction_date, gross_amount, net_amount, vatable_amount, output_vat_amount,
	   offline_idempotency_key, offline_provisional_number, final_number, client_device_id,
	   server_received_at, offline_device_created_at)
	 VALUES ('${company}', ${branchId}, 'R-${key}', 'OFFLINE-${key}', 'INV-${key}', 'draft', now(),
	   '112.00', '112.00', '100.00', '12.00', '${key}', 'OFF-${key}', 'FN-${key}', 'device-off7',
	   now(), now())`)
	// Manila wall-clock time: transaction_date has no time zone.
	sql(`INSERT INTO sales_invoice (company_id, branch_id, receipt_no, transaction_no, invoice_no,
	   status, transaction_date, manual_serial, gross_amount, net_amount)
	 VALUES ('${company}', ${branchId}, 'RM-${key}', 'TM-${key}', 'INVM-${key}', 'posted',
	   now() AT TIME ZONE 'Asia/Manila', 'MS-${key}', '224.00', '224.00')`)
}

seed(staffBranch, `OWN${tag}`)
seed(otherBranch, `OTH${tag}`)

await call("POST", "/auth/sign-in/email", { email: admin.email, password: admin.password })
const session = await call("GET", "/auth/get-session")
await call(
	"POST",
	"/einvoice/downtime-paper-invoices",
	{
		bookletSerial: `PB-OFF7-${tag}`,
		issuedDate: today,
		customerName: "OFF7 device buyer",
		vatable: "100.00",
		vat: "12.00",
	},
	{
		"x-workspace-user-id": session.user.id,
		"x-workspace-company-id": company,
		"x-workspace-branch-id": "all",
	}
)
await call("POST", "/auth/sign-out", {})
console.log(`--dart-define=OFF7_TAG=${tag}`)
