/**
 * ACC-1 (G02, M01): a native client completes a requested email second
 * factor with cookies only.
 *
 * The spec starts the real built backend against the harness database in
 * on-premise mode (the only mode that sends through a configurable SMTP
 * host), with a minimal in-process SMTP sink, so the code is read from the
 * delivered email exactly as a user would read it. The client keeps cookies
 * by hand and sends the API host as `Origin`, like the Flutter app.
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
const OTP_USER = "head-office@south.demo.quanby.example"
const PLAIN_USER = "branch-1@south.demo.quanby.example"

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

/** The smallest SMTP server nodemailer will talk to. Keeps every message. */
function smtpSink() {
	const messages: { to: string; data: string }[] = []
	const server = net.createServer(socket => {
		let buffer = ""
		let inData = false
		let data = ""
		let to = ""
		socket.write("220 sink ESMTP\r\n")
		socket.on("data", chunk => {
			buffer += chunk.toString("utf8")
			for (;;) {
				if (inData) {
					const end = buffer.indexOf("\r\n.\r\n")
					if (end === -1) return
					data += buffer.slice(0, end)
					buffer = buffer.slice(end + 5)
					inData = false
					messages.push({ to, data })
					socket.write("250 OK queued\r\n")
					continue
				}
				const newline = buffer.indexOf("\r\n")
				if (newline === -1) return
				const line = buffer.slice(0, newline)
				buffer = buffer.slice(newline + 2)
				const verb = line.slice(0, 4).toUpperCase()
				if (verb === "EHLO" || verb === "HELO") socket.write("250-sink\r\n250 OK\r\n")
				else if (verb === "RCPT") {
					to = (line.match(/<([^>]+)>/)?.[1] ?? "").toLowerCase()
					socket.write("250 OK\r\n")
				} else if (verb === "DATA") {
					inData = true
					data = ""
					socket.write("354 End data with <CR><LF>.<CR><LF>\r\n")
				} else if (verb === "QUIT") {
					socket.end("221 Bye\r\n")
					return
				} else socket.write("250 OK\r\n")
			}
		})
		socket.on("error", () => undefined)
	})
	return { server, messages }
}

/** The six-digit code from a "Login Verification Code" email. */
function otpFrom(raw: string): string {
	// Undo quoted-printable soft breaks and `=3D` so the HTML reads plainly.
	const text = raw.replace(/=\r?\n/g, "").replace(/=3D/gi, "=")
	const after = text.slice(text.indexOf("Verification Code"))
	const match = after.match(/>\s*(\d{6})\s*</)
	if (!match) throw new Error("no code in the email")
	return match[1]!
}

