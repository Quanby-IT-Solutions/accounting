// OFF-5 device test seed. Run ONLY against a running sandbox (FND-2): its
// backend on http://localhost:3000 and its harness database (container
// qe-e2e-<8 hex>), never a configured database.
//
//   node apps/mobile/integration_test/support/manual_history_seed.mjs
//
// Records one paper register invoice through the real API (the North business
// administrator, All branches) and adds one legacy manual invoice in branch
// staff's branch (SQL, sandbox database only: no API creates one while paper
// recovery is gated). Prints the dart-defines for manual_invoice_history_test.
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
	).trim()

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
	const json = text ? JSON.parse(text) : null
	if (response.status >= 300) throw new Error(`${method} ${route}: ${response.status}`)
	return json
}

const admin = account("business-admin")
const staff = account("branch-staff")
await call("POST", "/auth/sign-in/email", { email: admin.email, password: admin.password })
const session = await call("GET", "/auth/get-session")
const company = sql(`SELECT company_id FROM users WHERE email = '${admin.email}'`)
const staffBranch = Number(sql(`SELECT branch_id FROM users WHERE email = '${staff.email}'`))
const today = new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)
const tag = Date.now().toString(36).toUpperCase()

const paper = await call(
	"POST",
	"/einvoice/downtime-paper-invoices",
	{
		bookletSerial: `PB-OFF5-${tag}`,
		issuedDate: today,
		customerName: "OFF5 device buyer",
		vatable: "100.00",
		vat: "12.00",
	},
	{
		"x-workspace-user-id": session.user.id,
		"x-workspace-company-id": company,
		"x-workspace-branch-id": "all",
	}
)
sql(
	`INSERT INTO sales_invoice (company_id, branch_id, receipt_no, transaction_no, invoice_no, status,
	   transaction_date, manual_serial, gross_amount, net_amount)
	 VALUES ('${company}', ${staffBranch}, 'R-OFF5-${tag}', 'T-OFF5-${tag}', 'INV-OFF5-${tag}', 'posted',
	   now(), 'MS-OFF5-${tag}', '224.00', '224.00')`
)
await call("POST", "/auth/sign-out", {})
console.log(
	[
		`--dart-define=OFF5_PAPER_ID=${paper.id}`,
		`--dart-define=OFF5_PAPER_SERIAL=${paper.bookletSerial}`,
		`--dart-define=OFF5_LEGACY_SERIAL=MS-OFF5-${tag}`,
	].join(" ")
)
