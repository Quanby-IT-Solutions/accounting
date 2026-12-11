/**
 * SET-2 (M16 part 2, G08, P15). Permits, registered taxes and the logo
 * preparation on the real built backend and the harness database.
 *
 *   - A permit date without its reference, or a Valid Until earlier than the
 *     date issued, is refused with 400 naming the field.
 *   - More than 50 registered taxes, or an invalid one, is refused with 400
 *     naming the field.
 *   - A forced logo preparation without the Company Profile grant, without
 *     write authority, or from a read-only workspace answers 403 and is
 *     audited once. The read-only save is proven in
 *     `setup-read-only.e2e-spec.ts` (save-step, company).
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { Client } from "pg"

import {
	buildBackend,
	demoAccount,
	HarnessBackend,
	messageOf,
	PLATFORM_DEMO_USER_ID,
	type Account,
} from "./support/harness-backend"

const ADMIN = "admin@south.demo.quanby.example"
const STAFF = "branch-1@north.demo.quanby.example"
const SOUTH_STAFF = "branch-1@south.demo.quanby.example"
const VIEWER = {
	email: "set2-viewer@sandbox.demo.quanby.example",
	password: `Set2-${Math.random().toString(36).slice(2)}-Viewer!9`,
}
const PREPARE = "/setup/prepare-company-logo-upload"

describe("Permits, registered taxes and logo (SET-2, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let viewerId = ""
	let clientId = ""

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		const platform = await backend.signIn(demoAccount("platform@demo.quanby.example"))
		const client = await platform.call("POST", "/client-workspaces", {
			legalName: "SET-2 Client Demo",
		})
		clientId = client.json?.id ?? client.json?.companyId
		const branches = await platform.call("GET", "/branch-workspaces")
		const branch = branches.json?.branches?.find((item: any) => item.isHeadOffice)
		const viewer = await platform.call("POST", "/users", {
			email: VIEWER.email,
			name: "SET-2 Read-only Viewer",
			password: VIEWER.password,
			isAdmin: false,
			role: "accountant",
			branchId: branch.id,
		})
		viewerId = viewer.json?.id
		expect(viewerId).toEqual(expect.any(String))
		const member = await platform.call("POST", `/client-workspaces/${clientId}/members`, {
			userId: viewerId,
			role: "viewer",
		})
		expect(member.status).toBeLessThan(300)
		await db.query("UPDATE users SET must_change_password = false WHERE email = $1", [VIEWER.email])
		await db.query(
			`UPDATE users SET role = 'super_administrator', "isAdmin" = false WHERE email = $1`,
			[SOUTH_STAFF]
		)
		await backend.start([PLATFORM_DEMO_USER_ID, viewerId])
		firstAuditId = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
	}, 600_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	async function administrator() {
		const api = await backend.signIn(demoAccount(ADMIN))
		const loaded = await api.call("GET", "/setup/module-records?module=company-profile")
		const { id: _id, referenceNo: _ref, ...record } = loaded.json.records[0]
		const save = (edits: Record<string, unknown>) =>
			api.call("POST", "/setup/save-step", {
				step: "company",
				draft: {
					...record,
					tin: "123-456-702-00000",
					taxRelief: "no",
					...edits,
				},
			})
		const stored = async () =>
			(
				await db.query(
					`SELECT e_invoice_permit_no, e_invoice_permit_issued_at::text AS issued,
					 e_invoice_permit_valid_until::text AS valid, registered_tax_types
					 FROM companies WHERE id = $1`,
					[api.user.companyId]
				)
			).rows[0]
		return { save, stored }
	}

	it("saves an ordered permit and its registered taxes", async () => {
		const { save, stored } = await administrator()
		const answer = await save({
			eInvoicePermitNo: "SET2-EP-1",
			eInvoicePermitIssuedAt: "2026-01-01",
			eInvoicePermitValidUntil: "2027-01-01",
			registeredTaxTypes: JSON.stringify([{ id: "vat", taxType: "VAT", formType: "2550Q" }]),
		})
		expect(answer.status).toBe(201)
		expect(await stored()).toMatchObject({
			e_invoice_permit_no: "SET2-EP-1",
			issued: "2026-01-01",
			valid: "2027-01-01",
			registered_tax_types: [expect.objectContaining({ id: "vat", formType: "2550Q" })],
		})
	})

	it.each([
		[
			"a permit date without the reference",
			{
				eInvoicePermitNo: "",
				eInvoicePermitIssuedAt: "2026-01-01",
				eInvoicePermitValidUntil: "",
			},
			"eInvoicePermitNo",
		],
		[
			"a Valid Until before the issue date",
			{
				eInvoicePermitNo: "SET2-EP-2",
				eInvoicePermitIssuedAt: "2026-01-02",
				eInvoicePermitValidUntil: "2026-01-01",
			},
			"eInvoicePermitValidUntil",
		],
		[
			"51 registered taxes",
			{
				registeredTaxTypes: JSON.stringify(
					Array.from({ length: 51 }, (_, i) => ({ id: `r${i}`, taxType: "Tax" }))
				),
			},
			"registeredTaxTypes",
		],
		[
			"an invalid registered tax",
			{ registeredTaxTypes: JSON.stringify([{ id: "a", filingStartDate: "2026-02-30" }]) },
			"registeredTaxTypes.0.filingStartDate",
		],
	])("refuses %s on its field and changes nothing", async (_, edits, field) => {
		const { save, stored } = await administrator()
		const before = await stored()
		const answer = await save(edits)
		expect(answer.status).toBe(400)
		expect(answer.json.error.details).toEqual({ field })
		expect(await stored()).toEqual(before)
	})

	async function preparationRefused(
		account: Account,
		expected: { message: unknown; reason?: string },
		prepare?: (call: any) => Promise<void>
	) {
		const { call, user } = await backend.signIn(account)
		if (prepare) await prepare(call)
		const answer = await call("POST", PREPARE, {})
		expect({ status: answer.status, message: messageOf(answer.json) }).toEqual({
			status: 403,
			message: expected.message,
		})
		const rows = (
			await db.query(
				`SELECT action, module, entity_name, user_id, new_values FROM audit_logs
				 WHERE id > $1 AND module = 'setup' AND user_id = $2 AND new_values->>'path' = $3`,
				[firstAuditId, user.id, `/api/v1${PREPARE}`]
			)
		).rows
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ action: "update", entity_name: "Company profile" })
		expect(rows[0].new_values).toMatchObject({ outcome: "denied", status: 403, method: "POST" })
		expect(rows[0].new_values.reason).toBe(expected.reason)
	}

	it("a read-only client workspace cannot prepare a logo upload", async () => {
		await preparationRefused(
			{ email: VIEWER.email, password: VIEWER.password },
			{ message: "This client workspace is read-only", reason: "read_only_workspace" },
			async call => {
				expect(
					(await call("POST", "/client-workspaces/switch", { companyId: clientId })).status
				).toBeLessThan(300)
			}
		)
	})

	it("a user without write authority cannot prepare a logo upload", async () => {
		await preparationRefused(demoAccount(SOUTH_STAFF), {
			message: "This account has read-only company access",
			reason: "read_only_company_access",
		})
	})

	it("staff without the Company Profile grant cannot prepare a logo upload", async () => {
		await preparationRefused(demoAccount(STAFF), { message: expect.any(String) })
	})
})
