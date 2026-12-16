/**
 * RON-339: the audit trail of offline drafts a phone kept (created, edited,
 * printed, removed), delivered by `POST /offline/audit-events`.
 *
 * - Each event is written once into `audit_logs` (module `sales-invoice`,
 *   entity `Offline draft`, the draft's operation UUID as entity), with the
 *   device time in `new_values.deviceTime` beside the server's `created_at`.
 * - Replay-safe (the mobile write register's `offline.auditEvents`): the same
 *   key and body again give the same answer and no second row; the same event
 *   ID resent under a new key is answered `duplicate`; the same key with a
 *   changed body is 409.
 * - A removed draft's events are accepted although the draft never synced.
 * - Buyer data, IDs or amounts are refused (strict schema).
 * - Another company workspace answers 403, audited once (reason
 *   `other_workspace`); without the invoice grant 403, audited.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { formatOfflineInvoiceReference } from "@repo/contracts/offline-invoice"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const STAFF = "branch-1@north.demo.quanby.example"

describe("Offline draft audit trail (RON-339, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let staffId = ""
	let company = ""
	let branch = 0
	let otherCompany = ""
	let session: Awaited<ReturnType<HarnessBackend["signIn"]>> | null = null
	const staff = async () => (session ??= await backend.signIn(demoAccount(STAFF)))

	const draft = () => {
		const operationUuid = randomUUID()
		const createdAt = new Date().toISOString()
		return {
			operationUuid,
			createdAt,
			offlineReference: formatOfflineInvoiceReference(createdAt, operationUuid),
		}
	}
	const event = (d: ReturnType<typeof draft>, kind: string, overrides = {}) => ({
		eventId: randomUUID(),
		operationUuid: d.operationUuid,
		offlineReference: d.offlineReference,
		branchId: branch,
		event: kind,
		userId: staffId,
		occurredAt: d.createdAt,
		...overrides,
	})
	const send = async (body: unknown, key = randomUUID()) =>
		(await staff()).call("POST", "/offline/audit-events", body, { "Idempotency-Key": key })
	const rowsFor = async (operationUuid: string) =>
		(
			await db.query<{
				action: string
				user_id: string
				branch_id: number
				created_at: Date
				new_values: Record<string, unknown>
			}>(
				`SELECT action, user_id, branch_id, created_at, new_values FROM audit_logs
				 WHERE id > $1 AND entity_name = 'Offline draft' AND entity_id = $2 ORDER BY id`,
				[firstAuditId, operationUuid]
			)
		).rows
	const denials = async () =>
		(
			await db.query<{ new_values: Record<string, unknown> }>(
				`SELECT new_values FROM audit_logs
				 WHERE user_id = $1 AND id > $2 AND new_values->>'outcome' = 'denied'
				 AND new_values->>'path' = '/api/v1/offline/audit-events' ORDER BY id`,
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
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("writes each event once, device time beside server time; a removed draft's events still land", async () => {
		const d = draft()
		const events = [event(d, "created"), event(d, "printed"), event(d, "removed")]
		const answer = await send({ companyId: company, events })
		expect(answer.status).toBe(200)
		expect(answer.json.events.map((e: { status: string }) => e.status)).toEqual([
			"recorded",
			"recorded",
			"recorded",
		])
		const rows = await rowsFor(d.operationUuid)
		expect(rows.map(r => r.action)).toEqual(["create", "export", "delete"])
		for (const r of rows) {
			expect(r.user_id).toBe(staffId)
			expect(r.branch_id).toBe(branch)
			expect(r.new_values).toMatchObject({
				deviceTime: d.createdAt,
				timeSource: "offline_device",
				offlineReference: d.offlineReference,
			})
			expect(r.created_at).toBeInstanceOf(Date)
		}
	})

	it("replay-safe: same key and body give one row; the same events under a new key are duplicates; a changed body under the key is 409", async () => {
		const d = draft()
		const body = { companyId: company, events: [event(d, "created")] }
		const key = randomUUID()
		const first = await send(body, key)
		const again = await send(body, key)
		expect(first.status).toBe(200)
		expect(again.status).toBe(200)
		expect(again.json).toEqual(first.json)
		const resent = await send(body)
		expect(resent.status).toBe(200)
		expect(resent.json.events[0].status).toBe("duplicate")
		expect(await rowsFor(d.operationUuid)).toHaveLength(1)
		const changed = await send({ companyId: company, events: [event(d, "printed")] }, key)
		expect(changed.status).toBe(409)
		expect(await rowsFor(d.operationUuid)).toHaveLength(1)
	})

	it("refuses buyer data, IDs and amounts", async () => {
		const d = draft()
		const refused = await send({
			companyId: company,
			events: [event(d, "created", { tin: "123-456-789-000", total: "112.00" })],
		})
		expect(refused.status).toBe(400)
		expect(await rowsFor(d.operationUuid)).toHaveLength(0)
	})

	it("another company workspace answers 403, audited once", async () => {
		const d = draft()
		const refused = await send({ companyId: otherCompany, events: [event(d, "created")] })
		expect(refused.status).toBe(403)
		const rows = await denials()
		expect(rows).toHaveLength(1)
		expect(rows[0]!.new_values).toMatchObject({ status: 403, reason: "other_workspace" })
	})

	it("without the invoice grant it answers 403, audited", async () => {
		await db.query(
			`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])`,
			[staffId, ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"]]
		)
		const d = draft()
		const denied = await send({ companyId: company, events: [event(d, "created")] })
		expect(denied.status).toBe(403)
		expect(await denials()).toHaveLength(2)
		expect(await rowsFor(d.operationUuid)).toHaveLength(0)
	})
})
