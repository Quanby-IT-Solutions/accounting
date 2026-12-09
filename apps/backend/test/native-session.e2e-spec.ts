/**
 * FND-3 (G01): the opaque Better Auth session works for a native client.
 *
 * The spec starts the real built backend (dist/main.js) against the harness
 * database and talks to it over HTTP like the Flutter app: no browser, no
 * cookie jar of its own, the session cookie kept by hand and the API host sent
 * as `Origin` (apps/mobile/docs/session-transport.md). Running the server as
 * its own process also keeps this spec free of Jest's ESM loading limits.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`):
 * setup-env.ts refuses any database but the harness container, and the demo
 * accounts come from its seed:invoicing credentials file.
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
const SESSION_COOKIE = "quanby-accounting.session_token"
// Mirrors packages/auth/src/config.ts.
const EXPIRES_IN_SECONDS = 30 * 24 * 60 * 60
const UPDATE_AGE_SECONDS = 5 * 60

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

/** The `name=value` of the session cookie in a response, or null. */
function sessionCookie(response: Response): string | null {
	const cookie = response.headers
		.getSetCookie()
		.find(value => value.startsWith(`${SESSION_COOKIE}=`))
	return cookie ? cookie.split(";")[0]! : null
}

describe("Native session transport (FND-3, e2e)", () => {
	const harness = process.env.E2E_HARNESS_DATABASE_URL!
	let server: ChildProcess | undefined
	let base = ""
	let origin = ""
	let cwd = ""
	let storage = ""
	const db = new Client({ connectionString: harness })
	const logs: string[] = []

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
		// The app sends its API host as Origin; the deployment trusts it.
		origin = `http://localhost:${port}`
		cwd = fs.mkdtempSync(path.join(os.tmpdir(), "fnd3-backend-"))
		storage = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "fnd3-storage-")))
		const env: NodeJS.ProcessEnv = {
			PATH: process.env.PATH,
			HOME: process.env.HOME,
			NODE_ENV: "development",
			PORT: String(port),
			DATABASE_URL: harness,
			DB_SSL_MODE: process.env.DB_SSL_MODE,
			DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT: process.env.DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT,
			DEPLOYMENT_MODE: "cloud",
			BACKGROUND_JOBS_ENABLED: "false",
			CORS_ORIGINS: origin,
			BETTER_AUTH_TRUSTED_ORIGINS: origin,
			BETTER_AUTH_URL: origin,
			FRONTEND_URL: origin,
			BETTER_AUTH_SECRET: randomBytes(32).toString("base64"),
			FILE_STORAGE_MODE: "local",
			LOCAL_STORAGE_PATH: storage,
		}
		server = spawn(process.execPath, [MAIN], { cwd, env, stdio: ["ignore", "pipe", "pipe"] })
		const keep = (chunk: Buffer) => logs.push(...chunk.toString().split(/\r?\n/).filter(Boolean))
		server.stdout?.on("data", keep)
		server.stderr?.on("data", keep)
		const deadline = Date.now() + 120_000
		while (Date.now() < deadline) {
			if (server.exitCode !== null) break
			try {
				if ((await fetch(`${base}/api/v1/health`)).status < 500) return
			} catch {
				// not listening yet
			}
			await new Promise(resolve => setTimeout(resolve, 500))
		}
		throw new Error(`backend did not start:\n${logs.slice(-30).join("\n")}`)
	}, 300_000)

	afterAll(async () => {
		server?.kill("SIGTERM")
		await db.end()
		for (const dir of [cwd, storage]) if (dir) fs.rmSync(dir, { recursive: true, force: true })
	})

	const post = (route: string, body: unknown, cookie?: string, from = origin) =>
		fetch(`${base}${route}`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"origin": from,
				...(cookie ? { cookie } : {}),
			},
			body: JSON.stringify(body),
		})
	const get = (route: string, cookie: string) => fetch(`${base}${route}`, { headers: { cookie } })
	const getSession = (cookie: string) => get("/api/v1/auth/get-session", cookie)
	const protectedCall = (cookie: string) => get("/api/v1/branch-workspaces", cookie)

	async function signIn(account: Demo) {
		const response = await post("/api/v1/auth/sign-in/email", {
			email: account.email,
			password: account.password,
		})
		expect(response.status).toBe(200)
		const body = (await response.json()) as { token: string }
		const cookie = sessionCookie(response)
		expect(cookie).not.toBeNull()
		const attributes =
			response.headers.getSetCookie().find(value => value.startsWith(`${SESSION_COOKIE}=`)) ?? ""
		return { cookie: cookie!, token: body.token, attributes }
	}

	/**
	 * Seconds until the session expires, computed in Postgres. `expires_at` is a
	 * timestamp without time zone holding UTC; reading it into a JS Date would
	 * apply the test machine's zone.
	 */
	async function secondsLeft(token: string): Promise<number> {
		const result = await db.query<{ left: string }>(
			"SELECT EXTRACT(EPOCH FROM expires_at - (now() AT TIME ZONE 'UTC')) AS left FROM sessions WHERE token = $1",
			[token]
		)
		return Number(result.rows[0]!.left)
	}

	it("signs in with a cookie and no browser, from a trusted origin only", async () => {
		const account = demoAccount("branch-1@north.demo.quanby.example")
		const { cookie, attributes } = await signIn(account)
		expect(attributes).toMatch(/HttpOnly/i)
		expect(attributes).toMatch(/SameSite=Lax/i)

		const session = await getSession(cookie)
		expect(session.status).toBe(200)
		expect(((await session.json()) as { user: { email: string } }).user.email).toBe(account.email)
		expect((await protectedCall(cookie)).status).toBe(200)

		const refused = await post(
			"/api/v1/auth/sign-in/email",
			{ email: account.email, password: account.password },
			undefined,
			"http://untrusted.example"
		)
		expect(refused.status).toBe(403)
		expect(sessionCookie(refused)).toBeNull()
	})

	it("renews only through POST once the update age has passed", async () => {
		const { cookie, token } = await signIn(demoAccount("branch-1@north.demo.quanby.example"))
		const fresh = (await (await getSession(cookie)).json()) as { needsRefresh: boolean }
		expect(fresh.needsRefresh).toBe(false)

		// Age the session past updateAge, as if the user had been active for 10 minutes.
		await db.query(
			"UPDATE sessions SET expires_at = (now() AT TIME ZONE 'UTC') + make_interval(secs => $1) WHERE token = $2",
			[EXPIRES_IN_SECONDS - UPDATE_AGE_SECONDS - 300, token]
		)
		const aged = await secondsLeft(token)
		expect(aged).toBeLessThan(EXPIRES_IN_SECONDS - UPDATE_AGE_SECONDS)

		// GET reports it and writes nothing.
		const check = (await (await getSession(cookie)).json()) as { needsRefresh: boolean }
		expect(check.needsRefresh).toBe(true)
		expect(await secondsLeft(token)).toBeLessThanOrEqual(aged)

		// POST renews: a full window again and a fresh cookie.
		const renewed = await post("/api/v1/auth/get-session", {}, cookie)
		expect(renewed.status).toBe(200)
		expect(((await renewed.json()) as { user: { email: string } }).user.email).toBe(
			"branch-1@north.demo.quanby.example"
		)
		// A full inactivity window again (allowing for clock drift and test time).
		expect(await secondsLeft(token)).toBeGreaterThan(EXPIRES_IN_SECONDS - 120)
		const next = sessionCookie(renewed)
		expect(next).not.toBeNull()
		expect(
			((await (await getSession(next!)).json()) as { needsRefresh: boolean }).needsRefresh
		).toBe(false)
	})

	it("ends a session signed out elsewhere: get-session is empty and API calls get 401", async () => {
		const account = demoAccount("head-office@north.demo.quanby.example")
		const phone = await signIn(account)
		const laptop = await signIn(account)

		const revoke = await post("/api/v1/auth/revoke-other-sessions", {}, laptop.cookie)
		expect(revoke.status).toBe(200)

		const session = await getSession(phone.cookie)
		expect(session.status).toBe(200)
		expect(await session.json()).toBeNull()
		expect((await protectedCall(phone.cookie)).status).toBe(401)
		// The device that signed the others out keeps its session.
		expect((await protectedCall(laptop.cookie)).status).toBe(200)
	})

	it("ends the sessions of a suspended account", async () => {
		const account = demoAccount("branch-1@south.demo.quanby.example")
		const phone = await signIn(account)
		expect((await protectedCall(phone.cookie)).status).toBe(200)
		try {
			await db.query("UPDATE users SET is_suspended = true WHERE email = $1", [account.email])
			expect((await protectedCall(phone.cookie)).status).toBe(401)
		} finally {
			await db.query("UPDATE users SET is_suspended = false WHERE email = $1", [account.email])
		}
	})

	it("logged no server errors", () => {
		// On failure, show each error with the lines after it (the stack).
		const errors = logs.flatMap((line, index) =>
			/\bERROR\b/.test(line) ? [logs.slice(index, index + 12).join("\n")] : []
		)
		expect(errors).toEqual([])
	})
})
