/**
 * FND-5. The real built backend on the E2E-2 harness database, for the
 * calculation fixture generator. Synthetic data only; the database is a
 * throwaway container (stack.mjs), never a configured one.
 */
import { spawn, spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import fs from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"

import { REPO_ROOT } from "./stack.mjs"

const MAIN = path.join(REPO_ROOT, "apps/backend/dist/main.js")

function freePort() {
	return new Promise((resolve, reject) => {
		const server = net.createServer()
		server.once("error", reject)
		server.listen(0, "127.0.0.1", () => {
			const { port } = server.address()
			server.close(() => resolve(port))
		})
	})
}

/** Builds the backend (turbo caches it) and starts `dist/main.js` on a free port. */
export async function startBackend(stack) {
	const build = spawnSync("pnpm", ["turbo", "run", "build", "--filter=@repo/backend"], {
		cwd: REPO_ROOT,
		stdio: ["ignore", "ignore", "inherit"],
	})
	if (build.status !== 0 || !fs.existsSync(MAIN)) throw new Error("backend build failed")
	const port = await freePort()
	const base = `http://127.0.0.1:${port}`
	const origin = `http://localhost:${port}`
	const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "fnd5-backend-"))
	const storage = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "fnd5-storage-")))
	const logs = []
	const server = spawn(process.execPath, [MAIN], {
		cwd,
		stdio: ["ignore", "pipe", "pipe"],
		env: {
			PATH: process.env.PATH,
			HOME: process.env.HOME,
			NODE_ENV: "development",
			PORT: String(port),
			DATABASE_URL: stack.databaseUrl,
			...stack.dbTls,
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
	const keep = chunk => logs.push(...chunk.toString().split(/\r?\n/).filter(Boolean))
	server.stdout.on("data", keep)
	server.stderr.on("data", keep)
	const deadline = Date.now() + 120_000
	while (Date.now() < deadline && server.exitCode === null) {
		try {
			if ((await fetch(`${base}/api/v1/health`)).status < 500) break
		} catch {
			// not listening yet
		}
		await new Promise(resolve => setTimeout(resolve, 500))
	}
	if (server.exitCode !== null)
		throw new Error(`backend did not start:\n${logs.slice(-30).join("\n")}`)
	const stop = () => {
		server.kill("SIGTERM")
		for (const dir of [cwd, storage]) fs.rmSync(dir, { recursive: true, force: true })
	}
	return { base, origin, logs, stop }
}

/** A cookie-only API client signed in as one synthetic demo account. */
export async function signIn(backend, credentialsFile, email) {
	const accounts = JSON.parse(fs.readFileSync(credentialsFile, "utf8")).accounts
	const account = accounts.find(item => item.email === email)
	if (!account) throw new Error(`${email} is not in the harness seed`)
	const jar = new Map()
	const absorb = response => {
		for (const cookie of response.headers.getSetCookie()) {
			const [pair] = cookie.split(";")
			const index = pair.indexOf("=")
			const name = pair.slice(0, index)
			const value = pair.slice(index + 1)
			if (/max-age=0/i.test(cookie) || value === "") jar.delete(name)
			else jar.set(name, value)
		}
	}
	const call = async (method, route, body, headers = {}) => {
		const response = await fetch(`${backend.base}/api/v1${route}`, {
			method,
			headers: {
				origin: backend.origin,
				cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; "),
				...(body === undefined ? {} : { "content-type": "application/json" }),
				...headers,
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		})
		absorb(response)
		const type = response.headers.get("content-type") ?? ""
		const data = type.includes("json")
			? await response.json()
			: Buffer.from(await response.arrayBuffer())
		return { status: response.status, data }
	}
	const signedIn = await call("POST", "/auth/sign-in/email", { email, password: account.password })
	if (signedIn.status !== 200) throw new Error(`sign-in failed for ${email}: ${signedIn.status}`)
	const session = await call("GET", "/auth/get-session")
	const userId = session.data?.user?.id
	if (!userId) throw new Error(`no session for ${email}`)
	const branches = await call("GET", "/branch-workspaces")
	const companyId = branches.data?.companyId
	const head = branches.data?.branches?.find(branch => branch.isHeadOffice)
	if (!companyId || !head) throw new Error(`no head-office workspace for ${email}`)
	// The same workspace headers the apps send; the server resolves the actor
	// from the session and only binds the request to this context (P02).
	const workspace = {
		"x-workspace-user-id": userId,
		"x-workspace-company-id": companyId,
		"x-workspace-branch-id": String(head.id),
	}
	return {
		companyId,
		branchId: head.id,
		call: (method, route, body, headers = {}) =>
			call(method, route, body, { ...workspace, ...headers }),
	}
}
