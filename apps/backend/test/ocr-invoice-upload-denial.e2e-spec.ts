/**
 * INV-12 (AC5) and INV-13 (AC6): an OCR scan of a sales invoice
 * (`POST /api/v1/ocr/uploads` with `documentType: "invoices"`) from a session
 * that may not save an invoice draft. It answers 403, holds no upload, and
 * each refusal is audited once in `audit_logs` (module `sales-invoice`,
 * entity "Sales invoice OCR upload") with no copy of the request body. A
 * receipt scan from the same session keeps its earlier answer and is not
 * audited.
 *
 *   - read-only client workspace (a `viewer` membership)
 *   - a company user without write authority
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 * A new file: AGENTS.md keeps existing test files unmodified.
 */
import { createHash } from "node:crypto"
import { Client } from "pg"

import {
	buildBackend,
	demoAccount,
	HarnessBackend,
	messageOf,
	PLATFORM_DEMO_USER_ID,
	type Account,
} from "./support/harness-backend"

const SOUTH_STAFF = "branch-1@south.demo.quanby.example"
const VIEWER = {
	email: "inv12-viewer@sandbox.demo.quanby.example",
	password: `Inv12-${Math.random().toString(36).slice(2)}-Viewer!9`,
}
const UPLOAD_PATH = "/api/v1/ocr/uploads"
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(4000, 7)])

describe("OCR invoice scan from a read-only session (INV-12, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let clientId = ""

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		const platform = await backend.signIn(demoAccount("platform@demo.quanby.example"))
		const client = await platform.call("POST", "/client-workspaces", {
			legalName: "INV-12 Client Demo",
		})
		clientId = client.json?.id ?? client.json?.companyId
		const branches = await platform.call("GET", "/branch-workspaces")
		const branch = branches.json?.branches?.find((item: any) => item.isHeadOffice)
		const viewer = await platform.call("POST", "/users", {
			email: VIEWER.email,
			name: "INV-12 Read-only Viewer",
			password: VIEWER.password,
			isAdmin: false,
			role: "accountant",
			branchId: branch.id,
		})
		const viewerId = viewer.json?.id
		expect(viewerId).toEqual(expect.any(String))
		const member = await platform.call("POST", `/client-workspaces/${clientId}/members`, {
			userId: viewerId,
			role: "viewer",
		})
		expect(member.status).toBeLessThan(300)
		// Harness only: finish the first-sign-in password change the API forces,
		// and take South staff's write authority.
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

	const uploadBody = (documentType: string) => ({
		documentType,
		filename: "INV12 Refused Scan.png",
		contentType: "image/png",
		size: png.length,
		sha256: createHash("sha256").update(png).digest("hex"),
	})
	const scanDenials = async (userId: string) =>
		(
			await db.query(
				`SELECT action, module, entity_name, company_id, user_id, new_values FROM audit_logs
				 WHERE id > $1 AND user_id = $2 AND new_values->>'path' = $3
				 ORDER BY id`,
				[firstAuditId, userId, UPLOAD_PATH]
			)
		).rows

	async function scanRefused(
		account: Account,
		expected: { message: string; reason: string },
		prepare?: (call: any) => Promise<void>
	) {
		const { call, user } = await backend.signIn(account)
		if (prepare) await prepare(call)
		const answer = await call("POST", "/ocr/uploads", uploadBody("invoices"))
		expect({ status: answer.status, message: messageOf(answer.json) }).toEqual({
			status: 403,
			message: expected.message,
		})
		expect(answer.json?.uploadId).toBeUndefined()
		const rows = await scanDenials(user.id)
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({
			action: "update",
			module: "sales-invoice",
			entity_name: "Sales invoice OCR upload",
			user_id: user.id,
		})
		expect(rows[0].new_values).toMatchObject({
			outcome: "denied",
			status: 403,
			method: "POST",
			path: UPLOAD_PATH,
			requiredPages: ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"],
			reason: expected.reason,
		})
		expect(JSON.stringify(rows[0].new_values)).not.toContain("INV12 Refused")
		// A receipt scan keeps its earlier answer and adds no audit row.
		const receipt = await call("POST", "/ocr/uploads", uploadBody("receipts"))
		expect(receipt.status).toBe(403)
		expect(await scanDenials(user.id)).toHaveLength(1)
		return rows
	}

	it("a read-only client workspace cannot open an invoice scan; the refusal is audited", async () => {
		const rows = await scanRefused(
			{ email: VIEWER.email, password: VIEWER.password },
			{ message: "This client workspace is read-only", reason: "read_only_workspace" },
			async call => {
				expect(
					(await call("POST", "/client-workspaces/switch", { companyId: clientId })).status
				).toBeLessThan(300)
			}
		)
		expect(rows[0].company_id).toBe(clientId)
	})

	it("a user without write authority cannot open an invoice scan; the refusal is audited", async () => {
		await scanRefused(demoAccount(SOUTH_STAFF), {
			message: "This account has read-only company access",
			reason: "read_only_company_access",
		})
	})

	it("logs no errors while running", () => {
		expect(backend.logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
