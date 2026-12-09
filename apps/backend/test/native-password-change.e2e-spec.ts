/**
 * ACC-2 (M02): a native client with a required password change.
 *
 * The real built backend against the harness database, a cookie-only client
 * that sends the API host as `Origin`, like the Flutter app. On-premise mode
 * so the password policy runs locally (no external breach service).
 * Every user row and password hash the spec changes is restored afterwards.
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
const CHANGE_USER = "admin@south.demo.quanby.example"
const LEGACY_USER = "head-office@north.demo.quanby.example"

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

/** A Better Auth password hash, made by the library itself (outside Jest's module loader). */
function hashPassword(password: string): string {
	const result = spawnSync(
		process.execPath,
		[
			"--input-type=module",
			"-e",
			"import { hashPassword } from 'better-auth/crypto'; process.stdout.write(await hashPassword(process.argv[1]))",
			password,
		],
		{ cwd: path.join(REPO_ROOT, "packages/auth"), encoding: "utf8" }
	)
	if (result.status !== 0) throw new Error(`hashing failed: ${result.stderr}`)
	return result.stdout
}

describe("Native required password change (ACC-2, e2e)", () => {
	const harness = process.env.E2E_HARNESS_DATABASE_URL!
	const db = new Client({ connectionString: harness })
	const logs: string[] = []
	const saved: { userId: string; hash: string; mustChange: boolean }[] = []
	let server: ChildProcess | undefined
	let base = ""
	let origin = ""
	let cwd = ""
	let storage = ""

	async function save(email: string) {
		const row = await db.query<{ id: string; hash: string; must: boolean }>(
			`SELECT u.id, a.password AS hash, u.must_change_password AS must
			 FROM users u JOIN accounts a ON a.user_id = u.id AND a.provider_id = 'credential'
			 WHERE u.email = $1`,
			[email]
		)
		const found = row.rows[0]!
		saved.push({ userId: found.id, hash: found.hash, mustChange: found.must })
		return found.id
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
		cwd = fs.mkdtempSync(path.join(os.tmpdir(), "acc2-backend-"))
		storage = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "acc2-storage-")))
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
		for (const row of saved.reverse()) {
			await db.query(
				"UPDATE accounts SET password = $1 WHERE user_id = $2 AND provider_id = 'credential'",
				[row.hash, row.userId]
			)
			await db.query("UPDATE users SET must_change_password = $1 WHERE id = $2", [
				row.mustChange,
				row.userId,
			])
			await db.query(
				"DELETE FROM password_history WHERE user_id = $1 AND created_at > now() - interval '1 hour'",
				[row.userId]
			)
		}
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

	it("lets a user with a required change sign in, but blocks protected work until it is done", async () => {
		const account = demoAccount(CHANGE_USER)
		const userId = await save(CHANGE_USER)
		await db.query("UPDATE users SET must_change_password = true WHERE id = $1", [userId])

		const { status, body, jar } = await signIn(account)
		expect(status).toBe(200)
		expect(body?.user?.mustChangePassword).toBe(true)
		const session = await call("GET", "/api/v1/auth/get-session", jar)
		expect(session.body?.user?.mustChangePassword).toBe(true)

		const blocked = await call("GET", "/api/v1/branch-workspaces", jar)
		expect(blocked.status).toBe(403)
		expect(message(blocked.body)).toBe("Change your password before continuing")
		// Reading one's own profile stays allowed (the app needs the user).
		expect((await call("GET", `/api/v1/users/${userId}`, jar)).status).toBe(200)
	})

	it("rejects a new password that breaks the policy, with the server's words", async () => {
		const account = demoAccount(CHANGE_USER)
		const { jar, body } = await signIn(account)
		const id = body?.user?.id as string
		const weak = await call("POST", `/api/v1/users/${id}/reset-password`, jar, {
			id,
			currentPassword: account.password,
			newPassword: "Password123!",
			clearMustChangePassword: true,
			reason: "forced-password-change",
		})
		// The contract's NewPasswordSchema rejects it before the service runs:
		// oRPC carries each policy message in data.issues.
		expect(weak.status).toBe(400)
		const issues = (weak.body?.data?.issues ?? []) as { message: string }[]
		expect(issues.map(issue => issue.message)).toContain(
			"Choose a password that is not common or easily guessed"
		)
	})

	it("rejects reusing the current password with the server's history message", async () => {
		const account = demoAccount(CHANGE_USER)
		const { jar, body } = await signIn(account)
		const id = body?.user?.id as string
		const reused = await call("POST", `/api/v1/users/${id}/reset-password`, jar, {
			id,
			currentPassword: account.password,
			newPassword: account.password,
			clearMustChangePassword: true,
			reason: "forced-password-change",
		})
		expect(reused.status).toBe(400)
		const text = String(message(reused.body))
		expect(text.length).toBeGreaterThan(0)
		expect(text).not.toMatch(/https?:\/\//)
	})

	it("a valid change clears the requirement and keeps this session working", async () => {
		const account = demoAccount(CHANGE_USER)
		const { jar, body } = await signIn(account)
		const other = await signIn(account)
		const id = body?.user?.id as string
		const changed = await call("POST", `/api/v1/users/${id}/reset-password`, jar, {
			id,
			currentPassword: account.password,
			newPassword: `Acc2!${randomBytes(12).toString("base64url")}9a`,
			clearMustChangePassword: true,
			reason: "forced-password-change",
		})
		expect(changed.status).toBe(200)

		const session = await call("GET", "/api/v1/auth/get-session", jar)
		expect(session.body?.user?.mustChangePassword).toBe(false)
		expect((await call("GET", "/api/v1/branch-workspaces", jar)).status).toBe(200)
		// Other sessions of the account were ended by the change.
		expect((await call("GET", "/api/v1/auth/get-session", other.jar)).body).toBeNull()
	})

	it("still signs in with an old password that the new policy would reject (M01)", async () => {
		const userId = await save(LEGACY_USER)
		const legacy = "short1"
		await db.query(
			"UPDATE accounts SET password = $1 WHERE user_id = $2 AND provider_id = 'credential'",
			[hashPassword(legacy), userId]
		)
		const signedIn = await signIn({ email: LEGACY_USER, password: legacy })
		expect(signedIn.status).toBe(200)
		expect(signedIn.body?.user?.email).toBe(LEGACY_USER)
	})

	it("logged no server errors", () => {
		const errors = logs.flatMap((line, index) =>
			/\bERROR\b/.test(line) ? [logs.slice(index, index + 12).join("\n")] : []
		)
		expect(errors).toEqual([])
	})
})