describe("Native email second factor (ACC-1, e2e)", () => {
	const harness = process.env.E2E_HARNESS_DATABASE_URL!
	const db = new Client({ connectionString: harness })
	const sink = smtpSink()
	const logs: string[] = []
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
		const smtpPort = await freePort()
		await new Promise<void>(resolve => sink.server.listen(smtpPort, "127.0.0.1", resolve))
		const port = await freePort()
		base = `http://127.0.0.1:${port}`
		origin = `http://localhost:${port}`
		cwd = fs.mkdtempSync(path.join(os.tmpdir(), "acc1-backend-"))
		storage = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "acc1-storage-")))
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
				SMTP_HOST: "127.0.0.1",
				SMTP_PORT: String(smtpPort),
				SMTP_SECURE: "false",
				EMAIL_USER: "no-reply@sandbox.demo.quanby.example",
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

		// Turn on two-factor the way the web account page does: signed in, an
		// "enable" code by email, verified. (Better Auth's /two-factor/enable is
		// the TOTP-secret path, which the product does not use.)
		const account = demoAccount(OTP_USER)
		const signedIn = await signIn(account)
		if (signedIn.status !== 200)
			throw new Error(`sign-in answered ${signedIn.status}:\n${logs.slice(-40).join("\n")}`)
		expect(signedIn.body).not.toHaveProperty("twoFactorRedirect")
		const before = sink.messages.length
		const sent = await post(
			"/api/v1/auth/two-factor/send-otp",
			{ purpose: "enable", trustDevice: true },
			signedIn.jar
		)
		if (sent.status !== 200)
			throw new Error(`enable send-otp answered ${sent.status}:\n${logs.slice(-40).join("\n")}`)
		const enabled = await verifyOtp(signedIn.jar, await latestCode(OTP_USER, before))
		if (enabled.status !== 200)
			throw new Error(
				`enable verify-otp answered ${enabled.status}:\n${logs.slice(-40).join("\n")}`
			)
		const flag = await db.query<{ on: boolean }>(
			"SELECT two_factor_enabled AS on FROM users WHERE email = $1",
			[OTP_USER]
		)
		expect(flag.rows[0]?.on).toBe(true)
		await pause()
	}, 300_000)

	afterAll(async () => {
		server?.kill("SIGTERM")
		await db
			.query(`UPDATE users SET two_factor_enabled = false WHERE email = $1`, [OTP_USER])
			.catch(() => undefined)
		await db.end()
		await new Promise(resolve => sink.server.close(resolve))
		for (const dir of [cwd, storage]) if (dir) fs.rmSync(dir, { recursive: true, force: true })
	})

	/** Cookies by name, like a native jar. */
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
	async function post(route: string, body: unknown, jar: Jar = new Map()) {
		const response = await fetch(`${base}${route}`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				origin,
				...(jar.size ? { cookie: header(jar) } : {}),
			},
			body: JSON.stringify(body),
		})
		absorb(jar, response)
		const text = await response.text()
		return {
			status: response.status,
			retryAfter: response.headers.get("x-retry-after"),
			body: text ? (JSON.parse(text) as Record<string, unknown>) : null,
			jar,
		}
	}
	async function getSession(jar: Jar) {
		const response = await fetch(`${base}/api/v1/auth/get-session`, {
			headers: { cookie: header(jar) },
		})
		return (await response.json()) as { user?: { email: string } } | null
	}
	const signIn = (account: Demo, jar: Jar = new Map()) =>
		post("/api/v1/auth/sign-in/email", { email: account.email, password: account.password }, jar)
	const sendOtp = (jar: Jar) => post("/api/v1/auth/two-factor/send-otp", { purpose: "login" }, jar)
	const verifyOtp = (jar: Jar, code: string) =>
		post("/api/v1/auth/two-factor/verify-otp", { code }, jar)
	async function latestCode(email: string, after: number): Promise<string> {
		const deadline = Date.now() + 10_000
		while (Date.now() < deadline) {
			const message = sink.messages
				.slice(after)
				.reverse()
				.find(item => item.to === email)
			if (message) return otpFrom(message.data)
			await new Promise(resolve => setTimeout(resolve, 100))
		}
		throw new Error(
			`no email reached ${email} (sink holds ${sink.messages.length}):\n${logs.slice(-25).join("\n")}`
		)
	}
	/**
	 * Space requests so the /two-factor/* limit is not what a test measures:
	 * it counts every two-factor path from one address together, 3 per 10 s.
	 */
	const pause = () => new Promise(resolve => setTimeout(resolve, 5_000))

	it("asks for the second factor with no session, and completes it with the emailed code", async () => {
		const jar: Jar = new Map()
		const challenge = await signIn(demoAccount(OTP_USER), jar)
		expect(challenge.status).toBe(200)
		expect(challenge.body).toMatchObject({ twoFactorRedirect: true })
		expect([...jar.keys()].some(name => name.endsWith("session_token"))).toBe(false)
		expect([...jar.keys()].some(name => name.endsWith("two_factor"))).toBe(true)
		expect(await getSession(jar)).toBeNull()

		const before = sink.messages.length
		const sent = await sendOtp(jar)
		expect(sent.status).toBe(200)
		const code = await latestCode(OTP_USER, before)
		const subject = sink.messages.at(-1)!.data
		expect(subject).toMatch(/Login Verification Code/)

		await pause()
		const verified = await verifyOtp(jar, code)
		expect(verified.status).toBe(200)
		expect(verified.body).toMatchObject({ user: { email: OTP_USER } })
		expect((await getSession(jar))?.user?.email).toBe(OTP_USER)
	}, 30_000)

	it("answers a wrong code with INVALID_CODE and keeps the challenge", async () => {
		await pause()
		const jar: Jar = new Map()
		await signIn(demoAccount(OTP_USER), jar)
		expect((await sendOtp(jar)).status).toBe(200)
		await pause()
		const wrong = await verifyOtp(jar, "000000")
		expect(wrong.status).toBe(401)
		expect(wrong.body).toMatchObject({ code: "INVALID_CODE" })
		expect(await getSession(jar)).toBeNull()
	}, 30_000)

	it("answers an expired code with OTP_HAS_EXPIRED", async () => {
		await pause()
		const jar: Jar = new Map()
		await signIn(demoAccount(OTP_USER), jar)
		const before = sink.messages.length
		expect((await sendOtp(jar)).status).toBe(200)
		const code = await latestCode(OTP_USER, before)
		await db.query(
			"UPDATE verifications SET expires_at = now() - interval '1 hour' WHERE identifier LIKE '2fa-otp-%'"
		)
		await pause()
		const expired = await verifyOtp(jar, code)
		expect(expired.status).toBe(400)
		expect(expired.body).toMatchObject({ code: "OTP_HAS_EXPIRED" })
	}, 30_000)

	it("answers too many wrong codes with TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE", async () => {
		await pause()
		const jar: Jar = new Map()
		await signIn(demoAccount(OTP_USER), jar)
		expect((await sendOtp(jar)).status).toBe(200)
		// Five wrong codes are each INVALID_CODE; the next try is refused outright.
		// The limiter only resets after a quiet gap of its full 10 s window.
		const codes: unknown[] = []
		for (let attempt = 0; attempt < 6; attempt++) {
			await new Promise(resolve => setTimeout(resolve, 10_500))
			codes.push((await verifyOtp(jar, "000000")).body?.code)
		}
		expect(codes).toEqual([...Array(5).fill("INVALID_CODE"), "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE"])
	}, 120_000)

	it("rate-limits resends and says how long to wait", async () => {
		await pause()
		const jar: Jar = new Map()
		await signIn(demoAccount(OTP_USER), jar)
		const answers = []
		for (let attempt = 0; attempt < 4; attempt++) answers.push(await sendOtp(jar))
		const limited = answers.find(answer => answer.status === 429)
		expect(limited).toBeDefined()
		expect(Number(limited!.retryAfter)).toBeGreaterThan(0)
	}, 30_000)

	it("never asks an account without two-factor for a code", async () => {
		const jar: Jar = new Map()
		const plain = await signIn(demoAccount(PLAIN_USER), jar)
		expect(plain.status).toBe(200)
		expect(plain.body).not.toHaveProperty("twoFactorRedirect")
		expect((await getSession(jar))?.user?.email).toBe(PLAIN_USER)
	})

	it("logged no server errors", () => {
		const errors = logs.flatMap((line, index) =>
			/\bERROR\b/.test(line) ? [logs.slice(index, index + 12).join("\n")] : []
		)
		expect(errors).toEqual([])
	})
})
