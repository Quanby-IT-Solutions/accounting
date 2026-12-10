/**
 * WSP-3, SET-1 (G08, P15). Setup mutations from a session that may not
 * write them: skip-step, finish-onboarding, complete and the Company Profile
 * save (save-step, company) answer 403, change nothing, and each refusal is audited once in `audit_logs` (module `setup`).
 *
 *   - read-only client workspace (a `viewer` membership): every mutation
 *   - a company user without write authority
 *   - staff without the Company Profile page grant
 *   - an accountant given a Company Profile grant row (not grantable to accountants)
 *
 * SET-7 and SET-8 add a forced customer save (`POST /workspace-data/customers`)
 * and catalog save (`POST /workspace-data/products-services`) as their own cases.
 * INV-4 adds a forced invoice draft create (`POST
 * /sales-invoice-official-receipt/invoices`), audited under module
 * `sales-invoice`. The North administrator's skip and finish still work. Later
 * write tickets add their mutations here. Runs only through the harness
 * (`pnpm --filter @repo/e2e-web backend-e2e`).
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

const ADMIN = "admin@north.demo.quanby.example"
const STAFF = "branch-1@north.demo.quanby.example"
const HEAD_OFFICE = "head-office@north.demo.quanby.example"
const SOUTH_STAFF = "branch-1@south.demo.quanby.example"
const VIEWER = {
	email: "wsp3-viewer@sandbox.demo.quanby.example",
	password: `Wsp3-${Math.random().toString(36).slice(2)}-Viewer!9`,
}
const MUTATIONS = [
	{ route: "/setup/skip-step", body: { step: "template" } },
	{ route: "/setup/finish-onboarding", body: {} },
	{ route: "/setup/complete", body: {} },
	// SET-1: a Company Profile save.
	{ route: "/setup/save-step", body: { step: "company", draft: { legalName: "Refused" } } },
] as const

describe("Setup progress from a read-only session (WSP-3, G08, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let viewerId = ""
	let clientId = ""

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		// The read-only user, exactly as FND-2's sandbox makes one: a managed
		// client of the platform firm, a firm accountant with `viewer` access.
		const platform = await backend.signIn(demoAccount("platform@demo.quanby.example"))
		const client = await platform.call("POST", "/client-workspaces", {
			legalName: "WSP-3 Client Demo",
		})
		clientId = client.json?.id ?? client.json?.companyId
		const branches = await platform.call("GET", "/branch-workspaces")
		const branch = branches.json?.branches?.find((item: any) => item.isHeadOffice)
		const viewer = await platform.call("POST", "/users", {
			email: VIEWER.email,
			name: "WSP-3 Read-only Viewer",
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
		// Harness only: finish the first-sign-in password change the API forces,
		// give one North accountant a Company Profile grant row (accountants
		// cannot hold it), and take South staff's write authority.
		await db.query("UPDATE users SET must_change_password = false WHERE email = $1", [VIEWER.email])
		await db.query(
			`INSERT INTO user_page_access (user_id, route_path)
			 SELECT id, '/accounting/company-profile' FROM users WHERE email = $1 ON CONFLICT DO NOTHING`,
			[HEAD_OFFICE]
		)
		await db.query(
			`UPDATE users SET role = 'super_administrator', "isAdmin" = false WHERE email = $1`,
			[SOUTH_STAFF]
		)
		// The server honours a viewer membership only for allowlisted users.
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

	const progress = async () =>
		(
			await db.query(
				"SELECT company_id, skipped_steps, finished_at FROM company_onboarding_progress ORDER BY company_id"
			)
		).rows
	const denials = async (userId: string) =>
		(
			await db.query(
				`SELECT action, module, company_id, user_id, new_values FROM audit_logs
				 WHERE id > $1 AND module = 'setup' AND user_id = $2 ORDER BY id`,
				[firstAuditId, userId]
			)
		).rows

	async function refusedEverywhere(
		account: Account,
		expected: { message: string; reason?: string; skipComplete?: boolean },
		prepare?: (call: any) => Promise<void>
	) {
		const { call, user } = await backend.signIn(account)
		if (prepare) await prepare(call)
		const before = await progress()
		const tried = MUTATIONS.filter(
			item => !(expected.skipComplete && item.route === "/setup/complete")
		)
		for (const mutation of tried) {
			const answer = await call("POST", mutation.route, mutation.body)
			expect({
				route: mutation.route,
				status: answer.status,
				message: messageOf(answer.json),
			}).toEqual({
				route: mutation.route,
				status: 403,
				message: expected.message,
			})
		}
		expect(await progress()).toEqual(before)
		const rows = await denials(user.id)
		expect(rows).toHaveLength(tried.length)
		for (const [index, row] of rows.entries()) {
			expect(row).toMatchObject({ action: "update", module: "setup", user_id: user.id })
			expect(row.new_values).toMatchObject({
				outcome: "denied",
				status: 403,
				method: "POST",
				path: `/api/v1${tried[index]!.route}`,
				requiredPages: ["/accounting/company-profile"],
			})
			if (expected.reason) expect(row.new_values.reason).toBe(expected.reason)
			else expect(row.new_values.reason).toBeUndefined()
		}
		return rows
	}

	it("a read-only client workspace cannot skip, finish or complete setup; each refusal is audited", async () => {
		const rows = await refusedEverywhere(
			{ email: VIEWER.email, password: VIEWER.password },
			{ message: "This client workspace is read-only", reason: "read_only_workspace" },
			async call => {
				expect(
					(await call("POST", "/client-workspaces/switch", { companyId: clientId })).status
				).toBeLessThan(300)
				const session = (await call("GET", "/auth/get-session")).json?.user
				expect(session).toMatchObject({
					companyId: clientId,
					workspaceRole: "viewer",
					isReadOnlyWorkspace: true,
				})
				// Reading readiness still works.
				expect((await call("GET", "/setup/state")).status).toBe(200)
			}
		)
		expect(rows.every((row: any) => row.company_id === clientId)).toBe(true)
	})

	it("a user without write authority is refused and audited", async () => {
		await refusedEverywhere(demoAccount(SOUTH_STAFF), {
			message: "This account has read-only company access",
			reason: "read_only_company_access",
		})
	})

	it("staff without the Company Profile grant are refused by the page grant and audited", async () => {
		await refusedEverywhere(demoAccount(STAFF), {
			message: expect.any(String) as unknown as string,
		})
	})

	it("an accountant is never granted Company Profile: a grant row alone is refused and audited", async () => {
		// Company Profile is an administrator page (ACCOUNTANT_APP_ROUTE_PATHS
		// excludes it), so the page grant refuses before the service's
		// administrator rule; that rule is audited too (setup.controller.spec.ts).
		await refusedEverywhere(demoAccount(HEAD_OFFICE), {
			message: "This action's workspace page is not enabled for your account",
		})
	})

	// SET-7 (G08): a forced customer save. Separate cases, not MUTATIONS: the
	// customer save has its own page requirement, so the shared loop's
	// Company Profile expectations don't apply to it.
	const CUSTOMER_PATH = "/api/v1/workspace-data/customers"
	const CUSTOMER_SAVE = {
		mode: "create",
		status: "Active",
		customerNo: "SET7-REFUSED",
		type: "Company",
		name: "Refused buyer",
		tin: "123-456-789-00000",
		email: "",
		phone: "",
		address: "Refused address",
		creditLimit: "0.00",
		arStatus: "Cash Only",
	}
	const refusedCustomers = async () =>
		Number(
			(
				await db.query("SELECT count(*) AS n FROM customers WHERE customer_no = $1", [
					CUSTOMER_SAVE.customerNo,
				])
			).rows[0].n
		)
	const customerDenials = async (userId: string) =>
		(
			await db.query(
				`SELECT action, module, company_id, user_id, new_values FROM audit_logs
				 WHERE id > $1 AND module = 'setup' AND user_id = $2 AND new_values->>'path' = $3
				 ORDER BY id`,
				[firstAuditId, userId, CUSTOMER_PATH]
			)
		).rows

	async function customerSaveRefused(
		account: Account,
		expected: { message: string; reason: string },
		prepare?: (call: any) => Promise<void>
	) {
		const { call, user } = await backend.signIn(account)
		if (prepare) await prepare(call)
		const before = await refusedCustomers()
		const answer = await call("POST", "/workspace-data/customers", CUSTOMER_SAVE)
		expect({ status: answer.status, message: messageOf(answer.json) }).toEqual({
			status: 403,
			message: expected.message,
		})
		expect(await refusedCustomers()).toBe(before)
		const rows = await customerDenials(user.id)
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ action: "update", module: "setup", user_id: user.id })
		expect(rows[0].new_values).toMatchObject({
			outcome: "denied",
			status: 403,
			method: "POST",
			path: CUSTOMER_PATH,
			reason: expected.reason,
		})
		return rows
	}

	it("SET-7: a read-only client workspace cannot save a customer; the refusal is audited", async () => {
		const rows = await customerSaveRefused(
			{ email: VIEWER.email, password: VIEWER.password },
			{ message: "This client workspace is read-only", reason: "read_only_workspace" },
			async call => {
				expect(
					(await call("POST", "/client-workspaces/switch", { companyId: clientId })).status
				).toBeLessThan(300)
				// Reading the directory still works.
				expect((await call("GET", "/workspace-data/customers")).status).toBe(200)
			}
		)
		expect(rows[0].company_id).toBe(clientId)
	})

	it("SET-7: a user without write authority cannot save a customer; the refusal is audited", async () => {
		await customerSaveRefused(demoAccount(SOUTH_STAFF), {
			message: "This account has read-only company access",
			reason: "read_only_company_access",
		})
	})

	// SET-8 (G08): a forced catalog save, as separate cases like SET-7's.
	const CATALOG_PATH = "/api/v1/workspace-data/products-services"
	const CATALOG_SAVE = {
		mode: "create",
		status: "Active",
		type: "Product",
		sku: "SET8-REFUSED",
		name: "Refused item",
		description: "Refused item",
		unit: "",
		unitPrice: "10.00",
		cost: "0.00",
		discountable: "No",
		isFood: "No",
	}
	const refusedItems = async () =>
		Number(
			(
				await db.query("SELECT count(*) AS n FROM products_services WHERE sku = $1", [
					CATALOG_SAVE.sku,
				])
			).rows[0].n
		)
	const catalogDenials = async (userId: string) =>
		(
			await db.query(
				`SELECT action, module, company_id, user_id, new_values FROM audit_logs
				 WHERE id > $1 AND module = 'setup' AND user_id = $2 AND new_values->>'path' = $3
				 ORDER BY id`,
				[firstAuditId, userId, CATALOG_PATH]
			)
		).rows

	async function catalogSaveRefused(
		account: Account,
		expected: { message: string; reason: string },
		prepare?: (call: any) => Promise<void>
	) {
		const { call, user } = await backend.signIn(account)
		if (prepare) await prepare(call)
		const before = await refusedItems()
		const answer = await call("POST", "/workspace-data/products-services", CATALOG_SAVE)
		expect({ status: answer.status, message: messageOf(answer.json) }).toEqual({
			status: 403,
			message: expected.message,
		})
		expect(await refusedItems()).toBe(before)
		const rows = await catalogDenials(user.id)
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ action: "update", module: "setup", user_id: user.id })
		expect(rows[0].new_values).toMatchObject({
			outcome: "denied",
			status: 403,
			method: "POST",
			path: CATALOG_PATH,
			reason: expected.reason,
		})
		return rows
	}

	it("SET-8: a read-only client workspace cannot save a catalog item; the refusal is audited", async () => {
		const rows = await catalogSaveRefused(
			{ email: VIEWER.email, password: VIEWER.password },
			{ message: "This client workspace is read-only", reason: "read_only_workspace" },
			async call => {
				expect(
					(await call("POST", "/client-workspaces/switch", { companyId: clientId })).status
				).toBeLessThan(300)
				// Reading the catalog still works.
				expect((await call("GET", "/workspace-data/products-services")).status).toBe(200)
			}
		)
		expect(rows[0].company_id).toBe(clientId)
	})

	it("SET-8: a user without write authority cannot save a catalog item; the refusal is audited", async () => {
		await catalogSaveRefused(demoAccount(SOUTH_STAFF), {
			message: "This account has read-only company access",
			reason: "read_only_company_access",
		})
	})

	// INV-4 (AC5): a forced invoice draft create, as separate cases like SET-7's.
	// The pickers only read; the draft save is the write they lead to, and a
	// refusal is audited under `sales-invoice`, not `setup`.
	const DRAFT_PATH = "/api/v1/sales-invoice-official-receipt/invoices"
	const draftBody = (companyId: string) => ({
		companyId,
		transactionDate: "2026-12-10",
		documentType: "sales_invoice",
		salesType: "cash",
		customerName: "INV4 Refused Buyer",
		lines: [],
	})
	const invoiceRows = async () =>
		Number((await db.query("SELECT count(*) AS n FROM sales_invoice")).rows[0].n)
	const draftDenials = async (userId: string) =>
		(
			await db.query(
				`SELECT action, module, entity_name, company_id, user_id, new_values FROM audit_logs
				 WHERE id > $1 AND module = 'sales-invoice' AND user_id = $2 AND new_values->>'path' = $3
				 ORDER BY id`,
				[firstAuditId, userId, DRAFT_PATH]
			)
		).rows

	async function draftCreateRefused(
		account: Account,
		companyId: string,
		expected: { message: string; reason: string },
		prepare?: (call: any) => Promise<void>
	) {
		const { call, user } = await backend.signIn(account)
		if (prepare) await prepare(call)
		const before = await invoiceRows()
		const answer = await call(
			"POST",
			"/sales-invoice-official-receipt/invoices",
			draftBody(companyId)
		)
		expect({ status: answer.status, message: messageOf(answer.json) }).toEqual({
			status: 403,
			message: expected.message,
		})
		// No sales_invoice row is created.
		expect(await invoiceRows()).toBe(before)
		const rows = await draftDenials(user.id)
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({
			action: "update",
			module: "sales-invoice",
			entity_name: "Sales invoice draft",
			user_id: user.id,
		})
		expect(rows[0].new_values).toMatchObject({
			outcome: "denied",
			status: 403,
			method: "POST",
			path: DRAFT_PATH,
			reason: expected.reason,
		})
		expect(JSON.stringify(rows[0].new_values)).not.toContain("INV4 Refused Buyer")
		return rows
	}

	it("INV-4: a read-only client workspace cannot create an invoice draft; the refusal is audited", async () => {
		const rows = await draftCreateRefused(
			{ email: VIEWER.email, password: VIEWER.password },
			clientId,
			{ message: "This client workspace is read-only", reason: "read_only_workspace" },
			async call => {
				expect(
					(await call("POST", "/client-workspaces/switch", { companyId: clientId })).status
				).toBeLessThan(300)
				// The picker reads still work.
				expect((await call("GET", "/workspace-data/customers")).status).toBe(200)
				expect((await call("GET", "/workspace-data/products-services")).status).toBe(200)
			}
		)
		expect(rows[0].company_id).toBe(clientId)
	})

	it("INV-4: a user without write authority cannot create an invoice draft; the refusal is audited", async () => {
		// The guard refuses before the body is read, so the company ID in the
		// body is only there to make the draft look real.
		await draftCreateRefused(demoAccount(SOUTH_STAFF), "south", {
			message: "This account has read-only company access",
			reason: "read_only_company_access",
		})
	})

	it("the administrator can skip a step and finish onboarding", async () => {
		const { call, user } = await backend.signIn(demoAccount(ADMIN))
		const skipped = await call("POST", "/setup/skip-step", { step: "template" })
		expect(skipped.status).toBe(201)
		expect(skipped.json).toMatchObject({ ok: true })
		const finished = await call("POST", "/setup/finish-onboarding", {})
		expect(finished.status).toBe(201)
		expect(finished.json).toMatchObject({ ok: true, onboardingFinished: true })
		expect(await denials(user.id)).toHaveLength(0)
	})

	it("logs no errors while running", () => {
		expect(backend.logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
