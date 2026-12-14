/**
 * SET-9 (G08, P15). A forced `users.create` or `users.update` from a session
 * that may not administer staff answers 403, changes nothing and is audited
 * once in `audit_logs` (module `setup`, entity `Staff account`). Runs only
 * through the harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend, type Account } from "./support/harness-backend"

const ADMIN = "admin@north.demo.quanby.example"
const STAFF = "branch-1@north.demo.quanby.example"
const SOUTH_STAFF = "branch-1@south.demo.quanby.example"
const EMAIL = "set9-refused@north.demo.quanby.example"

describe("Staff accounts from a session that may not manage them (SET-9, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let firstAuditId = 0
	let targetId = ""
	let branchId = 0

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		const admin = await backend.signIn(demoAccount(ADMIN))
		const branches = await admin.call("GET", "/branch-workspaces")
		branchId = branches.json?.branches?.[0]?.id
		targetId = (await db.query("SELECT id FROM users WHERE email = $1", [STAFF])).rows[0].id
		// Harness only: take South staff's write authority.
		await db.query(
			`UPDATE users SET role = 'super_administrator', "isAdmin" = false WHERE email = $1`,
			[SOUTH_STAFF]
		)
		firstAuditId = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
	}, 600_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	const snapshot = async () =>
		(
			await db.query(
				"SELECT email, name, is_suspended FROM users WHERE email = ANY($1) ORDER BY email",
				[[EMAIL, STAFF]]
			)
		).rows

	async function refused(account: Account, reason: string | undefined) {
		const { call, user } = await backend.signIn(account)
		const before = await snapshot()
		const create = await call("POST", "/users", {
			email: EMAIL,
			name: "SET-9 Refused",
			password: `Aa1!-${randomUUID()}`,
			role: "accountant",
			branchId,
		})
		const update = await call("PATCH", `/users/${targetId}`, { isSuspended: true })
		expect([create.status, update.status]).toEqual([403, 403])
		expect(await snapshot()).toEqual(before)
		const rows = (
			await db.query(
				`SELECT module, entity_name, new_values FROM audit_logs
				 WHERE id > $1 AND module = 'setup' AND user_id = $2 ORDER BY id`,
				[firstAuditId, user.id]
			)
		).rows
		expect(rows).toHaveLength(2)
		for (const row of rows) {
			expect(row.entity_name).toBe("Staff account")
			expect(row.new_values).toMatchObject({
				outcome: "denied",
				status: 403,
				requiredPages: ["/accounting/user-management"],
			})
			expect(row.new_values.reason).toBe(reason)
		}
	}

	it("refuses and audits an accountant", async () => {
		await refused(demoAccount(STAFF), "administrator_required")
	})

	it("refuses and audits a user without write authority", async () => {
		await refused(demoAccount(SOUTH_STAFF), "read_only_company_access")
	})
})
