/**
 * INV-2 (P15, RF-4): saved invoice PDFs from a native client.
 *
 * The real built backend against the harness database, with a cookie-only
 * client that sends the API host as `Origin`, like the Flutter app. A user
 * with the invoice page grant lists an invoice's saved versions and reads a
 * ready one: the bytes are exactly the archived bytes (SHA-256 equals
 * `pdf_sha256`). A version still being prepared answers 503
 * `DOCUMENT_PDF_PENDING`, never a fresh rendering. A user without the grant
 * who forces the content URL is refused with 403, and the refusal is audited
 * in `audit_logs` (opt-in `@AuditPageDenial` on the document archive). A
 * long draft's preview comes from `/accounting/invoice-pdf`, watermarked, with
 * every line over several pages (needs poppler's `pdftotext` and `pdfinfo`).
 * The harness database is thrown away after the run.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process"
import { createHash, randomBytes, randomUUID } from "node:crypto"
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

describe("Saved invoice documents (INV-2, e2e)", () => {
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
		cwd = fs.mkdtempSync(path.join(os.tmpdir(), "inv2-backend-"))
		storage = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "inv2-storage-")))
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

	/** A minimal valid one-page PDF. */
	const pdf = (title: string) => {
		const objects = [
			"<< /Type /Catalog /Pages 2 0 R >>",
			"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
			"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>",
		]
		let out = `%PDF-1.4\n% ${title}\n`
		const offsets: number[] = []
		objects.forEach((item, index) => {
			offsets.push(Buffer.byteLength(out))
			out += `${index + 1} 0 obj\n${item}\nendobj\n`
		})
		const xref = Buffer.byteLength(out)
		out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
		for (const offset of offsets) out += `${String(offset).padStart(10, "0")} 00000 n \n`
		out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
		return Buffer.from(out, "latin1")
	}

	const ready = randomUUID()
	const pending = randomUUID()
	let invoiceId = 0
	let readyHash = ""

	/** An issued invoice with one ready and one pending saved version. */
	async function seed() {
		const admin = await user(ADMIN)
		const suffix = randomBytes(4).toString("hex")
		invoiceId = (
			await db.query<{ id: number }>(
				`INSERT INTO sales_invoice (company_id, branch_id, receipt_no, invoice_no, transaction_no, status, transaction_date)
				 SELECT $1, (SELECT id FROM branches WHERE company_id = $1 ORDER BY id LIMIT 1),
				   $2, $3, $4, 'posted', now()
				 RETURNING id`,
				[admin.company_id, `R-INV2-${suffix}`, `INV2${suffix}`, `T-INV2-${suffix}`]
			)
		).rows[0]!.id
		const bytes = pdf(`INV2 ${suffix}`)
		readyHash = createHash("sha256").update(bytes).digest("hex")
		const key = (id: string) => `documents/${admin.company_id}/${invoiceId}/invoice/${id}.pdf`
		// The backend's own local storage format, written where it will read.
		const { LocalStorage } = require(
			path.join(REPO_ROOT, "apps/backend/dist/modules/s3/local-storage.js")
		)
		await new LocalStorage(storage).put(bytes, key(ready), "application/pdf")
		for (const [id, status] of [
			[ready, "ready"],
			[pending, "pending"],
		] as const)
			await db.query(
				`INSERT INTO transaction_documents (id, company_id, invoice_id, kind, event, document_number, storage_key,
				   snapshot, status, pdf_sha256, byte_size, ready_at)
				 VALUES ($1, $2, $3, 'invoice', 'invoice_posted', $4, $5, '{}'::jsonb, $6, $7, $8, $9)`,
				[
					id,
					admin.company_id,
					invoiceId,
					`INV2${suffix}`,
					key(id),
					status,
					status === "ready" ? readyHash : null,
					status === "ready" ? bytes.length : null,
					status === "ready" ? new Date() : null,
				]
			)
	}

	async function content(id: string, jar: Jar) {
		const response = await fetch(`${base}/api/v1/accounting/documents/${id}/content`, {
			headers: { origin, cookie: header(jar) },
		})
		const bytes = Buffer.from(await response.arrayBuffer())
		return { status: response.status, type: response.headers.get("content-type"), bytes }
	}

	it("a user with the invoice grant lists the versions and gets the exact archived bytes", async () => {
		await seed()
		const admin = await user(ADMIN)
		const { status, jar } = await signIn(demoAccount(ADMIN))
		expect(status).toBe(200)

		const list = await call("GET", `/api/v1/accounting/documents?invoiceId=${invoiceId}`, jar)
		expect(list.status).toBe(200)
		const documents = list.body?.documents as Array<Record<string, unknown>>
		expect(documents.map(item => [item.id, item.status]).sort()).toEqual(
			[
				[ready, "ready"],
				[pending, "pending"],
			].sort()
		)

		const pdfResponse = await content(ready, jar)
		expect(pdfResponse.status).toBe(200)
		expect(pdfResponse.type).toContain("application/pdf")
		expect(createHash("sha256").update(pdfResponse.bytes).digest("hex")).toBe(readyHash)

		const notYet = await call("GET", `/api/v1/accounting/documents/${pending}/content`, jar)
		expect(notYet.status).toBe(503)
		expect(notYet.body?.error?.details?.code).toBe("DOCUMENT_PDF_PENDING")

		expect(await denials(admin.id, "document-archive")).toHaveLength(0)
	})

	it("a user without it who forces the content URL is refused with 403, audited once", async () => {
		const staff = await user(STAFF)
		expect(staff.is_admin).toBe(false)
		// Take away every grant that opens saved documents (harness database only).
		await db.query(
			`DELETE FROM user_page_access WHERE user_id = $1 AND route_path = ANY($2::text[])`,
			[staff.id, ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"]]
		)
		const { status, jar } = await signIn(demoAccount(STAFF))
		expect(status).toBe(200)

		const denied = await content(ready, jar)
		expect(denied.status).toBe(403)
		expect(denied.bytes.subarray(0, 5).toString("latin1")).not.toBe("%PDF-")

		const rows = await denials(staff.id, "document-archive")
		expect(rows).toHaveLength(1)
		expect(rows[0]).toMatchObject({
			company_id: staff.company_id,
			user_id: staff.id,
			action: "read",
			module: "document-archive",
		})
		expect(rows[0]!.new_values).toMatchObject({
			outcome: "denied",
			status: 403,
			method: "GET",
			path: `/api/v1/accounting/documents/${ready}/content`,
			requiredPages: ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"],
		})
	})

	it("a long draft's preview is the server render: watermarked, every page, every line", async () => {
		const admin = await user(ADMIN)
		const suffix = randomBytes(4).toString("hex")
		const draft = (
			await db.query<{ id: number }>(
				`INSERT INTO sales_invoice (company_id, branch_id, receipt_no, transaction_no, status, transaction_date)
				 SELECT $1, (SELECT id FROM branches WHERE company_id = $1 ORDER BY id LIMIT 1), $2, $3, 'draft', now()
				 RETURNING id`,
				[admin.company_id, `R-INV2D-${suffix}`, `T-INV2D-${suffix}`]
			)
		).rows[0]!.id
		await db.query(
			`INSERT INTO sales_invoice_line (sales_invoice_id, line_no, description, quantity, unit_price, gross_amount, net_amount)
			 SELECT $1, n, 'INV2E2E line ' || lpad(n::text, 2, '0'), 1, 10.00, 10.00, 10.00 FROM generate_series(1, 60) n`,
			[draft]
		)
		const { jar } = await signIn(demoAccount(ADMIN))
		const response = await fetch(`${base}/api/v1/accounting/invoice-pdf`, {
			method: "POST",
			headers: { origin, "cookie": header(jar), "content-type": "application/json" },
			body: JSON.stringify({ id: draft }),
		})
		expect(response.status).toBe(201)
		const bytes = Buffer.from(await response.arrayBuffer())
		expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-")
		// The draft is not archived: previewing it saves no version.
		const saved = await db.query("SELECT 1 FROM transaction_documents WHERE invoice_id = $1", [
			draft,
		])
		expect(saved.rows).toHaveLength(0)

		// poppler's pdftotext/pdfinfo read the rendered text and page count.
		const file = path.join(cwd, `draft-${suffix}.pdf`)
		fs.writeFileSync(file, bytes)
		const info = spawnSync("pdfinfo", [file], { encoding: "utf8" })
		const text = spawnSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8" })
		// The watermark is drawn diagonally; layout mode scatters its letters,
		// raw mode keeps the content-stream order.
		const raw = spawnSync("pdftotext", ["-raw", file, "-"], { encoding: "utf8" })
		if (info.error || text.error || raw.error)
			throw new Error("poppler (pdftotext, pdfinfo) is required for this check")
		const pages = Number(/^Pages:\s+(\d+)/m.exec(info.stdout)?.[1])
		expect(pages).toBeGreaterThan(1)
		const watermarks = raw.stdout.match(/DRAFT\s*[-–]\s*NOT ISSUED/g) ?? []
		// On every page.
		expect(watermarks.length).toBeGreaterThanOrEqual(pages)
		for (let n = 1; n <= 60; n++)
			expect(text.stdout).toContain(`INV2E2E line ${String(n).padStart(2, "0")}`)
	})

	it("logs no errors while running", () => {
		expect(logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
