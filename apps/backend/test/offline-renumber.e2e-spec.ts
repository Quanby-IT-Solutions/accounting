/**
 * RON-355 / RON-356 (owner decisions, 2026-12-15): when an offline draft syncs
 * and an invoice created after it already holds the number it is owed (same
 * company, series branch code and invoice type), the invoice created first
 * keeps the number.
 *
 * - The 9/10/11 example: a draft created later that synced first (number N)
 *   moves to N+1 when the earlier draft syncs; the earlier draft gets N. One
 *   audit row (`sales-invoice` / `Invoice number change`, `created_later`).
 * - The same operation again returns the same draft and writes nothing.
 * - An online invoice is saved and posted in one step; a posted invoice created
 *   later keeps its number and the offline draft takes the next free one
 *   (`posted_kept`).
 * - A phone clock further than OFFLINE_CREATED_AT_MAX_SKEW_HOURS (24 h) from
 *   the server's receive time is ignored (`clock_skew_ignored`).
 * - No route voids, retires or releases a number.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { v1Contract } from "@repo/contracts"
import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const STAFF = "branch-1@north.demo.quanby.example"
const INVOICES = "/sales-invoice-official-receipt/invoices"

describe("Offline draft renumbering on sync (RON-355, RON-356, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let company = ""
	let branch = 0
	let walkIn = 0
	let session: Awaited<ReturnType<HarnessBackend["signIn"]>> | null = null
	const staff = async () => (session ??= await backend.signIn(demoAccount(STAFF)))

	const payload = (createdAt: string) => ({
		companyId: company,
		branchId: branch,
		customerId: walkIn,
		transactionDate: createdAt.slice(0, 10),
		salesType: "cash",
		lineItems: [
			{ description: "RON355 item", quantity: "1", unitPrice: "100.00", vatInclusive: true },
		],
	})
	const draft = (secondsAgo: number) => {
		const mutationId = randomUUID()
		const createdAt = new Date(Date.now() - secondsAgo * 1000).toISOString()
		return {
			companyId: company,
			mutationId,
			kind: "sales-draft",
			createdAt,
			offlineReference: formatOfflineInvoiceReference(createdAt, mutationId),
			deviceId: "e2e-phone-1",
			payload: payload(createdAt),
		}
	}
	const sync = async (body: unknown) => {
		const answer = await (await staff()).call("POST", "/offline/sync", body)
		expect(answer.status).toBe(200)
		return answer.json as { recordId: string; referenceNo: string }
	}
	const invoice = async (id: number | string) =>
		(
			await db.query<{ invoice_no: string; receipt_no: string; status: string }>(
				"SELECT invoice_no, receipt_no, status::text AS status FROM sales_invoice WHERE id = $1",
				[Number(id)]
			)
		).rows[0]!
	const changes = async () =>
		(
			await db.query<{ entity_id: string; activity: string; new_values: Record<string, any> }>(
				`SELECT entity_id, activity, new_values FROM audit_logs
				 WHERE company_id = $1 AND module = 'sales-invoice' AND entity_name = 'Invoice number change'
				 ORDER BY id`,
				[company]
			)
		).rows
	const asNumber = (value: string) => BigInt(value.replace(/\D/g, ""))

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		const row = (
			await db.query<{ company_id: string; branch_id: number }>(
				`SELECT company_id, branch_id FROM users WHERE email = $1`,
				[STAFF]
			)
		).rows[0]!
		company = row.company_id
		branch = row.branch_id
		await backend.start()
		const customers = await (await staff()).call("GET", "/workspace-data/customers")
		const records = customers.json.records as Array<Record<string, unknown>>
		const record =
			records.find(item => item.type === "Walk-in" && item.isProtected === "Yes") ??
			records.find(item => item.status === "Active")!
		walkIn = Number(record.id)
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("the 9/10/11 example: the earlier draft keeps the number, the later draft moves to the next", async () => {
		const before = (await changes()).length
		const earlier = draft(120)
		const later = draft(60)
		// The later draft syncs first and takes N.
		const laterFirst = await sync(later)
		const taken = laterFirst.referenceNo
		// The earlier draft syncs: it gets N; the later draft becomes N+1.
		const earlierSynced = await sync(earlier)
		expect(earlierSynced.referenceNo).toBe(taken)
		const moved = await invoice(laterFirst.recordId)
		expect(moved.status).toBe("draft")
		expect(asNumber(moved.invoice_no)).toBe(asNumber(taken) + 1n)
		expect(moved.receipt_no).toBe(moved.invoice_no)
		expect((await invoice(earlierSynced.recordId)).invoice_no).toBe(taken)

		const rows = (await changes()).slice(before)
		expect(rows).toHaveLength(1)
		expect(rows[0]!.entity_id).toBe(laterFirst.recordId)
		expect(rows[0]!.activity).toBe(
			`Invoice number changed from ${taken} to ${moved.invoice_no} (another invoice was created earlier)`
		)
		expect(rows[0]!.new_values).toMatchObject({
			oldNumber: taken,
			newNumber: moved.invoice_no,
			reason: "created_later",
			winnerInvoiceId: Number(earlierSynced.recordId),
			loserInvoiceId: Number(laterFirst.recordId),
			winnerCreatedAt: earlier.createdAt,
			loserCreatedAt: later.createdAt,
			deviceId: "e2e-phone-1",
		})
		expect(JSON.stringify(rows[0])).not.toMatch(/100\.00|customer|buyer|tin/i)

		// The same operations again: the same drafts, current numbers, no new row.
		expect((await sync(earlier)).referenceNo).toBe(taken)
		const replay = await sync(later)
		expect(replay.recordId).toBe(laterFirst.recordId)
		expect(replay.referenceNo).toBe(moved.invoice_no)
		expect((await changes()).length).toBe(before + 1)
	})

	it("a posted invoice created later keeps its number; the offline draft takes the next free one", async () => {
		const before = (await changes()).length
		const offline = draft(60)
		const online = await (await staff()).call("POST", INVOICES, payload(new Date().toISOString()))
		expect(online.status).toBe(200)
		const onlineNo = (await invoice(online.json.id)).invoice_no
		expect((await invoice(online.json.id)).status).not.toBe("draft")
		const synced = await sync(offline)
		expect(asNumber(synced.referenceNo)).toBe(asNumber(onlineNo) + 1n)
		expect((await invoice(online.json.id)).invoice_no).toBe(onlineNo)
		const rows = (await changes()).slice(before)
		expect(rows).toHaveLength(1)
		expect(rows[0]!.entity_id).toBe(synced.recordId)
		expect(rows[0]!.new_values).toMatchObject({
			reason: "posted_kept",
			oldNumber: onlineNo,
			newNumber: synced.referenceNo,
			winnerInvoiceId: Number(online.json.id),
			loserInvoiceId: Number(synced.recordId),
		})
	})

	it("a phone clock two days behind is ignored and flagged; nothing else moves", async () => {
		const before = (await changes()).length
		const numbersBefore = (
			await db.query<{ id: number; invoice_no: string }>(
				"SELECT id, invoice_no FROM sales_invoice WHERE company_id = $1 ORDER BY id",
				[company]
			)
		).rows
		const skewed = draft(48 * 60 * 60)
		const synced = await sync(skewed)
		const numbersAfter = (
			await db.query<{ id: number; invoice_no: string }>(
				"SELECT id, invoice_no FROM sales_invoice WHERE company_id = $1 AND id <> $2 ORDER BY id",
				[company, Number(synced.recordId)]
			)
		).rows
		expect(numbersAfter).toEqual(numbersBefore)
		const rows = (await changes()).slice(before)
		expect(rows).toHaveLength(1)
		expect(rows[0]!.entity_id).toBe(synced.recordId)
		expect(rows[0]!.new_values).toMatchObject({
			reason: "clock_skew_ignored",
			newNumber: synced.referenceNo,
			claimedCreatedAt: skewed.createdAt,
		})
	})

	it("no route voids, retires or releases an invoice number", async () => {
		const paths: string[] = []
		const walk = (node: unknown) => {
			if (!node || typeof node !== "object") return
			const procedure = (node as { "~orpc"?: { route?: { path?: string } } })["~orpc"]
			if (procedure) {
				if (procedure.route?.path) paths.push(procedure.route.path)
				return
			}
			for (const child of Object.values(node)) walk(child)
		}
		walk(v1Contract)
		expect(paths.length).toBeGreaterThan(0)
		expect(
			paths.filter(path => /void|retire|release/i.test(path) && path !== "/release-log")
		).toEqual([])
		const api = await staff()
		const id = (await db.query<{ id: number }>("SELECT max(id) AS id FROM sales_invoice")).rows[0]!
			.id
		for (const route of [
			`${INVOICES}/${id}/void-number`,
			`${INVOICES}/${id}/retire-number`,
			`${INVOICES}/${id}/release-number`,
			"/einvoice/invoice-numbers/void",
			"/einvoice/invoice-numbers/retire",
			"/einvoice/invoice-numbers/release",
		])
			expect((await api.call("POST", route, {})).status).toBe(404)
	})
})
