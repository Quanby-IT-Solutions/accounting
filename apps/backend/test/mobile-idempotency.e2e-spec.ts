/**
 * WSP-3 (P08, P09, PRD D15). The mobile write register
 * (apps/mobile/docs/write-operations.md): every write the app may retry
 * automatically is proven replay-safe here, against the real backend and its
 * global IdempotencyInterceptor. The app sends `Idempotency-Key: <uuid>`,
 * one per intent.
 *
 *   - Same key, same request: the stored answer comes back and the write
 *     takes effect once.
 *   - Same key, different request: 409, and nothing changes.
 *   - A new key is a new intent.
 *
 * Rows so far: setup.skipStep, setup.finishOnboarding, setup.saveCompany, customer.save, catalog.save
 * (SET-1). Each later write
 * ticket adds its row here before using automatic retry. Runs only through the
 * harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend, messageOf } from "./support/harness-backend"

const ADMIN = "admin@south.demo.quanby.example"

describe("Mobile write register: replay-safe writes (WSP-3, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let api: Awaited<ReturnType<HarnessBackend["signIn"]>>

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		api = await backend.signIn(demoAccount(ADMIN))
	}, 600_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	const progress = async () =>
		(
			await db.query(
				"SELECT skipped_steps, finished_at, updated_at FROM company_onboarding_progress WHERE company_id = $1",
				[api.user.companyId]
			)
		).rows[0]
	const receipts = async () =>
		Number(
			(
				await db.query(
					"SELECT count(*) AS n FROM gam_page_collections WHERE module_key = 'idempotency-receipts'"
				)
			).rows[0].n
		)

	it("setup.skipStep: a replay returns the stored answer and skips once; a changed body is refused", async () => {
		const key = randomUUID()
		const headers = { "idempotency-key": key }
		const before = await receipts()
		const first = await api.call("POST", "/setup/skip-step", { step: "tax" }, headers)
		expect(first.status).toBe(201)
		const afterFirst = await progress()
		expect(afterFirst.skipped_steps).toContain("tax")
		expect(await receipts()).toBe(before + 1)

		// The response was lost; the app retries the same intent.
		const replay = await api.call("POST", "/setup/skip-step", { step: "tax" }, headers)
		expect(replay.status).toBe(201)
		expect(replay.json).toEqual(first.json)
		// Replayed from the receipt: the row was not written again.
		expect((await progress()).updated_at).toEqual(afterFirst.updated_at)
		expect(await receipts()).toBe(before + 1)

		const changed = await api.call("POST", "/setup/skip-step", { step: "template" }, headers)
		expect(changed.status).toBe(409)
		expect(messageOf(changed.json)).toBe(
			"This offline operation was already used with different details."
		)
		expect((await progress()).skipped_steps).not.toContain("template")
	})

	it("setup.finishOnboarding: a replay returns the stored answer; the finish time is set once", async () => {
		const headers = { "idempotency-key": randomUUID() }
		const first = await api.call("POST", "/setup/finish-onboarding", {}, headers)
		expect(first.status).toBe(201)
		expect(first.json).toMatchObject({ ok: true, onboardingFinished: true })
		const finishedAt = (await progress()).finished_at
		expect(finishedAt).not.toBeNull()

		const replay = await api.call("POST", "/setup/finish-onboarding", {}, headers)
		expect(replay.status).toBe(201)
		expect(replay.json).toEqual(first.json)
		expect((await progress()).finished_at).toEqual(finishedAt)

		// A new key is a new intent; finishing again keeps the first time.
		const again = await api.call(
			"POST",
			"/setup/finish-onboarding",
			{},
			{ "idempotency-key": randomUUID() }
		)
		expect(again.status).toBe(201)
		expect((await progress()).finished_at).toEqual(finishedAt)
	})

	it("setup.saveCompany: a replay returns the stored answer and does not save again; a changed body is refused", async () => {
		const loaded = (await api.call("GET", "/setup/module-records?module=company-profile")).json
			.records[0]
		const { id: _id, referenceNo: _ref, ...record } = loaded
		const body = {
			step: "company",
			draft: { ...record, tin: "123-456-702-00000", tradeName: "South Replay Check" },
		}
		const headers = { "idempotency-key": randomUUID() }
		const updatedAt = async () =>
			(await db.query("SELECT updated_at FROM companies WHERE id = $1", [api.user.companyId]))
				.rows[0].updated_at
		const first = await api.call("POST", "/setup/save-step", body, headers)
		expect(first.status).toBe(201)
		const afterFirst = await updatedAt()
		const replay = await api.call("POST", "/setup/save-step", body, headers)
		expect(replay.status).toBe(201)
		expect(replay.json).toEqual(first.json)
		expect(await updatedAt()).toEqual(afterFirst)
		const changed = await api.call(
			"POST",
			"/setup/save-step",
			{ ...body, draft: { ...body.draft, tradeName: "Different" } },
			headers
		)
		expect(changed.status).toBe(409)
		expect(await updatedAt()).toEqual(afterFirst)
	})

	it("customer.save (SET-7): a replay returns the stored answer and creates one customer; a changed body is refused", async () => {
		const customerNo = `SET7-REPLAY-${randomUUID().slice(0, 8)}`
		const body = {
			mode: "create",
			status: "Active",
			customerNo,
			type: "Company",
			name: "SET-7 Replay Buyer",
			tin: "123-456-789-00000",
			email: "replay@example.com",
			phone: "09170000000",
			address: "Replay Street",
			creditLimit: "0.00",
			arStatus: "Cash Only",
		}
		const headers = { "idempotency-key": randomUUID() }
		const count = async () =>
			Number(
				(
					await db.query(
						"SELECT count(*) AS n FROM customers WHERE company_id = $1 AND customer_no = $2",
						[api.user.companyId, customerNo]
					)
				).rows[0].n
			)
		const first = await api.call("POST", "/workspace-data/customers", body, headers)
		expect(first.status).toBeLessThan(300)
		expect(await count()).toBe(1)
		const replay = await api.call("POST", "/workspace-data/customers", body, headers)
		expect(replay.status).toBe(first.status)
		expect(replay.json).toEqual(first.json)
		expect(await count()).toBe(1)
		const changed = await api.call(
			"POST",
			"/workspace-data/customers",
			{ ...body, name: "Different" },
			headers
		)
		expect(changed.status).toBe(409)
		expect(await count()).toBe(1)
	})

	it("catalog.save (SET-8): a replay returns the stored answer and creates one item; a changed body is refused", async () => {
		const sku = `SET8-REPLAY-${randomUUID().slice(0, 8)}`
		const body = {
			mode: "create",
			status: "Active",
			type: "Service",
			sku,
			name: "SET-8 Replay Service",
			description: "SET-8 Replay Service",
			unit: "hour",
			unitPrice: "100.00",
			cost: "0.00",
			discountable: "No",
			isFood: "No",
		}
		const headers = { "idempotency-key": randomUUID() }
		const count = async () =>
			Number(
				(
					await db.query(
						"SELECT count(*) AS n FROM products_services WHERE company_id = $1 AND sku = $2",
						[api.user.companyId, sku]
					)
				).rows[0].n
			)
		const first = await api.call("POST", "/workspace-data/products-services", body, headers)
		expect(first.status).toBeLessThan(300)
		expect(await count()).toBe(1)
		const replay = await api.call("POST", "/workspace-data/products-services", body, headers)
		expect(replay.status).toBe(first.status)
		expect(replay.json).toEqual(first.json)
		expect(await count()).toBe(1)
		const changed = await api.call(
			"POST",
			"/workspace-data/products-services",
			{ ...body, unitPrice: "200.00" },
			headers
		)
		expect(changed.status).toBe(409)
		expect(await count()).toBe(1)
	})

	it("logs no errors while running", () => {
		expect(backend.logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
