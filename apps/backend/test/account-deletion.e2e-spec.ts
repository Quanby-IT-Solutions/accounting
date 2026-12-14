/**
 * ACC-5B: self-service account deletion request.
 *
 * The real built backend against the harness database, with a cookie-only
 * client that sends the API host as `Origin`, like the Flutter app.
 * Every user, session, page grant and budget row the spec changes is
 * restored afterwards.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process"
import { createHash, randomBytes } from "node:crypto"
import fs from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { Client } from "pg"

const REPO_ROOT = path.resolve(__dirname, "../../..")
const MAIN = path.join(REPO_ROOT, "apps/backend/dist/main.js")
const CREDENTIALS = path.join(REPO_ROOT, "packages/e2e-web/.auth/demo-accounts.json")
const STAFF = "branch-1@south.demo.quanby.example"
const NORTH_ADMIN = "admin@north.demo.quanby.example"
const NORTH_STAFF = "branch-1@north.demo.quanby.example"
const NORTH_HEAD_OFFICE = "head-office@north.demo.quanby.example"
const SOUTH_ADMIN = "admin@south.demo.quanby.example"

type Demo = { email: string; password: string }
type UserSnapshot = Record<string, unknown> & { id: string }

function demoAccount(email: string): Demo {
	const file = JSON.parse(fs.readFileSync(CREDENTIALS, "utf8")) as { accounts: Demo[] }
	const account = file.accounts.find(item => item.email === email)
	if (!account) throw new Error(`${email} is not in the harness seed`)
	return account
}

function freePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const server = net.createServer()
		server.once("error", reject)
		server.listen(0, "127.0.0.1", () => {
			const { port } = server.address() as net.AddressInfo
			server.close(() => resolve(port))
		})
	})
}

/** The `verifications` row of the deletion budget for one user. */
function budgetIdentifier(userId: string) {
	return `security-reset-limit:${createHash("sha256")
		.update(`account-deletion-user:${userId}`)
		.digest("hex")}`
}

const USER_COLUMNS =
	'id, company_id, "isAdmin" AS is_admin, is_suspended, updated_at, phone_number, address, nationality, birthdate, gender, image, name, email, fullname, branch_id'

