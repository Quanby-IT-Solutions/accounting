/**
 * SET-9 write register: `user.create` and `user.update` with an
 * `Idempotency-Key`. The app does not resend them automatically; this shows a
 * manual retry of the same intent takes effect once. Runs only through the
 * harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const ADMIN = "admin@south.demo.quanby.example"

describe("Staff account writes with an Idempotency-Key (SET-9, e2e)", () => {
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

	it("user.create and user.update replay the stored answer and write once", async () => {
		const branches = await api.call("GET", "/branch-workspaces")
		const email = `set9-replay-${randomUUID().slice(0, 8)}@south.demo.quanby.example`
		const body = {
			email,
			name: "SET-9 Replay Staff",
			password: `Aa1!-${randomUUID()}`,
			role: "accountant",
			branchId: branches.json?.branches?.[0]?.id,
		}
		const headers = { "idempotency-key": randomUUID() }
		const first = await api.call("POST", "/users", body, headers)
		expect(first.status).toBeLessThan(300)
		const replay = await api.call("POST", "/users", body, headers)
		expect(replay.status).toBe(first.status)
		expect(replay.json).toEqual(first.json)
		expect(
			Number(
				(await db.query("SELECT count(*) AS n FROM users WHERE email = $1", [email])).rows[0].n
			)
		).toBe(1)
		const changed = await api.call("POST", "/users", { ...body, name: "Different" }, headers)
		expect(changed.status).toBe(409)

		const updateHeaders = { "idempotency-key": randomUUID() }
		const path = `/users/${first.json.id}`
		const updatedAt = async () =>
			(await db.query("SELECT updated_at FROM users WHERE email = $1", [email])).rows[0].updated_at
		const saved = await api.call("PATCH", path, { isSuspended: true }, updateHeaders)
		expect(saved.status).toBeLessThan(300)
		const afterSave = await updatedAt()
		const again = await api.call("PATCH", path, { isSuspended: true }, updateHeaders)
		expect(again.json).toEqual(saved.json)
		expect(await updatedAt()).toEqual(afterSave)
	})
})
