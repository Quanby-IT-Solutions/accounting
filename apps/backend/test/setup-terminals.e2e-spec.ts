/**
 * SET-6 (G08, P09, P15). The terminal save against the real backend:
 *
 *   - `branchId` links the terminal, survives a branch rename, and a stale
 *     name sent with it is refused with nothing written
 *   - a production terminal without registration details and a duplicate MIN
 *     are refused
 *   - read-only workspace, no write authority and no page grant: 403, nothing
 *     written, audited once (module `setup`)
 *   - write register: the same `Idempotency-Key` never creates a second
 *     terminal, and a changed body with it is refused
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { randomUUID } from "node:crypto"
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
	email: "set6-viewer@sandbox.demo.quanby.example",
	password: `Set6-${Math.random().toString(36).slice(2)}-Viewer!9`,
}
const ROUTE = "/workspace-data/pos-terminals"
const PATH = `/api/v1${ROUTE}`

const terminal = (code: string, extra: Record<string, unknown> = {}) => ({
	mode: "create",
	status: "Draft",
	terminalCode: code,
	machineIdentificationNo: `${code}-MIN`,
	serialNo: `${code}-SN`,
	model: "",
	softwareVersion: "",
	permitToUseNo: "",
	accreditationNo: "",
	trainingMode: "Enabled",
	onlineStatus: "Offline",
	notes: "",
	...extra,
})

describe("POS terminals (SET-6, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let api: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let branch: { id: number; name: string }
	let firstAuditId = 0
	let clientId = ""

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		const platform = await backend.signIn(demoAccount("platform@demo.quanby.example"))
		const client = await platform.call("POST", "/client-workspaces", {
			legalName: "SET-6 Client Demo",
		})
		clientId = client.json?.id ?? client.json?.companyId
		const branches = await platform.call("GET", "/branch-workspaces")
		const headOffice = branches.json?.branches?.find((item: any) => item.isHeadOffice)
		const viewer = await platform.call("POST", "/users", {
			email: VIEWER.email,
			name: "SET-6 Read-only Viewer",
			password: VIEWER.password,
			isAdmin: false,
			role: "accountant",
			branchId: headOffice.id,
		})
		const viewerId = viewer.json?.id
		expect(viewerId).toEqual(expect.any(String))
		const member = await platform.call("POST", `/client-workspaces/${clientId}/members`, {
			userId: viewerId,
			role: "viewer",
		})
		expect(member.status).toBeLessThan(300)
		// Harness only: finish the forced password change, take South staff's
		// write authority and North staff's terminal page grant.
		await db.query("UPDATE users SET must_change_password = false WHERE email = $1", [VIEWER.email])
		await db.query(
			`UPDATE users SET role = 'super_administrator', "isAdmin" = false WHERE email = $1`,
			[SOUTH_STAFF]
		)
		await db.query(
			`DELETE FROM user_page_access WHERE route_path = '/accounting/pos-terminals'
			 AND user_id = (SELECT id FROM users WHERE email = $1)`,
			[STAFF]
		)
		await backend.start([PLATFORM_DEMO_USER_ID, viewerId])
		api = await backend.signIn(demoAccount(ADMIN))
		branch = (
			await db.query(
				`SELECT id, name FROM branches WHERE company_id = $1 AND is_active AND status = 'active'
				 ORDER BY is_head_office DESC, id LIMIT 1`,
				[api.user.companyId]
			)
		).rows[0]
		firstAuditId = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
	}, 600_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	const stored = async (code: string) =>
		(
			await db.query(
				"SELECT id, branch_id, status FROM pos_terminals WHERE terminal_code = $1 ORDER BY id",
				[code]
			)
		).rows
	const seriesCount = async () =>
		Number((await db.query("SELECT count(*) AS n FROM document_series")).rows[0].n)

	it("links by branch ID, keeps the link over a rename and refuses a stale name", async () => {
		const series = await seriesCount()
		const created = await api.call("POST", ROUTE, terminal("SET6-ID", { branchId: branch.id }))
		expect(created.status).toBeLessThan(300)
		const [row] = await stored("SET6-ID")
		expect(row.branch_id).toBe(branch.id)
		// A terminal save never creates a series.
		expect(await seriesCount()).toBe(series)

		await db.query("UPDATE branches SET name = $2 WHERE id = $1", [branch.id, "SET-6 Renamed"])
		try {
			const edit = terminal("SET6-ID", {
				mode: "edit",
				id: String(row.id),
				branchId: branch.id,
				model: "T2",
			})
			const stale = await api.call("POST", ROUTE, { ...edit, branch: branch.name })
			expect(stale.status).toBe(400)
			expect((await api.call("POST", ROUTE, edit)).status).toBeLessThan(300)
			expect((await stored("SET6-ID"))[0].branch_id).toBe(branch.id)
		} finally {
			await db.query("UPDATE branches SET name = $2 WHERE id = $1", [branch.id, branch.name])
		}
	})

	it("refuses a production terminal without registration details and a duplicate MIN", async () => {
		const production = terminal("SET6-PROD", {
			branch: branch.name,
			status: "Active",
			trainingMode: "Disabled",
		})
		expect((await api.call("POST", ROUTE, production)).status).toBe(400)
		expect(await stored("SET6-PROD")).toHaveLength(0)

		const first = terminal("SET6-MIN", { branch: branch.name })
		expect((await api.call("POST", ROUTE, first)).status).toBeLessThan(300)
		const duplicate = await api.call("POST", ROUTE, {
			...terminal("SET6-MIN2", { branch: branch.name }),
			machineIdentificationNo: first.machineIdentificationNo,
		})
		expect(duplicate.status).toBe(409)
		expect(await stored("SET6-MIN2")).toHaveLength(0)
	})

	it("write register: one key creates one terminal; a changed body is refused", async () => {
		const body = terminal("SET6-REPLAY", { branchId: branch.id })
		const headers = { "idempotency-key": randomUUID() }
		expect((await api.call("POST", ROUTE, body, headers)).status).toBeLessThan(300)
		// This route sends its own answer, so the receipt may hold none: a replay
		// is either the stored answer or 409, and never a second row. The app
		// does not resend it automatically.
		const replay = await api.call("POST", ROUTE, body, headers)
		expect(replay.status === 409 || replay.status < 300).toBe(true)
		const changed = await api.call("POST", ROUTE, { ...body, model: "changed" }, headers)
		expect(changed.status).toBe(409)
		expect(await stored("SET6-REPLAY")).toHaveLength(1)
	})

	async function refused(
		account: Account,
		expected: { message?: string; reason?: string },
		prepare?: (call: any) => Promise<void>
	) {
		const { call, user } = await backend.signIn(account)
		if (prepare) await prepare(call)
		const answer = await call("POST", ROUTE, terminal("SET6-REFUSED", { branchId: branch.id }))
		expect(answer.status).toBe(403)
		if (expected.message) expect(messageOf(answer.json)).toBe(expected.message)
		expect(await stored("SET6-REFUSED")).toHaveLength(0)
		const rows = (
			await db.query(
				`SELECT action, module, entity_name, company_id, new_values FROM audit_logs
				 WHERE id > $1 AND module = 'setup' AND user_id = $2 AND new_values->>'path' = $3`,
				[firstAuditId, user.id, PATH]
			)
		).rows
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({
			action: "update",
			module: "setup",
			entity_name: "POS terminal",
		})
		expect(rows[0].new_values).toMatchObject({ outcome: "denied", status: 403, method: "POST" })
		expect(rows[0].new_values.reason).toBe(expected.reason)
		return rows
	}

	it("a read-only client workspace cannot save a terminal; the refusal is audited", async () => {
		const rows = await refused(
			{ email: VIEWER.email, password: VIEWER.password },
			{ message: "This client workspace is read-only", reason: "read_only_workspace" },
			async call => {
				expect(
					(await call("POST", "/client-workspaces/switch", { companyId: clientId })).status
				).toBeLessThan(300)
				expect((await call("GET", ROUTE)).status).toBe(200)
			}
		)
		expect(rows[0].company_id).toBe(clientId)
	})

	it("a user without write authority cannot save a terminal; the refusal is audited", async () => {
		await refused(demoAccount(SOUTH_STAFF), {
			message: "This account has read-only company access",
			reason: "read_only_company_access",
		})
	})

	it("a user without the terminal page grant is refused and audited", async () => {
		await refused(demoAccount(STAFF), {})
	})

	it("logs no errors while running", () => {
		expect(backend.logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
