#!/usr/bin/env node
/**
 * Web e2e harness (E2E-2). Owns its database from start to finish:
 *
 *   1. starts a throwaway Postgres container (database `invoicing`, random
 *      password, random loopback port)
 *   2. runs `pnpm --filter @repo/db push` and the existing demo seeder
 *      (`seed:invoicing --credentials-file`) against it
 *   3. builds and starts the backend and web
 *   4. runs Playwright, then always stops the servers and removes the container
 *
 * It never reads DATABASE_URL from a .env file or the shell. Every database URL
 * key is stripped from the child environments and replaced with the
 * container's URL. The backend runs from an empty temp directory, so it can't
 * load the repo's `.env` files. The auth secret is generated per run.
 *
 * Options (environment): E2E_KEEP=1 keeps the stack running after the tests,
 * for debugging; stop it with Ctrl-C. E2E_SKIP_BUILD=1 reuses existing builds.
 */
import { spawn, spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import fs from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PKG = path.resolve(HERE, "..")
const ROOT = path.resolve(PKG, "../..")
const AUTH_DIR = path.join(PKG, ".auth")
const CREDENTIALS_FILE = path.join(AUTH_DIR, "demo-accounts.json")

const POSTGRES_IMAGE = process.env.E2E_POSTGRES_IMAGE ?? "postgres:16-alpine"
const BASE_URL = new URL(process.env.E2E_BASE_URL ?? "http://localhost:3001")
const BACKEND_URL = new URL(process.env.E2E_BACKEND_URL ?? "http://localhost:3000")
const DATABASE_URL_KEYS = [
	"DATABASE_URL",
	"POSTGRES_URL",
	"POSTGRES_PRISMA_URL",
	"POSTGRES_URL_NON_POOLING",
	"SUPABASE_DATABASE_URL",
	"STORAGE_MIRROR_DATABASE_URL",
]

const log = message => console.log(`[e2e] ${message}`)
const container = `qe-e2e-${randomBytes(4).toString("hex")}`
const children = []
let cleanedUp = false

function cleanup() {
	if (cleanedUp) return
	cleanedUp = true
	for (const child of children) {
		try {
			process.kill(-child.pid, "SIGTERM")
		} catch {
			// already exited
		}
	}
	spawnSync("docker", ["rm", "-f", container], { stdio: "ignore" })
	log(`removed database container ${container}`)
}
process.on("SIGINT", () => {
	cleanup()
	process.exit(130)
})
process.on("SIGTERM", () => {
	cleanup()
	process.exit(143)
})

function run(command, args, env, options = {}) {
	const result = spawnSync(command, args, { cwd: ROOT, env, stdio: "inherit", ...options })
	if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} exited ${result.status}`)
}

/** A clean child environment: the shell minus every database URL, plus `extra`. */
function childEnv(extra) {
	const env = { ...process.env }
	for (const key of DATABASE_URL_KEYS) delete env[key]
	for (const key of Object.keys(env)) if (key.startsWith("SEED_")) delete env[key]
	return { ...env, ...extra }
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

function start(label, command, args, env, cwd) {
	const child = spawn(command, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"], detached: true })
	const prefix = `[${label}] `
	const pipe = stream => stream.on("data", chunk => process.stdout.write(chunk.toString().replace(/^/gm, prefix)))
	pipe(child.stdout)
	pipe(child.stderr)
	children.push(child)
	return child
}

async function main() {
	for (const url of [BASE_URL, BACKEND_URL]) {
		if (!(await portFree(Number(url.port)))) {
			throw new Error(`port ${url.port} is in use. Stop your dev servers, or set E2E_BASE_URL and E2E_BACKEND_URL.`)
		}
	}

	// 1. Database: owned by this run, reachable only on loopback.
	const pgPassword = randomBytes(18).toString("base64url")
	run("docker", [
		"run", "-d", "--rm", "--name", container,
		"-e", `POSTGRES_PASSWORD=${pgPassword}`, "-e", "POSTGRES_DB=invoicing",
		"-p", "127.0.0.1::5432", POSTGRES_IMAGE,
	], process.env, { stdio: ["ignore", "ignore", "inherit"] })
	log(`started database container ${container} (${POSTGRES_IMAGE})`)
	// TCP readiness: the image's init server listens on the socket only.
	await waitFor("postgres", () =>
		spawnSync("docker", ["exec", container, "pg_isready", "-h", "127.0.0.1", "-U", "postgres", "-d", "invoicing"], { stdio: "ignore" }).status === 0,
		60_000)
	const port = spawnSync("docker", ["port", container, "5432/tcp"], { encoding: "utf8" }).stdout.trim().split(":").pop()
	const databaseUrl = `postgres://postgres:${encodeURIComponent(pgPassword)}@127.0.0.1:${port}/invoicing`

	// Plaintext is allowed only to this loopback container, in development mode.
	// Set explicitly: package scripts also run dotenv on packages/db/.env, which
	// fills in any key the environment leaves unset.
	const dbTls = { DB_SSL_MODE: "disable", DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT: "false" }
	const dbEnv = childEnv({ DATABASE_URL: databaseUrl, NODE_ENV: "development", ...dbTls })

	// 2. Schema and demo data: existing package scripts, unchanged.
	log("pushing schema to the harness database")
	run("pnpm", ["--filter", "@repo/db", "push"], dbEnv)
	fs.mkdirSync(AUTH_DIR, { recursive: true, mode: 0o700 })
	fs.rmSync(CREDENTIALS_FILE, { force: true })
	log("seeding demo companies and accounts (credentials go to a 0600 file, never the log)")
	run("pnpm", ["--filter", "@repo/db", "seed:invoicing", "--credentials-file", CREDENTIALS_FILE], dbEnv, {
		stdio: ["ignore", "ignore", "inherit"],
	})

	// 3. Build and start the apps, single-origin like production (web proxies /api).
	const appOrigin = BASE_URL.origin
	const webEnv = childEnv({
		NODE_ENV: "production",
		NEXT_PUBLIC_APP_URL: appOrigin,
		NEXT_PUBLIC_API_BASE_URL: `${appOrigin}/api`,
		NEXT_PUBLIC_API_VERSION: "v1",
		API_BASE_URL: `${BACKEND_URL.origin}/api`,
		API_VERSION: "v1",
		PORT: BASE_URL.port,
	})
	if (process.env.E2E_SKIP_BUILD !== "1") {
		log("building backend and web")
		run("pnpm", ["turbo", "run", "build", "--filter=@repo/backend", "--filter=@repo/web"], webEnv)
	}
	const backendEnv = childEnv({
		NODE_ENV: "development",
		DATABASE_URL: databaseUrl,
		...dbTls,
		PORT: BACKEND_URL.port,
		DEPLOYMENT_MODE: "cloud",
		BACKGROUND_JOBS_ENABLED: "false",
		CORS_ORIGINS: appOrigin,
		BETTER_AUTH_TRUSTED_ORIGINS: appOrigin,
		BETTER_AUTH_URL: appOrigin,
		FRONTEND_URL: appOrigin,
		BETTER_AUTH_SECRET: randomBytes(32).toString("base64"),
		FILE_STORAGE_MODE: "local",
		LOCAL_STORAGE_PATH: fs.mkdtempSync(path.join(os.tmpdir(), "qe-e2e-storage-")),
	})
	// Empty working directory: dotenv and ConfigModule find no .env to load.
	const backendCwd = fs.mkdtempSync(path.join(os.tmpdir(), "qe-e2e-backend-"))
	start("backend", process.execPath, [path.join(ROOT, "apps/backend/dist/main.js")], backendEnv, backendCwd)
	start("web", "pnpm", ["--filter", "@repo/web", "start"], webEnv, ROOT)
	await waitFor("backend", () => httpOk(`${BACKEND_URL.origin}/api/v1/health`), 120_000)
	await waitFor("web", () => httpOk(`${appOrigin}/login`), 120_000)
	log("stack is up")

	// 4. Playwright against the running stack.
	const result = spawnSync("pnpm", ["exec", "playwright", "test", ...process.argv.slice(2)], {
		cwd: PKG,
		stdio: "inherit",
		env: childEnv({ E2E_NO_WEBSERVER: "1", E2E_BASE_URL: appOrigin, E2E_BACKEND_URL: BACKEND_URL.origin }),
	})
	if (process.env.E2E_KEEP === "1") {
		log("E2E_KEEP=1: stack left running; press Ctrl-C to stop it")
		await new Promise(() => {})
	}
	return result.status ?? 1
}

main()
	.then(code => {
		cleanup()
		process.exit(code)
	})
	.catch(error => {
		console.error(`[e2e] ${error.message}`)
		cleanup()
		process.exit(1)
	})
