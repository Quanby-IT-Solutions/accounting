/**
 * WSP-1 (M04, P02): switching the seller from a native client.
 *
 * The real built backend against the harness database and a cookie-only
 * client that sends the API host as `Origin`, like the Flutter app. A user
 * without `workspace.company.switch` who sends a switch anyway is refused
 * with 403, the refusal is audited in `audit_logs`, and the session stays in
 * its company. audit_logs is append-only; the harness database is thrown
 * away after the run.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process"
import { randomBytes } from "node:crypto"
import fs from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { Client } from "pg"

const REPO_ROOT = path.resolve(__dirname, "../../..")
const MAIN = path.join(REPO_ROOT, "apps/backend/dist/main.js")
const CREDENTIALS = path.join(REPO_ROOT, "packages/e2e-web/.auth/demo-accounts.json")
const STAFF = "branch-1@north.demo.quanby.example"
const OTHER_COMPANY_ADMIN = "admin@south.demo.quanby.example"

type Demo = { email: string; password: string }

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

describe("Native workspace switch (WSP-1, e2e)", () => {
	const harness = process.env.E2E_HARNESS_DATABASE_URL!
	const db = new Client({ connectionString: harness })
	const logs: string[] = []
	// audit_logs.created_at has no time zone, so rows are found by id.
	let firstAuditId = 0
	let server: ChildProcess | undefined
	let base = ""
	let origin = ""
	let cwd = ""
	let storage = ""

	beforeAll(async () => {
		// Always (turbo caches it): a stale dist/ would test old code.
		const build = spawnSync("pnpm", ["turbo", "run", "build", "--filter=@repo/backend"], {
			cwd: REPO_ROOT,
			stdio: "inherit",
		})
		if (build.status !== 0 || !fs.existsSync(MAIN)) throw new Error("backend build failed")
		await db.connect()
		firstAuditId = Number(
			(await db.query<{ max: string | null }>("SELECT max(id) AS max FROM audit_logs")).rows[0]
				?.max ?? 0
		)
		const port = await freePort()
		base = `http://127.0.0.1:${port}`
		origin = `http://localhost:${port}`
		cwd = fs.mkdtempSync(path.join(os.tmpdir(), "wsp1-backend-"))
		storage = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "wsp1-storage-")))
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
		return {
			status: response.status,
			body: text ? (JSON.parse(text) as Record<string, any>) : null,
		}
	}
	const signIn = (account: Demo, jar: Jar = new Map()) =>
		call("POST", "/api/v1/auth/sign-in/email", jar, {
			email: account.email,
			password: account.password,
		}).then(result => ({ ...result, jar }))
	const message = (body: Record<string, any> | null) => body?.message ?? body?.error?.message

	async function companyOf(email: string) {
		const row = await db.query<{ id: string; company_id: string }>(
			"SELECT id, company_id FROM users WHERE email = $1",
			[email]
		)
		return row.rows[0]!
	}

	it("refuses a switch from a user without workspace.company.switch, audits it, and keeps the session's company", async () => {
		const staff = await companyOf(STAFF)
		const foreign = await companyOf(OTHER_COMPANY_ADMIN)
		expect(foreign.company_id).not.toBe(staff.company_id)

		const { status, jar } = await signIn(demoAccount(STAFF))
		expect(status).toBe(200)
		const before = await call("GET", "/api/v1/auth/get-session?disableRefresh=true", jar)
		expect(before.body?.user?.companyId).toBe(staff.company_id)
		expect(before.body?.user?.isFirmAdmin).not.toBe(true)

		const denied = await call("POST", "/api/v1/client-workspaces/switch", jar, {
			companyId: foreign.company_id,
		})
		expect(denied.status).toBe(403)
		expect(JSON.stringify(denied.body)).not.toContain(foreign.company_id)

		// The session did not move.
		const after = await call("GET", "/api/v1/auth/get-session?disableRefresh=true", jar)
		expect(after.status).toBe(200)
		expect(after.body?.user?.companyId).toBe(staff.company_id)
		const session = await db.query<{ active_company_id: string | null }>(
			"SELECT active_company_id FROM sessions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1",
			[staff.id]
		)
		expect(session.rows[0]?.active_company_id ?? null).toBeNull()

		// The refusal is in audit_logs, in the caller's home company.
		const audit = await db.query<{
			company_id: string
			user_id: string
			action: string
			entity_id: string
			new_values: Record<string, unknown>
		}>(
			`SELECT company_id, user_id, action::text AS action, entity_id, new_values FROM audit_logs
			 WHERE module = 'client-workspaces' AND activity = 'Denied workspace switch'
			 AND user_id = $1 AND id > $2`,
			[staff.id, firstAuditId]
		)
		expect(audit.rows).toHaveLength(1)
		expect(audit.rows[0]).toMatchObject({
			company_id: staff.company_id,
			user_id: staff.id,
			action: "update",
			entity_id: foreign.company_id,
		})
		expect(audit.rows[0]!.new_values).toMatchObject({
			outcome: "denied",
			status: 403,
			requestedCompanyId: foreign.company_id,
			homeCompanyId: staff.company_id,
		})

		// No "switched" audit row was written for the refusal.
		const switched = await db.query(
			`SELECT 1 FROM audit_logs WHERE module = 'client-workspaces'
			 AND activity = 'Switched active workspace for this session' AND user_id = $1 AND id > $2`,
			[staff.id, firstAuditId]
		)
		expect(switched.rows).toHaveLength(0)
	})

	it("keeps an invalid switch body a 400 with no audit row", async () => {
		const staff = await companyOf(STAFF)
		const denials = async () =>
			Number(
				(
					await db.query<{ n: string }>(
						`SELECT count(*) AS n FROM audit_logs WHERE module = 'client-workspaces'
						 AND activity = 'Denied workspace switch' AND user_id = $1 AND id > $2`,
						[staff.id, firstAuditId]
					)
				).rows[0]!.n
			)
		const before = await denials()
		const { jar } = await signIn(demoAccount(STAFF))
		const bad = await call("POST", "/api/v1/client-workspaces/switch", jar, {
			companyId: "x",
			sessionId: "someone-else",
		})
		expect(bad.status).toBe(400)
		// Only a refusal is audited; a malformed request is not.
		expect(await denials()).toBe(before)
	})

	it("a permitted switch is idempotent: repeated, it succeeds and the session stays put", async () => {
		const staff = await companyOf(STAFF)
		const { jar } = await signIn(demoAccount(STAFF))
		for (let attempt = 0; attempt < 2; attempt++) {
			const own = await call("POST", "/api/v1/client-workspaces/switch", jar, {
				companyId: staff.company_id,
			})
			expect(own.status).toBeLessThan(300)
			expect(own.body?.companyId).toBe(staff.company_id)
		}
		const session = await db.query<{ active_company_id: string | null }>(
			"SELECT active_company_id FROM sessions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1",
			[staff.id]
		)
		// The home company is stored as "no active client".
		expect(session.rows[0]?.active_company_id ?? null).toBeNull()
		const after = await call("GET", "/api/v1/auth/get-session?disableRefresh=true", jar)
		expect(after.body?.user?.companyId).toBe(staff.company_id)
	})

	it("a refused switch, repeated, is refused and audited every time and never moves the session", async () => {
		const staff = await companyOf(STAFF)
		const foreign = await companyOf(OTHER_COMPANY_ADMIN)
		const before = Number(
			(
				await db.query<{ n: string }>(
					`SELECT count(*) AS n FROM audit_logs WHERE module = 'client-workspaces'
					 AND activity = 'Denied workspace switch' AND user_id = $1 AND id > $2`,
					[staff.id, firstAuditId]
				)
			).rows[0]!.n
		)
		const { jar } = await signIn(demoAccount(STAFF))
		for (let attempt = 0; attempt < 2; attempt++) {
			const denied = await call("POST", "/api/v1/client-workspaces/switch", jar, {
				companyId: foreign.company_id,
			})
			expect(denied.status).toBe(403)
		}
		const rows = await db.query<{ n: string }>(
			`SELECT count(*) AS n FROM audit_logs WHERE module = 'client-workspaces'
			 AND activity = 'Denied workspace switch' AND user_id = $1 AND id > $2`,
			[staff.id, firstAuditId]
		)
		expect(Number(rows.rows[0]!.n)).toBe(before + 2)
		const after = await call("GET", "/api/v1/auth/get-session?disableRefresh=true", jar)
		expect(after.body?.user?.companyId).toBe(staff.company_id)
	})

	it("logs no server error or warning, at start or for the refusal", () => {
		expect(logs.filter(line => /\b(ERROR|WARN)\b/.test(line))).toEqual([])
	})

	it("still binds the workspace context on every API route", async () => {
		// WorkspaceContextMiddleware runs before the guard; without it the
		// session's workspace facts are missing from get-session.
		const { jar } = await signIn(demoAccount(STAFF))
		const session = await call("GET", "/api/v1/auth/get-session?disableRefresh=true", jar)
		expect(session.status).toBe(200)
		const routes = await call("GET", "/api/v1/workspace-data/route-access", jar)
		expect(routes.status).toBe(200)
		expect(Array.isArray(routes.body?.allowedRoutes)).toBe(true)
	})
})
