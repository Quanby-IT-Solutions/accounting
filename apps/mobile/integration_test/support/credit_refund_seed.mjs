// CRD-5 device test seed. Run ONLY against a running sandbox (FND-2): its
// backend on http://localhost:3000 and its harness database (container
// qe-e2e-<8 hex>), never a configured database.
//
//   node apps/mobile/integration_test/support/credit_refund_seed.mjs
//
// Through the real API, as the North business administrator working in branch
// staff's branch: issues a cash sale (paid) and a charge sale (unpaid), each
// with a posted credit memo of 112.00. The database is only read (IDs).
// Prints the dart-defines for credit_refund_test.dart, with the expected
// maximum and outstanding worked out from the server's invoice facts (cents).
// Each run issues new invoices.
import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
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
/** One value, read-only. */
const read = sql =>
	execFileSync(
		"docker",
		["exec", container, "psql", "-U", "postgres", "-d", "invoicing", "-tAc", sql],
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
const staffBranch = Number(read(`SELECT branch_id FROM users WHERE email = '${staff.email}'`))
const company = read(`SELECT company_id FROM users WHERE email = '${admin.email}'`)
const workspace = {
	"x-workspace-user-id": session.user.id,
	"x-workspace-company-id": company,
	"x-workspace-branch-id": String(staffBranch),
}
const vat = Number(
	read(`SELECT id FROM tax_configurations WHERE company_id = '${company}' AND code = 'VAT12'`)
)
const customer = Number(
	read(`SELECT id FROM customers WHERE company_id = '${company}' AND customer_no = 'DEMO-CUSTOMER'`)
)
const issue = extra =>
	call(
		"POST",
		"/sales-invoice-official-receipt/invoices",
		{
			companyId: company,
			customerId: customer,
			// The server sets the Philippine issuance day; this is only the preview date.
			transactionDate: new Date().toISOString().slice(0, 10),
			lineItems: [{ description: "CRD5DEV item", quantity: "2", unitPrice: "560.00", taxConfigId: vat }],
			...extra,
		},
		workspace
	)
const postedMemo = async invoice => {
	const memo = await call(
		"POST",
		"/invoice-credits",
		{
			requestId: randomUUID(),
			salesInvoiceId: invoice.id,
			salesInvoiceLineId: invoice.lineItems[0].id,
			returnReason: "CRD-5 device memo",
			itemCondition: "good",
			memoKind: "price_reduction",
			quantityReturned: 0,
			returnAmount: 112,
		},
		workspace
	)
	await call("POST", `/invoice-credits/${memo.id}/approve`, { id: memo.id }, workspace)
	await call("POST", `/invoice-credits/${memo.id}/post`, { id: memo.id }, workspace)
	return memo
}
const paid = await issue({})
const unpaid = await issue({ salesType: "credit" })
const paidMemo = await postedMemo(paid)
const unpaidMemo = await postedMemo(unpaid)
const cents = value => {
	const [whole, fraction = ""] = String(value).split(".")
	return BigInt(whole) * 100n + BigInt((fraction + "00").slice(0, 2))
}
const money = value => `${value / 100n}.${String(value % 100n).padStart(2, "0")}`
const facts = async id =>
	call("GET", `/sales-invoice-official-receipt/invoices/${id}`, undefined, workspace)
const paidFacts = await facts(paid.id)
const unpaidFacts = await facts(unpaid.id)
// The server's cap (no withholding): recorded tender less the charge left
// after the posted credit, capped by the memo's 112.00.
let tender = cents(paidFacts.amountPaid) - (cents(paidFacts.netAmount) - 11200n)
if (tender < 0n) tender = 0n
await call("POST", "/auth/sign-out", {})
console.log(
	[
		`--dart-define=CRD5_PAID_ID=${paid.id}`,
		`--dart-define=CRD5_PAID_MEMO=${paidMemo.id}`,
		`--dart-define=CRD5_PAID_MAX=${money(tender < 11200n ? tender : 11200n)}`,
		`--dart-define=CRD5_PAID_OUTSTANDING=${money(cents(paidFacts.balanceDue))}`,
		`--dart-define=CRD5_UNPAID_ID=${unpaid.id}`,
		`--dart-define=CRD5_UNPAID_MEMO=${unpaidMemo.id}`,
		`--dart-define=CRD5_UNPAID_OUTSTANDING=${money(cents(unpaidFacts.balanceDue))}`,
	].join(" ")
)