describe("Account deletion request (ACC-5B, e2e)", () => {
	const harness = process.env.E2E_HARNESS_DATABASE_URL!
	const db = new Client({ connectionString: harness })
	const logs: string[] = []
	const savedUsers = new Map<string, UserSnapshot>()
	const savedGrants: { userId: string; routePath: string }[] = []
	const addedGrants: { userId: string; routePath: string }[] = []
	let server: ChildProcess | undefined
	let base = ""
	let origin = ""
	let cwd = ""
	let storage = ""

	async function userRow(email: string): Promise<UserSnapshot> {
		const result = await db.query<UserSnapshot>(
			`SELECT ${USER_COLUMNS} FROM users WHERE email = $1`,
			[email]
		)
		return result.rows[0]!
	}

	/** Keep the first snapshot of a user so afterAll can put it back. */
	async function save(email: string) {
		const row = await userRow(email)
		if (!savedUsers.has(row.id)) savedUsers.set(row.id, row)
		return row
	}

	/** The demo seed grants staff no `/account` page; add it for this spec only. */
	async function grantAccountPage(userId: string) {
		const added = await db.query(
			"INSERT INTO user_page_access (user_id, route_path) VALUES ($1, '/account') ON CONFLICT DO NOTHING RETURNING route_path",
			[userId]
		)
		if (added.rowCount) addedGrants.push({ userId, routePath: "/account" })
	}

	async function saveCompany(companyId: string) {
		const rows = await db.query<UserSnapshot>(
			`SELECT ${USER_COLUMNS} FROM users WHERE company_id = $1`,
			[companyId]
		)
		for (const row of rows.rows) if (!savedUsers.has(row.id)) savedUsers.set(row.id, row)
		return rows.rows
	}

	beforeAll(async () => {
		// Always (turbo caches it): a stale dist/ would test old code.
		const build = spawnSync("pnpm", ["turbo", "run", "build", "--filter=@repo/backend"], {
			cwd: REPO_ROOT,
			stdio: "inherit",
		})
		if (build.status !== 0 || !fs.existsSync(MAIN)) throw new Error("backend build failed")
		await db.connect()
		const port = await freePort()
		base = `http://127.0.0.1:${port}`
		origin = `http://localhost:${port}`
		cwd = fs.mkdtempSync(path.join(os.tmpdir(), "acc5b-backend-"))
		storage = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "acc5b-storage-")))
		server = spawn(process.execPath, [MAIN], {
			cwd,
			stdio: ["ignore", "pipe", "pipe"],
			env: {
				PATH: process.env.PATH,
				HOME: process.env.HOME,
				NODE_ENV: "development",
				PORT: String(port),
				DATABASE_URL: harness,
				DB_SSL_MODE: process.env.DB_SSL_MODE,
				DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT: process.env.DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT,
				DEPLOYMENT_MODE: "onpremise",
				BACKGROUND_JOBS_ENABLED: "false",
				CORS_ORIGINS: origin,
				BETTER_AUTH_TRUSTED_ORIGINS: origin,
				BETTER_AUTH_URL: origin,
				FRONTEND_URL: origin,
				BETTER_AUTH_SECRET: randomBytes(32).toString("base64"),
				FILE_STORAGE_MODE: "local",
				LOCAL_STORAGE_PATH: storage,
			},
		})
		const keep = (chunk: Buffer) => logs.push(...chunk.toString().split(/\r?\n/).filter(Boolean))
		server.stdout?.on("data", keep)
		server.stderr?.on("data", keep)
		const deadline = Date.now() + 120_000
		while (Date.now() < deadline) {
			if (server.exitCode !== null) break
			try {
				if ((await fetch(`${base}/api/v1/health`)).status < 500) break
			} catch {
				// not listening yet
			}
			await new Promise(resolve => setTimeout(resolve, 500))
		}
		if (server.exitCode !== null)
			throw new Error(`backend did not start:\n${logs.slice(-30).join("\n")}`)
	}, 300_000)

	afterAll(async () => {
		server?.kill("SIGTERM")
		for (const row of savedUsers.values()) {
			await db.query(
				`UPDATE users SET "isAdmin" = $2, is_suspended = $3, updated_at = $4, phone_number = $5,
				 address = $6, nationality = $7, birthdate = $8, gender = $9, image = $10 WHERE id = $1`,
				[
					row.id,
					row.is_admin,
					row.is_suspended,
					row.updated_at,
					row.phone_number,
					row.address,
					row.nationality,
					row.birthdate,
					row.gender,
					row.image,
				]
			)
			await db.query("DELETE FROM verifications WHERE identifier = $1", [budgetIdentifier(row.id)])
		}
		for (const grant of addedGrants)
			await db.query("DELETE FROM user_page_access WHERE user_id = $1 AND route_path = $2", [
				grant.userId,
				grant.routePath,
			])
		for (const grant of savedGrants)
			await db.query(
				"INSERT INTO user_page_access (user_id, route_path) VALUES ($1, $2) ON CONFLICT DO NOTHING",
				[grant.userId, grant.routePath]
			)
		await db.end()
		for (const dir of [cwd, storage]) if (dir) fs.rmSync(dir, { recursive: true, force: true })
	})

	type Jar = Map<string, string>
	const header = (jar: Jar) => [...jar].map(([name, value]) => `${name}=${value}`).join("; ")
	function absorb(jar: Jar, response: Response) {
		for (const cookie of response.headers.getSetCookie()) {
			const [pair] = cookie.split(";")
			const index = pair!.indexOf("=")
			const name = pair!.slice(0, index)
			const value = pair!.slice(index + 1)
			if (/max-age=0/i.test(cookie) || value === "") jar.delete(name)
			else jar.set(name, value)
		}
	}
	async function call(method: string, route: string, jar: Jar, body?: unknown) {
		const response = await fetch(`${base}${route}`, {
			method,
			headers: {
				origin,
				...(jar.size ? { cookie: header(jar) } : {}),
				...(body === undefined ? {} : { "content-type": "application/json" }),
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		})
		absorb(jar, response)
		const text = await response.text()
		let parsed: Record<string, any> | null = null
		try {
			parsed = text ? (JSON.parse(text) as Record<string, any>) : null
		} catch {
			parsed = { raw: text }
		}
		return { status: response.status, body: parsed }
	}
	async function signIn(account: Demo) {
		const jar: Jar = new Map()
		const result = await call("POST", "/api/v1/auth/sign-in/email", jar, {
			email: account.email,
			password: account.password,
		})
		expect(result.status).toBe(200)
		return jar
	}
	const requestDeletion = (jar: Jar, body: unknown) =>
		call("POST", "/api/v1/account-deletion-requests", jar, body)
	const message = (body: Record<string, any> | null) => body?.message ?? body?.error?.message

	async function countRows(table: "sessions" | "security_events", userId: string) {
		const extra =
			table === "security_events" ? " AND event_type = 'account_deletion_requested'" : ""
		const result = await db.query<{ n: string }>(
			`SELECT count(*) AS n FROM ${table} WHERE user_id = $1${extra}`,
			[userId]
		)
		return Number(result.rows[0]!.n)
	}
	async function deniedAudits(userId: string) {
		const result = await db.query<{ n: string }>(
			"SELECT count(*) AS n FROM audit_logs WHERE user_id = $1 AND module = 'account' AND entity_name = 'Account deletion request'",
			[userId]
		)
		return Number(result.rows[0]!.n)
	}

	it("answers 401 without a session", async () => {
		const result = await requestDeletion(new Map(), { email: "x@example.test", password: "x" })
		expect(result.status).toBe(401)
	})

	it("answers 400 to a malformed body and changes nothing", async () => {
		const account = demoAccount(STAFF)
		const saved = await save(STAFF)
		await grantAccountPage(saved.id)
		const jar = await signIn(account)
		const before = await userRow(STAFF)
		const result = await requestDeletion(jar, { email: "not-an-email" })
		expect(result.status).toBe(400)
		expect((await userRow(STAFF)).is_suspended).toBe(false)
		expect(await countRows("sessions", before.id)).toBeGreaterThan(0)
	})

	it("refuses another user's email or a wrong password with an audited 403", async () => {
		const account = demoAccount(STAFF)
		const saved = await save(STAFF)
		await grantAccountPage(saved.id)
		const jar = await signIn(account)
		const before = await userRow(STAFF)
		const audits = await deniedAudits(before.id)

		const otherEmail = await requestDeletion(jar, {
			email: SOUTH_ADMIN,
			password: account.password,
		})
		expect(otherEmail.status).toBe(403)
		const wrongPassword = await requestDeletion(jar, {
			email: account.email,
			password: `${account.password}-wrong`,
		})
		expect(wrongPassword.status).toBe(403)

		const after = await userRow(STAFF)
		expect(after.is_suspended).toBe(false)
		expect(after.updated_at).toEqual(before.updated_at)
		expect(await countRows("sessions", before.id)).toBeGreaterThan(0)
		expect(await countRows("security_events", before.id)).toBe(0)
		expect(await deniedAudits(before.id)).toBe(audits + 2)
		// The audit never carries the password.
		const stored = await db.query<{ v: string }>(
			"SELECT new_values::text AS v FROM audit_logs WHERE user_id = $1 AND module = 'account'",
			[before.id]
		)
		for (const row of stored.rows) expect(row.v).not.toContain(account.password)
	})

	it("refuses a user without the /account grant with an audited 403", async () => {
		const account = demoAccount(NORTH_STAFF)
		const before = await save(NORTH_STAFF)
		const removed = await db.query<{ route_path: string }>(
			"DELETE FROM user_page_access WHERE user_id = $1 AND route_path = '/account' RETURNING route_path",
			[before.id]
		)
		for (const row of removed.rows)
			savedGrants.push({ userId: before.id, routePath: row.route_path })
		const audits = await deniedAudits(before.id)
		const jar = await signIn(account)

		const result = await requestDeletion(jar, { email: account.email, password: account.password })
		expect(result.status).toBe(403)
		expect((await userRow(NORTH_STAFF)).is_suspended).toBe(false)
		expect(await deniedAudits(before.id)).toBe(audits + 1)
	})

	it("refuses the last administrator of a company that has other active users (409)", async () => {
		const account = demoAccount(NORTH_ADMIN)
		const admin = await save(NORTH_ADMIN)
		const colleagues = await saveCompany(String(admin.company_id))
		// Make the requester the company's only administrator for this test.
		await db.query('UPDATE users SET "isAdmin" = false WHERE company_id = $1 AND id <> $2', [
			admin.company_id,
			admin.id,
		])
		expect(colleagues.some(row => row.id !== admin.id && row.is_suspended === false)).toBe(true)
		const jar = await signIn(account)

		const result = await requestDeletion(jar, { email: account.email, password: account.password })
		expect(result.status).toBe(409)
		expect(message(result.body)).toBe(
			"Make another user an administrator before closing your account."
		)
		expect((await userRow(NORTH_ADMIN)).is_suspended).toBe(false)
		expect(await countRows("security_events", admin.id)).toBe(0)
	})

	it("closes the login: suspended, signed out everywhere, profile cleared, one event (200)", async () => {
		const account = demoAccount(STAFF)
		const before = await save(STAFF)
		await grantAccountPage(before.id)
		await db.query(
			"UPDATE users SET phone_number = '09170000000', address = 'Somewhere', gender = 'female' WHERE id = $1",
			[before.id]
		)
		const jar = await signIn(account)
		await signIn(account) // a second device

		const result = await requestDeletion(jar, {
			email: `  ${account.email.toUpperCase()} `,
			password: account.password,
		})
		expect(result.status).toBe(200)
		expect(result.body).toEqual({ status: "requested" })

		const after = await userRow(STAFF)
		expect(after.is_suspended).toBe(true)
		expect(new Date(String(after.updated_at)).getTime()).toBeGreaterThanOrEqual(
			new Date(String(before.updated_at)).getTime()
		)
		for (const key of ["phone_number", "address", "nationality", "birthdate", "gender", "image"])
			expect(after[key]).toBeNull()
		for (const key of ["name", "email", "fullname", "company_id", "branch_id"])
			expect(after[key]).toEqual(before[key])
		expect(await countRows("sessions", before.id)).toBe(0)

		const events = await db.query<{ ip_address: string | null; details: Record<string, unknown> }>(
			"SELECT ip_address, details FROM security_events WHERE user_id = $1 AND event_type = 'account_deletion_requested'",
			[before.id]
		)
		expect(events.rows).toHaveLength(1)
		expect(events.rows[0]!.ip_address).toBeTruthy()
		expect(events.rows[0]!.details).toEqual({
			action: "deletion_requested",
			source: "self_service",
			companyId: before.company_id,
		})

		// The old session is gone, and signing in fails like any suspended account.
		expect((await call("GET", "/api/v1/branch-workspaces", jar)).status).toBe(401)
		const again = await call("POST", "/api/v1/auth/sign-in/email", new Map(), {
			email: account.email,
			password: account.password,
		})
		expect(again.status).not.toBe(200)
	})

	it("lets the company's only active user close their account (D-4)", async () => {
		const account = demoAccount(SOUTH_ADMIN)
		const admin = await save(SOUTH_ADMIN)
		await saveCompany(String(admin.company_id))
		await db.query("UPDATE users SET is_suspended = true WHERE company_id = $1 AND id <> $2", [
			admin.company_id,
			admin.id,
		])
		const jar = await signIn(account)

		const result = await requestDeletion(jar, { email: account.email, password: account.password })
		expect(result.status).toBe(200)
		expect((await userRow(SOUTH_ADMIN)).is_suspended).toBe(true)
	})

	it("answers 429 to the sixth request in 15 minutes", async () => {
		const account = demoAccount(NORTH_HEAD_OFFICE)
		const before = await save(NORTH_HEAD_OFFICE)
		await grantAccountPage(before.id)
		await db.query("DELETE FROM verifications WHERE identifier = $1", [budgetIdentifier(before.id)])
		const jar = await signIn(account)
		const wrong = { email: account.email, password: `${account.password}-wrong` }
		for (let attempt = 0; attempt < 5; attempt += 1)
			expect((await requestDeletion(jar, wrong)).status).toBe(403)
		expect((await requestDeletion(jar, wrong)).status).toBe(429)
		// Even the right password is refused until the window ends.
		const right = await requestDeletion(jar, { email: account.email, password: account.password })
		expect(right.status).toBe(429)
		expect((await userRow(NORTH_HEAD_OFFICE)).is_suspended).toBe(false)
	})
})
