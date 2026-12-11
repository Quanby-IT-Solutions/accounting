/**
 * OFF-2 (RF-5, P12, P15): the server side of an offline draft captured on a
 * phone.
 *
 * - The payload the app captures (`offline_draft.payload_json`: company,
 *   prepared branch, a customer cached while online (the walk-in, or the
 *   first active one), preview date, cash sale, free-text lines) is accepted by
 *   `POST /offline/sync` as a draft. The same operation again returns the same
 *   draft. Capture itself never calls the server; OFF-3 sends it.
 * - Without the invoice grant (`invoice.draft.write`), the sync answers 403,
 *   audited once (`Offline draft sync`, reason page grant) (AC5).
 * - A draft from another company workspace answers 403, audited once (reason
 *   `other_workspace`) (AC5).
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const STAFF = "branch-1@north.demo.quanby.example"

describe("Offline draft capture, server side (OFF-2, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let staffId = ""
	let company = ""
	let branch = 0
	let otherCompany = ""
	let walkIn = 0
	let session: Awaited<ReturnType<HarnessBackend["signIn"]>> | null = null
	const staff = async () => (session ??= await backend.signIn(demoAccount(STAFF)))

	/** Exactly what the app stores in `offline_draft` for one capture. */
	const captured = (companyId = company) => {
		const mutationId = randomUUID()
		const createdAt = new Date().toISOString()
		return {
			companyId,
			mutationId,
			kind: "sales-draft",
			createdAt,
			offlineReference: formatOfflineInvoiceReference(createdAt, mutationId),
			payload: {
				companyId,
				branchId: branch,
				customerId: walkIn,
				transactionDate: createdAt.slice(0, 10),
				salesType: "cash",
				lineItems: [
					{ description: "OFF2E2E item", quantity: "2", unitPrice: "150.00", vatInclusive: true },
				],
			},
		}
	}
	const sync = async (body: unknown) => (await staff()).call("POST", "/offline/sync", body)
	const audits = async () =>
		(
			await db.query<{ entity_name: string; new_values: Record<string, unknown> }>(
				`SELECT entity_name, new_values FROM audit_logs
				 WHERE user_id = $1 AND id > $2 AND new_values->>'outcome' = 'denied'
				 AND new_values->>'path' = '/api/v1/offline/sync' ORDER BY id`,
				[staffId, firstAuditId]
			)
		).rows

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		const row = (
			await db.query<{ id: string; company_id: string; branch_id: number }>(
				`SELECT id, company_id, branch_id FROM users WHERE email = $1`,
				[STAFF]
			)
		).rows[0]!
		staffId = row.id
		company = row.company_id
		branch = row.branch_id
		otherCompany = (
			await db.query<{ company_id: string }>(
				`SELECT company_id FROM branches WHERE company_id <> $1 ORDER BY id LIMIT 1`,
				[company]
			)
		).rows[0]!.company_id
		firstAuditId = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
		await backend.start()
		// A customer read the way the app caches it while online: the protected
		// walk-in when the company has one, else the first active customer.
		const customers = await (await staff()).call("GET", "/workspace-data/customers")
		const records = customers.json.records as Array<Record<string, unknown>>
		const record =
			records.find(row => row.type === "Walk-in" && row.isProtected === "Yes") ??
			records.find(row => row.status === "Active")!
		walkIn = Number(record.id)
		expect(walkIn).toBeGreaterThan(0)
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("the payload the app captures syncs as a draft, never issued; the same operation returns the same draft", async () => {
		const body = captured()
		const first = await sync(body)
		expect(first.status).toBe(200)
		expect(first.json).toMatchObject({
			mutationId: body.mutationId,
			kind: "sales-draft",
			offlineReference: body.offlineReference,
		})
		const invoice = (
			await db.query<{ status: string; invoice_no: string | null }>(
				`SELECT status, invoice_no FROM sales_invoice WHERE id = $1`,
				[Number(first.json.recordId)]
			)
		).rows[0]!
		expect(invoice.status).toBe("draft")
		const again = await sync(body)
		expect(again.status).toBe(200)
		expect(again.json.recordId).toBe(first.json.recordId)
		expect(await audits()).toEqual([])
	})

	it("a draft from another company workspace answers 403, audited once", async () => {
		const refused = await sync(captured(otherCompany))
		expect(refused.status).toBe(403)
		const rows = await audits()
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({ entity_name: "Offline draft sync" })
		expect(rows[0]!.new_values).toMatchObject({
			status: 403,
			method: "POST",
			reason: "other_workspace",
		})
	})

	it("without the invoice grant the sync answers 403, audited once", async () => {
		await db.query(
			`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])`,
			[staffId, ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"]]
		)
		const denied = await sync(captured())
		expect(denied.status).toBe(403)
		const rows = await audits()
		expect(rows).toHaveLength(2)
		expect(rows[1]).toMatchObject({ entity_name: "Offline draft sync" })
		expect(rows[1]!.new_values).toMatchObject({
			status: 403,
			method: "POST",
			requiredPages: ["/accounting/sales-invoice"],
		})
		expect(rows[1]!.new_values.reason).toBeUndefined()
	})
})
