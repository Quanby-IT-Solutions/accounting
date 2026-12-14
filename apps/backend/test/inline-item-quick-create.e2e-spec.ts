/**
 * INV-11 (AC2, AC3, AC4): the invoice editor's inline item, saved through
 * `POST /workspace-data/products-services` in quick-create mode as the
 * registered write `catalog.save` (apps/mobile/docs/write-operations.md),
 * against the real backend and its global IdempotencyInterceptor.
 *
 *   - Same key, same body: the stored answer comes back with the same item
 *     ID, and one item exists (a lost answer saved again cannot duplicate it).
 *   - Same key, changed body: 409, and no item is added.
 *   - The statutory classification stays unset (null) after quick-create.
 *   - A user who may draft invoices but has no Products and Services page is
 *     refused with 403 and the refusal is audited once (module `setup`).
 *
 * A new file, not an addition to `mobile-idempotency.e2e-spec.ts` or
 * `setup-read-only.e2e-spec.ts`: AGENTS.md keeps existing test files
 * unmodified. Runs only through the harness
 * (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend, messageOf } from "./support/harness-backend"

const ADMIN = "admin@south.demo.quanby.example"
const STAFF = "branch-1@north.demo.quanby.example"
const ITEMS = "/workspace-data/products-services"
const ITEMS_PATH = `/api/v1${ITEMS}`

describe("Inline item quick-create from the invoice editor (INV-11, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let api: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let firstAuditId = 0

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		// Harness only: North branch staff may draft invoices but has no
		// Products and Services page (no `setup.catalog.manage` on the phone).
		await db.query(
			`INSERT INTO user_page_access (user_id, route_path)
			 SELECT id, '/accounting/sales-invoice' FROM users WHERE email = $1 ON CONFLICT DO NOTHING`,
			[STAFF]
		)
		await db.query(
			`DELETE FROM user_page_access
			 WHERE route_path = '/accounting/products-services'
			   AND user_id = (SELECT id FROM users WHERE email = $1)`,
			[STAFF]
		)
		await backend.start()
		api = await backend.signIn(demoAccount(ADMIN))
		firstAuditId = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
	}, 600_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	const itemsNamed = async (name: string) =>
		(
			await db.query(
				`SELECT id, status, statutory_discount_classification FROM products_services
				 WHERE company_id = $1 AND name = $2`,
				[api.user.companyId, name]
			)
		).rows

	it("catalog.save quick-create: a replay returns the same item ID; one item per key", async () => {
		const name = `INV11 inline ${randomUUID().slice(0, 8)}`
		const body = { mode: "create", quickCreate: true, type: "Service", name, unitPrice: "150.00" }
		const headers = { "idempotency-key": randomUUID() }
		const first = await api.call("POST", ITEMS, body, headers)
		expect(first.status).toBeLessThan(300)
		expect(first.json).toEqual({ ok: true, id: expect.any(Number) })
		// The answer was lost; the user saves again with the same key.
		const replay = await api.call("POST", ITEMS, body, headers)
		expect(replay.status).toBe(first.status)
		expect(replay.json).toEqual(first.json)
		const rows = await itemsNamed(name)
		expect(rows).toHaveLength(1)
		expect(Number(rows[0].id)).toBe(first.json.id)
		// AC4: the classification the user did not fill stays unset.
		expect(rows[0].statutory_discount_classification).toBeNull()
		expect(rows[0].status).toBe("active")
		// A later catalog read lists the same ID (the line keeps it).
		const catalog = await api.call("GET", ITEMS)
		expect(
			(catalog.json.records as any[]).filter(record => String(record.id) === String(first.json.id))
		).toHaveLength(1)
	})

	it("catalog.save quick-create: the same key with a changed body is refused with 409", async () => {
		const name = `INV11 changed ${randomUUID().slice(0, 8)}`
		const body = { mode: "create", quickCreate: true, type: "Service", name, unitPrice: "10.00" }
		const headers = { "idempotency-key": randomUUID() }
		expect((await api.call("POST", ITEMS, body, headers)).status).toBeLessThan(300)
		const changed = await api.call("POST", ITEMS, { ...body, unitPrice: "20.00" }, headers)
		expect(changed.status).toBe(409)
		expect(messageOf(changed.json)).toMatch(/different details/)
		expect(await itemsNamed(name)).toHaveLength(1)
	})

	it("a user without the Products and Services page is refused with 403 and audited once (AC3)", async () => {
		const { call, user } = await backend.signIn(demoAccount(STAFF))
		const name = `INV11 refused ${randomUUID().slice(0, 8)}`
		const answer = await call("POST", ITEMS, {
			mode: "create",
			quickCreate: true,
			type: "Service",
			name,
		})
		expect(answer.status).toBe(403)
		expect(
			Number(
				(await db.query("SELECT count(*) AS n FROM products_services WHERE name = $1", [name]))
					.rows[0].n
			)
		).toBe(0)
		const rows = (
			await db.query(
				`SELECT action, module, user_id, new_values FROM audit_logs
				 WHERE id > $1 AND module = 'setup' AND user_id = $2 AND new_values->>'path' = $3
				 ORDER BY id`,
				[firstAuditId, user.id, ITEMS_PATH]
			)
		).rows
		expect(rows).toHaveLength(1)
		expect(rows[0].new_values).toMatchObject({
			outcome: "denied",
			status: 403,
			method: "POST",
			path: ITEMS_PATH,
			requiredPages: ["/accounting/products-services"],
		})
		// Reading the catalog for the item picker still works.
		expect((await call("GET", ITEMS)).status).toBe(200)
	})

	it("logs no errors while running", () => {
		expect(backend.logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
