/**
 * WSP-3. The real built backend on the E2E harness database, with a
 * cookie-only client that sends the API host as `Origin` (like the Flutter
 * app). Shared by setup-read-only.e2e-spec.ts and
 * mobile-idempotency.e2e-spec.ts. Runs only through the harness
 * (`pnpm --filter @repo/e2e-web backend-e2e`); the database is thrown away.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process"
import { randomBytes } from "node:crypto"
import fs from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"

export const REPO_ROOT = path.resolve(__dirname, "../../../..")
const MAIN = path.join(REPO_ROOT, "apps/backend/dist/main.js")
const CREDENTIALS = path.join(REPO_ROOT, "packages/e2e-web/.auth/demo-accounts.json")
export const PLATFORM_DEMO_USER_ID = "8b03e600-253a-4a80-9fa6-000000000001"

export type Account = { id?: string; email: string; password: string }

export function demoAccount(email: string): Account {
	const file = JSON.parse(fs.readFileSync(CREDENTIALS, "utf8")) as { accounts: Account[] }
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

/** Builds once (turbo caches it): a stale dist/ would test old code. */
export function buildBackend() {
	const build = spawnSync("pnpm", ["turbo", "run", "build", "--filter=@repo/backend"], {
		cwd: REPO_ROOT,
		stdio: "inherit",
	})
	if (build.status !== 0 || !fs.existsSync(MAIN)) throw new Error("backend build failed")
}

export class HarnessBackend {
	readonly logs: string[] = []
	base = ""
	origin = ""
	private server?: ChildProcess
	private readonly cwd = fs.mkdtempSync(path.join(os.tmpdir(), "wsp3-backend-"))
	readonly storage = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "wsp3-storage-")))
	private readonly secret = randomBytes(32).toString("base64")

	/** Starts (or restarts) the backend; `platformAdmins` is PLATFORM_ADMIN_USER_IDS. */
	async start(
		platformAdmins: string[] = [PLATFORM_DEMO_USER_ID],
		extraEnv: Record<string, string> = {}
	) {
		await this.stop()
		const port = await freePort()
		this.base = `http://127.0.0.1:${port}`
		this.origin = `http://localhost:${port}`
		const server = spawn(process.execPath, [MAIN], {
			cwd: this.cwd,
			stdio: ["ignore", "pipe", "pipe"],
			env: {
				PATH: process.env.PATH,
				HOME: process.env.HOME,
				NODE_ENV: "development",
				PORT: String(port),
				DATABASE_URL: process.env.E2E_HARNESS_DATABASE_URL,
				DB_SSL_MODE: process.env.DB_SSL_MODE,
				DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT: process.env.DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT,
				DEPLOYMENT_MODE: "onpremise",
				BACKGROUND_JOBS_ENABLED: "false",
				// SET-5 saves branches directly; branch-requests.e2e-spec.ts turns approval on.
				BRANCH_APPROVAL_REQUIRED: process.env.E2E_BRANCH_APPROVAL ?? "false",
				CORS_ORIGINS: this.origin,
				BETTER_AUTH_TRUSTED_ORIGINS: this.origin,
				BETTER_AUTH_URL: this.origin,
				FRONTEND_URL: this.origin,
				BETTER_AUTH_SECRET: this.secret,
				FILE_STORAGE_MODE: "local",
				LOCAL_STORAGE_PATH: this.storage,
				PLATFORM_ADMIN_USER_IDS: platformAdmins.join(","),
				...extraEnv,
			},
		})
		this.server = server
		const keep = (chunk: Buffer) =>
			this.logs.push(...chunk.toString().split(/\r?\n/).filter(Boolean))
		server.stdout?.on("data", keep)
		server.stderr?.on("data", keep)
		const deadline = Date.now() + 120_000
		while (Date.now() < deadline && server.exitCode === null) {
			try {
				if ((await fetch(`${this.base}/api/v1/health`)).status < 500) return
			} catch {
				// not listening yet
			}
			await new Promise(resolve => setTimeout(resolve, 500))
		}
		throw new Error(`backend did not start:\n${this.logs.slice(-30).join("\n")}`)
	}

	async stop() {
		const server = this.server
		this.server = undefined
		if (!server || server.exitCode !== null) return
		await new Promise<void>(resolve => {
			server.once("exit", () => resolve())
			server.kill("SIGTERM")
		})
	}

	async dispose() {
		await this.stop()
		for (const dir of [this.cwd, this.storage]) fs.rmSync(dir, { recursive: true, force: true })
	}

	/** Signs in through Better Auth and returns a cookie-only client. */
	async signIn(account: Account) {
		const jar = new Map<string, string>()
		const backend = this
		const call = async (
			method: string,
			route: string,
			body?: unknown,
			headers: Record<string, string> = {}
		) => {
			const response = await fetch(`${backend.base}/api/v1${route}`, {
				method,
				headers: {
					origin: backend.origin,
					cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; "),
					...(body === undefined ? {} : { "content-type": "application/json" }),
					...headers,
				},
				body:
					body === undefined
						? undefined
						: body instanceof Uint8Array
							? Buffer.from(body)
							: JSON.stringify(body),
			})
			for (const cookie of response.headers.getSetCookie()) {
				const [pair] = cookie.split(";")
				const index = pair!.indexOf("=")
				const name = pair!.slice(0, index)
				const value = pair!.slice(index + 1)
				if (/max-age=0/i.test(cookie) || value === "") jar.delete(name)
				else jar.set(name, value)
			}
			const text = await response.text()
			let json: any = null
			try {
				json = text ? JSON.parse(text) : null
			} catch {
				json = null
			}
			return { status: response.status, json }
		}
		const signedIn = await call("POST", "/auth/sign-in/email", {
			email: account.email,
			password: account.password,
		})
		if (signedIn.status !== 200)
			throw new Error(`sign-in failed for ${account.email}: ${signedIn.status}`)
		const session = await call("GET", "/auth/get-session")
		return { call, user: session.json?.user as { id: string; companyId: string } }
	}
}

/** The server's refusal message (Nest or oRPC body). */
export function messageOf(json: any): string | undefined {
	return json?.error?.message ?? json?.message
}
