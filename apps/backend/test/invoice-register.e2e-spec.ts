/**
 * INV-1: the invoice register from a native client (`salesInvoices.list` in
 * register mode, i.e. with `limit`).
 *
 * The real built backend against the harness database, which this spec
 * fills with a few invoices of each source. Paging, filters and search run
 * in the query; staff stay in their branch; without the Invoice or Credit
 * Memo grant the register is refused with 403 and audited. The harness
 * database is thrown away after the run.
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

describe("Invoice register (INV-1, e2e)", () => {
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
		cwd = fs.mkdtempSync(path.join(os.tmpdir(), "inv1-backend-"))
		storage = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "inv1-storage-")))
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
			await db.query<{
				id: string
				company_id: string
				branch_id: number | null
				is_admin: boolean
			}>(`SELECT id, company_id, branch_id, "isAdmin" AS is_admin FROM users WHERE email = $1`, [
				email,
			])
		).rows[0]!
	const tag = randomBytes(4).toString("hex")
	const ids: Record<string, number> = {}
	let staffBranch = 0
	let otherBranch = 0
	let hasManualSerial = false

	beforeAll(async () => {
		const staff = await user(STAFF)
		staffBranch = staff.branch_id!
		const other = await db.query<{ id: number }>(
			"SELECT id FROM branches WHERE company_id = $1 AND id <> $2 ORDER BY id LIMIT 1",
			[staff.company_id, staffBranch]
		)
		otherBranch = other.rows[0]!.id
		hasManualSerial =
			(
				await db.query(
					"SELECT 1 FROM information_schema.columns WHERE table_name = 'sales_invoice' AND column_name = 'manual_serial'"
				)
			).rows.length === 1
		const insert = async (
			key: string,
			values: {
				branch: number
				invoiceNo: string | null
				status: string
				date: string
				origin?: string
				buyer?: string
				net?: string
				balance?: string
			}
		) => {
			const row = await db.query<{ id: number }>(
				`INSERT INTO sales_invoice (company_id, branch_id, receipt_no, invoice_no, transaction_no, status,
				   transaction_date, record_origin, source_customer_name, net_amount, balance_due)
				 VALUES ($1, $2, $3, $4, $5, $6::transaction_status, $7::timestamp, $8, $9, $10, $11) RETURNING id`,
				[
					staff.company_id,
					values.branch,
					`R-${tag}-${key}`,
					values.invoiceNo,
					`T-${tag}-${key}`,
					values.status,
					values.date,
					values.origin ?? "system_issued",
					values.buyer ?? null,
					values.net ?? "0.00",
					values.balance ?? "0.00",
				]
			)
			ids[key] = row.rows[0]!.id
		}
		await insert("electronic", {
			branch: staffBranch,
			invoiceNo: `0000${tag}`,
			status: "posted",
			date: "2026-11-15 10:00:00",
			net: "1000.50",
			balance: "200.25",
		})
		await insert("draft", {
			branch: staffBranch,
			invoiceNo: null,
			status: "draft",
			date: "2026-11-20 09:00:00",
		})
		await insert("historical", {
			branch: staffBranch,
			invoiceNo: `H-${tag}`,
			status: "posted",
			date: "2025-01-10 00:00:00",
			origin: "historical",
			buyer: `Old Buyer ${tag}`,
		})
		await insert("manual", {
			branch: staffBranch,
			invoiceNo: `M-${tag}`,
			status: "posted",
			date: "2026-11-18 08:00:00",
		})
		if (hasManualSerial)
			await db.query("UPDATE sales_invoice SET manual_serial = $1 WHERE id = $2", [
				`MS-${tag}`,
				ids.manual,
			])
		await insert("otherBranch", {
			branch: otherBranch,
			invoiceNo: `O-${tag}`,
			status: "posted",
			date: "2026-11-16 12:00:00",
		})
	})

	const mine = (rows: Array<Record<string, any>>) =>
		rows.filter(row => String(row.transactionNo ?? "").startsWith(`T-${tag}-`))
	const register = (jar: Jar, query: string) =>
		call("GET", `/api/v1/sales-invoice-official-receipt/invoices?limit=100&${query}`, jar)

	it("pages newest first, with each row's source and buyer, numbers as strings and amounts as decimals", async () => {
		const { jar } = await signIn(demoAccount(ADMIN))
		const all = await register(jar, `search=${tag}`)
		expect(all.status).toBe(200)
		const rows = mine(all.body as any)
		expect(rows.map(row => row.id)).toEqual([
			ids.draft,
			ids.manual,
			ids.otherBranch,
			ids.electronic,
			ids.historical,
		])
		// The harness applies the paper-recovery columns, so manual is covered.
		expect(hasManualSerial).toBe(true)
		const electronic = rows.find(row => row.id === ids.electronic)!
		expect(electronic.invoiceNo).toBe(`0000${tag}`)
		expect(electronic.netAmount).toBe("1000.50")
		expect(electronic.balanceDue).toBe("200.25")
		expect(electronic.source).toBe("electronic")
		expect(electronic.buyerName).toBe("Walk-in Customer")
		expect(rows.find(row => row.id === ids.draft)!.source).toBe("draft")
		const historical = rows.find(row => row.id === ids.historical)!
		expect(historical.source).toBe("historical")
		expect(historical.buyerName).toBe(`Old Buyer ${tag}`)
		if (hasManualSerial) expect(rows.find(row => row.id === ids.manual)!.source).toBe("manual")

		// Paging: two at a time, no overlap, same order.
		const page1 = await call(
			"GET",
			`/api/v1/sales-invoice-official-receipt/invoices?limit=2&offset=0&search=${tag}`,
			jar
		)
		const page2 = await call(
			"GET",
			`/api/v1/sales-invoice-official-receipt/invoices?limit=2&offset=2&search=${tag}`,
			jar
		)
		const page3 = await call(
			"GET",
			`/api/v1/sales-invoice-official-receipt/invoices?limit=2&offset=4&search=${tag}`,
			jar
		)
		expect([page1, page2, page3].map(page => page.status)).toEqual([200, 200, 200])
		expect(
			[...(page1.body as any), ...(page2.body as any), ...(page3.body as any)].map(row => row.id)
		).toEqual(rows.map(row => row.id))
		expect((page3.body as any).length).toBe(1)
	})

	it("applies status, date, source and search in the query", async () => {
		const { jar } = await signIn(demoAccount(ADMIN))
		const idsOf = async (query: string) => {
			const result = await register(jar, `${query}`)
			expect(result.status).toBe(200)
			return mine(result.body as any).map(row => row.id)
		}
		expect(await idsOf(`source=historical&search=${tag}`)).toEqual([ids.historical])
		expect(await idsOf(`source=draft&search=${tag}`)).toEqual([ids.draft])
		if (hasManualSerial) {
			expect(await idsOf(`source=manual&search=${tag}`)).toEqual([ids.manual])
			expect(await idsOf(`source=electronic&search=${tag}`)).toEqual([
				ids.otherBranch,
				ids.electronic,
			])
		}
		expect(await idsOf(`status=draft&search=${tag}`)).toEqual([ids.draft])
		expect(await idsOf(`from=2026-11-15&to=2026-11-16&search=${tag}`)).toEqual([
			ids.otherBranch,
			ids.electronic,
		])
		expect(await idsOf(`search=${encodeURIComponent(`old buyer ${tag}`)}`)).toEqual([
			ids.historical,
		])
		expect(await idsOf(`search=0000${tag}`)).toEqual([ids.electronic])
		// An unknown source is refused by the contract.
		const tooLong = await register(jar, "from=2025-01-01&to=2026-01-05&source=nonsense")
		expect(tooLong.status).toBe(400)
	})

	it("keeps staff to their branch; another branch's invoice is not found from an old link", async () => {
		const { jar } = await signIn(demoAccount(STAFF))
		const result = await register(jar, `search=${tag}`)
		expect(result.status).toBe(200)
		expect(mine(result.body as any).map(row => row.id)).not.toContain(ids.otherBranch)
		const own = await call(
			"GET",
			`/api/v1/sales-invoice-official-receipt/invoices/${ids.electronic}`,
			jar
		)
		expect(own.status).toBe(200)
		const foreign = await call(
			"GET",
			`/api/v1/sales-invoice-official-receipt/invoices/${ids.otherBranch}`,
			jar
		)
		expect(foreign.status).toBe(404)
		expect(JSON.stringify(foreign.body)).not.toContain(`O-${tag}`)
	})

	it("without the Invoice or Credit Memo grant the register is refused with 403 and audited once", async () => {
		const staff = await user(STAFF)
		await db.query(
			`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])`,
			[
				staff.id,
				[
					"/accounting/sales-invoice",
					"/accounting/sales-invoice-official-receipt",
					"/accounting/credit-memo",
				],
			]
		)
		const { jar } = await signIn(demoAccount(STAFF))
		const denied = await register(jar, `search=${tag}`)
		expect(denied.status).toBe(403)
		expect(JSON.stringify(denied.body)).not.toContain(tag)
		const rows = await db.query<{
			company_id: string
			action: string
			new_values: Record<string, unknown>
		}>(
			`SELECT company_id, action::text AS action, new_values FROM audit_logs
			 WHERE module = 'sales-invoices' AND user_id = $1 AND id > $2`,
			[staff.id, firstAuditId]
		)
		expect(rows.rows).toHaveLength(1)
		expect(rows.rows[0]).toMatchObject({ company_id: staff.company_id, action: "read" })
		expect(rows.rows[0]!.new_values).toMatchObject({
			outcome: "denied",
			status: 403,
			requiredPages: ["/accounting/sales-invoice", "/accounting/credit-memo"],
		})
		// The unpaged list is unchanged (a shared read, owner decision): still 200.
		const legacy = await call("GET", "/api/v1/sales-invoice-official-receipt/invoices", jar)
		expect(legacy.status).toBe(200)
		expect((legacy.body as any[]).every(row => row.source === undefined)).toBe(true)
	})

	it("logs no errors while running", () => {
		expect(logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
