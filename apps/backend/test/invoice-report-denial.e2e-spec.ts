/**
 * DSH-1 (P15): the dashboard report from a native client.
 *
 * The real built backend against the harness database and a cookie-only
 * client that sends the API host as `Origin`, like the Flutter app. A user
 * with the report's page grant gets the totals; a user without it is refused
 * with 403 and the refusal is audited in `audit_logs` (opt-in
 * `@AuditPageDenial` on the invoice-reports controller). Other page-guarded
 * endpoints still write nothing. The harness database is thrown away after
 * the run.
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
const ADMIN = "admin@north.demo.quanby.example"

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

describe("Dashboard report access (DSH-1, e2e)", () => {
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
		cwd = fs.mkdtempSync(path.join(os.tmpdir(), "dsh1-backend-"))
		storage = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dsh1-storage-")))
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

	const user = async (email: string) =>
		(
			await db.query<{ id: string; company_id: string; is_admin: boolean; role: string }>(
				`SELECT id, company_id, "isAdmin" AS is_admin, role FROM users WHERE email = $1`,
				[email]
			)
		).rows[0]!
	const denials = async (userId: string, module: string) =>
		(
			await db.query<{
				company_id: string
				user_id: string
				action: string
				module: string
				new_values: Record<string, unknown>
			}>(
				`SELECT company_id, user_id, action::text AS action, module, new_values FROM audit_logs
				 WHERE module = $1 AND user_id = $2 AND id > $3 ORDER BY id`,
				[module, userId, firstAuditId]
			)
		).rows
	const period = "from=2026-12-01&to=2026-12-10"

	it("a user with the report grant gets the totals as decimal strings, and nothing is audited", async () => {
		const admin = await user(ADMIN)
		const { status, jar } = await signIn(demoAccount(ADMIN))
		expect(status).toBe(200)
		const report = await call("GET", `/api/v1/invoice-reports?${period}`, jar)
		expect(report.status).toBe(200)
		const totals = report.body?.totals as Record<string, unknown>
		for (const key of [
			"originalInvoiced",
			"credits",
			"netInvoiced",
			"outstanding",
			"tenderRefunds",
		])
			expect(totals[key]).toMatch(/^\d+\.\d{2}$/)
		expect(await denials(admin.id, "invoice-reports")).toHaveLength(0)
	})

	it("a user without it is refused with 403 and the refusal is audited once, in their company", async () => {
		const staff = await user(STAFF)
		expect(staff.is_admin).toBe(false)
		// Take away every grant that opens the report (harness database only).
		await db.query(
			`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])`,
			[
				staff.id,
				[
					"/accounting/sales-invoice",
					"/accounting/sales-invoice-official-receipt",
					"/accounting/manual-invoices",
				],
			]
		)
		const { status, jar } = await signIn(demoAccount(STAFF))
		expect(status).toBe(200)

		const denied = await call("GET", `/api/v1/invoice-reports?${period}`, jar)
		expect(denied.status).toBe(403)
		expect(denied.body?.totals).toBeUndefined()

		const rows = await denials(staff.id, "invoice-reports")
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({
			company_id: staff.company_id,
			user_id: staff.id,
			action: "read",
			module: "invoice-reports",
		})
		expect(rows[0]!.new_values).toMatchObject({
			outcome: "denied",
			status: 403,
			method: "GET",
			path: "/api/v1/invoice-reports",
			requiredPages: ["/accounting/sales-invoice"],
		})
		// The query string (dates, search) is not stored.
		expect(JSON.stringify(rows[0]!.new_values)).not.toContain("2026-12-01")

		// Opt-in only: an unmarked endpoint refused by the same guard writes no row.
		const other = await call("GET", "/api/v1/einvoice/manual-invoices", jar)
		expect(other.status).toBe(403)
		expect(await denials(staff.id, "einvoice-functional")).toHaveLength(0)
		const all = await db.query(
			"SELECT 1 FROM audit_logs WHERE user_id = $1 AND id > $2 AND new_values->>'outcome' = 'denied'",
			[staff.id, firstAuditId]
		)
		expect(all.rows).toHaveLength(1)
	})

	it("logs no errors while running", () => {
		expect(logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
