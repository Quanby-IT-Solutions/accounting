/**
 * Harness-owned test stack (E2E-2, reused by SYNC-2).
 *
 *   1. a throwaway Postgres container (database `invoicing`, random password,
 *      random loopback port)
 *   2. `pnpm --filter @repo/db push` and the existing demo seeder
 *      (`seed:invoicing --credentials-file`) against it
 *   3. a build and start of the backend and web, single-origin like production
 *
 * It never reads DATABASE_URL from a .env file or the shell. Every database URL
 * key is stripped from the child environments and replaced with the
 * container's URL. The backend runs from an empty temp directory, so it can't
 * load the repo's `.env` files. The auth secret is generated per run.
 *
 * `appRoot` selects the checkout whose code is built and run. SYNC-2 points it
 * at a worktree of the merge base, while this tooling always comes from the head.
 */
import { spawn, spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import fs from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

export const PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
export const REPO_ROOT = path.resolve(PKG, "../..")
export const AUTH_DIR = path.join(PKG, ".auth")
export const CREDENTIALS_FILE = path.join(AUTH_DIR, "demo-accounts.json")

const DATABASE_URL_KEYS = [
	"DATABASE_URL",
	"POSTGRES_URL",
	"POSTGRES_PRISMA_URL",
	"POSTGRES_URL_NON_POOLING",
	"SUPABASE_DATABASE_URL",
	"STORAGE_MIRROR_DATABASE_URL",
]

export const log = message => console.log(`[e2e] ${message}`)

/** A clean child environment: the shell minus every database URL and seed-guard key, plus `extra`. */
export function childEnv(extra = {}) {
	const env = { ...process.env }
	for (const key of DATABASE_URL_KEYS) delete env[key]
	for (const key of Object.keys(env)) if (key.startsWith("SEED_")) delete env[key]
	return { ...env, ...extra }
}

/**
 * RON-465: `[command, args, options]` to spawn pnpm. On Windows pnpm is a `.cmd`
 * shim, which only a shell can start; each argument is quoted so cmd keeps `^`
 * and spaces.
 */
export function pnpmCommand(args, platform = process.platform) {
	if (platform !== "win32") return ["pnpm", args, {}]
	return [`pnpm ${args.map(arg => `"${arg}"`).join(" ")}`, [], { shell: true }]
}

/** Ends a child started with `detached` (not on Windows) and everything it started. */
export function killTree(pid) {
	if (process.platform === "win32") {
		spawnSync("taskkill", ["/pid", String(pid), "/t", "/f"], { stdio: "ignore" })
		return
	}
	try {
		process.kill(-pid, "SIGTERM")
	} catch {
		// already exited
	}
}

function run(command, args, env, options = {}) {
	const [file, fileArgs, shell] = command === "pnpm" ? pnpmCommand(args) : [command, args, {}]
	const result = spawnSync(file, fileArgs, { env, stdio: "inherit", ...shell, ...options })
	if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} exited ${result.status}`)
}

function portFree(port) {
	return new Promise(resolve => {
		const server = net.createServer()
		server.once("error", () => resolve(false))
		server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)))
	})
}

async function waitFor(label, check, timeoutMs) {
	const deadline = Date.now() + timeoutMs
	while (Date.now() < deadline) {
		if (await check()) return
		await new Promise(r => setTimeout(r, 1000))
	}
	throw new Error(`timed out waiting for ${label}`)
}

async function httpOk(url) {
	try {
		const res = await fetch(url, { redirect: "manual" })
		return res.status < 500
	} catch {
		return false
	}
}

/**
 * Starts the stack. Always call `stop()` (it is idempotent and also runs on
 * SIGINT/SIGTERM).
 *
 * @param {object} options
 * @param {string} [options.appRoot] checkout to build and run (default: this repo)
 * @param {boolean} [options.skipBuild]
 * @param {Record<string,string>} [options.extraEnv] added to backend and web (SYNC-2 flag-on runs)
 * @param {(line: string) => void} [options.onBackendLine] receives backend stdout/stderr lines
 * @param {boolean} [options.servers] false = database only: push and seed, no app build or servers (E2E-6)
 */
export async function startStack(options = {}) {
	const appRoot = path.resolve(options.appRoot ?? REPO_ROOT)
	const baseUrl = new URL(process.env.E2E_BASE_URL ?? "http://localhost:3001")
	const backendUrl = new URL(process.env.E2E_BACKEND_URL ?? "http://localhost:3000")
	const image = process.env.E2E_POSTGRES_IMAGE ?? "postgres:16-alpine"
	const container = `qe-e2e-${randomBytes(4).toString("hex")}`
	const children = []
	let stopped = false

	const stop = () => {
		if (stopped) return
		stopped = true
		for (const child of children) killTree(child.pid)
		spawnSync("docker", ["rm", "-f", container], { stdio: "ignore" })
		log(`removed database container ${container}`)
	}
	const onSignal = code => () => {
		stop()
		process.exit(code)
	}
	process.once("SIGINT", onSignal(130))
	process.once("SIGTERM", onSignal(143))

	const start = (label, command, args, env, cwd) => {
		const [file, fileArgs, shell] = command === "pnpm" ? pnpmCommand(args) : [command, args, {}]
		const child = spawn(file, fileArgs, {
			cwd,
			env,
			stdio: ["ignore", "pipe", "pipe"],
			detached: process.platform !== "win32",
			...shell,
		})
		const handle = chunk => {
			for (const line of chunk.toString().split(/\r?\n/)) {
				if (!line) continue
				process.stdout.write(`[${label}] ${line}\n`)
				if (label === "backend") options.onBackendLine?.(line)
			}
		}
		child.stdout.on("data", handle)
		child.stderr.on("data", handle)
		children.push(child)
	}

	try {
		for (const url of options.servers === false ? [] : [baseUrl, backendUrl]) {
			if (!(await portFree(Number(url.port)))) {
				throw new Error(`port ${url.port} is in use. Stop your dev servers, or set E2E_BASE_URL and E2E_BACKEND_URL.`)
			}
		}

		// 1. Database: owned by this run, reachable only on loopback.
		const pgPassword = randomBytes(18).toString("base64url")
		run(
			"docker",
			["run", "-d", "--rm", "--name", container, "-e", `POSTGRES_PASSWORD=${pgPassword}`, "-e", "POSTGRES_DB=invoicing", "-p", "127.0.0.1::5432", image],
			process.env,
			{ stdio: ["ignore", "ignore", "inherit"] }
		)
		log(`started database container ${container} (${image}) for ${path.relative(REPO_ROOT, appRoot) || "."}`)
		// TCP readiness: the image's init server listens on the socket only.
		await waitFor(
			"postgres",
			() =>
				spawnSync("docker", ["exec", container, "pg_isready", "-h", "127.0.0.1", "-U", "postgres", "-d", "invoicing"], { stdio: "ignore" })
					.status === 0,
			60_000
		)
		const port = spawnSync("docker", ["port", container, "5432/tcp"], { encoding: "utf8" }).stdout.trim().split(":").pop()
		const databaseUrl = `postgres://postgres:${encodeURIComponent(pgPassword)}@127.0.0.1:${port}/invoicing`

		// Plaintext is allowed only to this loopback container, in development mode.
		// Set explicitly: package scripts also run dotenv on packages/db/.env, which
		// fills in any key the environment leaves unset.
		const dbTls = { DB_SSL_MODE: "disable", DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT: "false" }
		const dbEnv = childEnv({ DATABASE_URL: databaseUrl, NODE_ENV: "development", ...dbTls })

		// 2. Schema and demo data: the app root's own package scripts, unchanged.
		// A fresh checkout has no package output yet; db's own build needs @repo/contracts.
		run("pnpm", ["turbo", "run", "build", "--filter=@repo/db^..."], dbEnv, { cwd: appRoot })
		log("pushing schema to the harness database")
		run("pnpm", ["--filter", "@repo/db", "push"], dbEnv, { cwd: appRoot })
		fs.mkdirSync(AUTH_DIR, { recursive: true, mode: 0o700 })
		fs.rmSync(CREDENTIALS_FILE, { force: true })
		log("seeding demo companies and accounts (credentials go to a 0600 file, never the log)")
		run("pnpm", ["--filter", "@repo/db", "seed:invoicing", "--credentials-file", CREDENTIALS_FILE], dbEnv, {
			cwd: appRoot,
			stdio: ["ignore", "ignore", "inherit"],
		})

		const appOrigin = baseUrl.origin
		if (options.servers === false) {
			log("database ready (no servers requested)")
			return { appRoot, appOrigin, backendOrigin: backendUrl.origin, credentialsFile: CREDENTIALS_FILE, container, databaseUrl, dbTls, stop }
		}

		// 3. Build and start the apps, single-origin like production (web proxies /api).
		const webEnv = childEnv({
			NODE_ENV: "production",
			NEXT_PUBLIC_APP_URL: appOrigin,
			NEXT_PUBLIC_API_BASE_URL: `${appOrigin}/api`,
			NEXT_PUBLIC_API_VERSION: "v1",
			API_BASE_URL: `${backendUrl.origin}/api`,
			API_VERSION: "v1",
			PORT: baseUrl.port,
			...options.extraEnv,
		})
		if (!options.skipBuild) {
			log("building backend and web")
			run("pnpm", ["turbo", "run", "build", "--filter=@repo/backend", "--filter=@repo/web^..."], webEnv, { cwd: appRoot })
			// The web build runs outside turbo: turbo's strict env mode would drop
			// the harness values below (NEXT_PUBLIC_*, API_BASE_URL), and the
			// socket.io rewrite is fixed at build time from API_BASE_URL.
			run("pnpm", ["--filter", "@repo/web", "build"], webEnv, { cwd: appRoot })
		}
		const backendEnv = childEnv({
			NODE_ENV: "development",
			DATABASE_URL: databaseUrl,
			...dbTls,
			PORT: backendUrl.port,
			DEPLOYMENT_MODE: "cloud",
			BACKGROUND_JOBS_ENABLED: "false",
			CORS_ORIGINS: appOrigin,
			BETTER_AUTH_TRUSTED_ORIGINS: appOrigin,
			BETTER_AUTH_URL: appOrigin,
			FRONTEND_URL: appOrigin,
			BETTER_AUTH_SECRET: randomBytes(32).toString("base64"),
			FILE_STORAGE_MODE: "local",
			// Real path: LocalStorage refuses any symlink on the way from "/", and
			// macOS os.tmpdir() is under /var, a symlink to /private/var.
			LOCAL_STORAGE_PATH: fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "qe-e2e-storage-"))),
			...options.extraEnv,
		})
		// Empty working directory: dotenv and ConfigModule find no .env to load.
		const backendCwd = fs.mkdtempSync(path.join(os.tmpdir(), "qe-e2e-backend-"))
		start("backend", process.execPath, [path.join(appRoot, "apps/backend/dist/main.js")], backendEnv, backendCwd)
		start("web", "pnpm", ["--filter", "@repo/web", "start"], webEnv, appRoot)
		await waitFor("backend", () => httpOk(`${backendUrl.origin}/api/v1/health`), 120_000)
		await waitFor("web", () => httpOk(`${appOrigin}/login`), 120_000)
		log("stack is up")

		return { appRoot, appOrigin, backendOrigin: backendUrl.origin, credentialsFile: CREDENTIALS_FILE, container, stop }
	} catch (error) {
		stop()
		throw error
	}
}
