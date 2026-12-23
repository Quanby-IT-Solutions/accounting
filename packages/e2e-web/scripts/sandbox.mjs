#!/usr/bin/env node
/**
 * FND-2. Disposable mobile sandbox.
 *
 *   pnpm --filter @repo/e2e-web sandbox            # start and keep running (Ctrl-C stops and deletes it)
 *   pnpm --filter @repo/e2e-web sandbox -- --once  # start, verify, tear down (CI and checks)
 *
 * Database: the E2E-2 harness (stack.mjs, `servers: false`) starts its own
 * Postgres container (database `invoicing`, random password, loopback port),
 * runs `pnpm --filter @repo/db push` and the existing `seed:invoicing`. No
 * database URL is ever read from .env or the shell, so the shared `invoicing`
 * database is unreachable.
 *
 * Backend: built and started here from an empty working directory, with the
 * app's origins allowed (iOS simulator, Android emulator, SANDBOX_EXTRA_ORIGINS
 * for a phone's LAN address). It runs twice:
 *   1. with the platform demo account allowlisted, to create the firm
 *      administrator and read-only accounts through the API (sandbox-accounts.mjs);
 *   2. restarted with the read-only account added to PLATFORM_ADMIN_USER_IDS,
 *      because the server honours a `viewer` client membership only for
 *      allowlisted users (packages/db/src/workspace-access.ts). That is how a
 *      read-only workspace user exists in production today.
 * Then each role's server facts are checked with the calls the app makes, and
 * every credential goes to packages/e2e-web/.auth/sandbox-accounts.json (0600,
 * git-ignored). Passwords are new on every run and never logged.
 *
 * Environment: SANDBOX_SKIP_BUILD=1 reuses the existing backend build.
 * SANDBOX_PORT moves the backend (default 3000).
 */
import { spawn, spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import fs from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"

import {
	apiClient,
	buildCredentialsFile,
	northAdminClient,
	PLATFORM_DEMO_USER_ID,
	provisionPasswordChangeAccount,
	provisionSandboxAccounts,
	provisionTwoFactorAccount,
	SANDBOX_CLIENT_NAME,
	SANDBOX_PASSWORD_CHANGE_ACCOUNT,
	SANDBOX_ROLES,
	SANDBOX_TWO_FACTOR_ACCOUNT,
	writePrivateJson,
} from "./sandbox-accounts.mjs"
import { AUTH_DIR, childEnv, killTree, pnpmCommand, REPO_ROOT, startStack } from "./stack.mjs"

export const SANDBOX_CREDENTIALS_FILE = path.join(AUTH_DIR, "sandbox-accounts.json")

const log = message => console.log(`[sandbox] ${message}`)

/** Origins the app sends as `Origin` (its API host), for every way of reaching the sandbox. */
export function sandboxOrigins(port, extra = "") {
	const origins = [
		`http://localhost:${port}`,
		`http://127.0.0.1:${port}`,
		`http://10.0.2.2:${port}`,
		...extra
			.split(",")
			.map(value => value.trim())
			.filter(Boolean),
	]
	return [...new Set(origins.map(value => new URL(value).origin))]
}

function portFree(port) {
	return new Promise(resolve => {
		const server = net.createServer()
		server.once("error", () => resolve(false))
		server.listen(port, "0.0.0.0", () => server.close(() => resolve(true)))
	})
}

const MAILPIT_IMAGE = "axllent/mailpit:v1.24.1"

/**
 * A Mailpit container (SMTP sink with an inbox UI and API) on loopback
 * ports. Emails the sandbox sends, such as second-factor codes, land here
 * instead of anyone's mailbox (ACC-1).
 */
function startMailpit() {
	const name = `qe-mail-${randomBytes(4).toString("hex")}`
	const run = spawnSync(
		"docker",
		[
			"run",
			"-d",
			"--rm",
			"--name",
			name,
			"-p",
			"127.0.0.1::1025",
			"-p",
			"127.0.0.1::8025",
			MAILPIT_IMAGE,
		],
		{ encoding: "utf8" }
	)
	if (run.status !== 0) throw new Error(`could not start Mailpit: ${run.stderr.trim()}`)
	const port = inner =>
		spawnSync("docker", ["port", name, `${inner}/tcp`], { encoding: "utf8" })
			.stdout.trim()
			.split(":")
			.pop()
	const stop = () => spawnSync("docker", ["rm", "-f", name], { stdio: "ignore" })
	// Synchronous, on every exit: the harness's Ctrl-C handler exits at once,
	// before any async cleanup could run.
	process.once("exit", stop)
	return { name, smtpPort: port(1025), apiPort: port(8025), stop }
}

/** The sandbox backend: start, stop and restart with a different allowlist. */
function backendRunner({ databaseUrl, dbTls, port, origins, mail }) {
	const secret = randomBytes(32).toString("base64")
	const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "qe-sandbox-backend-"))
	const storage = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "qe-sandbox-storage-")))
	const origin = `http://localhost:${port}`
	let child = null
	const lines = []
	const stop = async () => {
		if (!child || child.exitCode !== null) return
		const exited = new Promise(resolve => child.once("exit", resolve))
		killTree(child.pid)
		await exited
	}
	const start = async allowlist => {
		await stop()
		const env = childEnv({
			NODE_ENV: "development",
			DATABASE_URL: databaseUrl,
			...dbTls,
			PORT: String(port),
			// On-premise is the mode that sends through a configurable SMTP host;
			// the sandbox's is Mailpit. Auth, sessions and OTP are the same code.
			DEPLOYMENT_MODE: "onpremise",
			SMTP_HOST: "127.0.0.1",
			SMTP_PORT: String(mail.smtpPort),
			SMTP_SECURE: "false",
			EMAIL_USER: "no-reply@sandbox.demo.quanby.example",
			LOGO_PATH: path.join(REPO_ROOT, "apps/backend/src/assets/quanby-e-invoicing-mark.png"),
			BACKGROUND_JOBS_ENABLED: "false",
			CORS_ORIGINS: origins.join(","),
			BETTER_AUTH_TRUSTED_ORIGINS: origins.join(","),
			BETTER_AUTH_URL: origin,
			FRONTEND_URL: origin,
			BETTER_AUTH_SECRET: secret,
			FILE_STORAGE_MODE: "local",
			LOCAL_STORAGE_PATH: storage,
			PLATFORM_ADMIN_USER_IDS: allowlist.join(","),
		})
		child = spawn(process.execPath, [path.join(REPO_ROOT, "apps/backend/dist/main.js")], {
			cwd,
			env,
			stdio: ["ignore", "pipe", "pipe"],
			detached: process.platform !== "win32",
		})
		const keep = chunk => {
			for (const line of chunk.toString().split(/\r?\n/)) if (line) lines.push(line)
		}
		child.stdout.on("data", keep)
		child.stderr.on("data", keep)
		const deadline = Date.now() + 120_000
		while (Date.now() < deadline) {
			if (child.exitCode !== null) break
			try {
				if ((await fetch(`${origin}/api/v1/health`)).status < 500) return
			} catch {
				// not listening yet
			}
			await new Promise(resolve => setTimeout(resolve, 500))
		}
		throw new Error(`backend did not start:\n${lines.slice(-30).join("\n")}`)
	}
	const cleanup = () => {
		fs.rmSync(cwd, { recursive: true, force: true })
		fs.rmSync(storage, { recursive: true, force: true })
	}
	return {
		start,
		stop,
		cleanup,
		origin,
		errorLines: () => lines.filter(line => /\bERROR\b/.test(line)),
		problemLines: () => lines.filter(line => /\b(ERROR|WARN)\b/.test(line)),
	}
}

/** What each role must look like to the server. Throws on the first mismatch. */
export async function verifyRoles(backendOrigin, accounts, clientId, appOrigin) {
	const facts = {}
	for (const role of SANDBOX_ROLES) {
		const account = accounts.get(role.role)
		const api = apiClient(backendOrigin, appOrigin)
		await api.signIn(account.email, account.password)
		const session = await api.expect("GET", "/auth/get-session")
		if (session?.user?.email !== role.email)
			throw new Error(`${role.role}: session is for another user`)
		const workspaces = await api.expect("GET", "/client-workspaces")
		const branches = await api.expect("GET", "/branch-workspaces")
		const fact = {
			selector: workspaces.selectorPolicy?.mode,
			companyAdmin: branches?.isAdmin ?? null,
			assignedBranchId: branches?.assignedBranchId ?? null,
		}
		if (
			role.role === "business-admin" &&
			!(fact.companyAdmin === true && fact.assignedBranchId === null)
		)
			throw new Error(
				`business-admin: expected a company administrator with no branch lock, got ${JSON.stringify(fact)}`
			)
		if (
			role.role === "branch-staff" &&
			!(fact.companyAdmin === false && Number.isInteger(fact.assignedBranchId))
		)
			throw new Error(
				`branch-staff: expected staff locked to one branch, got ${JSON.stringify(fact)}`
			)
		if (role.role === "firm-admin") {
			if (fact.selector !== "firm_admin")
				throw new Error(`firm-admin: selector is ${fact.selector}, not firm_admin`)
			if (!workspaces.workspaces?.some(item => item.id === clientId))
				throw new Error("firm-admin: the sandbox client is not in its portfolio")
			await api.expect("POST", "/client-workspaces/switch", { companyId: clientId })
			const inClient = (await api.expect("GET", "/auth/get-session"))?.user ?? {}
			if (inClient.companyId !== clientId || inClient.isFirmAdmin !== true)
				throw new Error("firm-admin: could not act for the client")
			fact.actsForClient = true
		}
		if (role.role === "read-only") {
			await api.expect("POST", "/client-workspaces/switch", { companyId: clientId })
			const user = (await api.expect("GET", "/auth/get-session"))?.user ?? {}
			if (
				user.companyId !== clientId ||
				user.workspaceRole !== "viewer" ||
				user.isReadOnlyWorkspace !== true
			)
				throw new Error(
					`read-only: expected a viewer session in the client, got ${JSON.stringify({ companyId: user.companyId, workspaceRole: user.workspaceRole, isReadOnlyWorkspace: user.isReadOnlyWorkspace })}`
				)
			// Reads work; a business write is refused by the global guard.
			await api.expect("GET", "/sales-invoice-official-receipt/invoices")
			const write = await api.call("POST", "/workspace-data/customers", {
				mode: "create",
				name: "Blocked write",
			})
			const message = write.json?.error?.message ?? write.json?.message
			if (write.status !== 403 || message !== "This client workspace is read-only")
				throw new Error(
					`read-only: a write answered ${write.status} (${message}), not 403 read-only`
				)
			fact.workspaceRole = user.workspaceRole
			fact.isReadOnlyWorkspace = user.isReadOnlyWorkspace
			fact.writeRefused = write.status
		}
		facts[role.role] = fact
	}
	return facts
}

async function main() {
	const once = process.argv.includes("--once")
	const port = Number(process.env.SANDBOX_PORT ?? 3000)
	const origins = sandboxOrigins(port, process.env.SANDBOX_EXTRA_ORIGINS)
	if (!(await portFree(port)))
		throw new Error(`port ${port} is in use; stop the dev backend or set SANDBOX_PORT`)

	let stack
	let backend
	let mail
	const shutdown = async () => {
		// Everything the backend complained about while people used the
		// sandbox, not only during startup.
		const problems = backend?.problemLines() ?? []
		if (backend)
			log(
				problems.length
					? `backend logged ${problems.length} ERROR/WARN line(s) while running:\n${problems.join("\n")}`
					: "backend logged no ERROR or WARN lines while running"
			)
		await backend?.stop()
		backend?.cleanup()
		mail?.stop()
		stack?.stop()
	}
	process.once("SIGINT", () => shutdown().then(() => process.exit(130)))
	process.once("SIGTERM", () => shutdown().then(() => process.exit(143)))
	try {
		stack = await startStack({ servers: false })
		if (process.env.SANDBOX_SKIP_BUILD !== "1") {
			log("building the backend")
			const [command, args, shell] = pnpmCommand([
				"turbo",
				"run",
				"build",
				"--filter=@repo/backend",
			])
			const build = spawnSync(command, args, {
				...shell,
				cwd: REPO_ROOT,
				env: childEnv(),
				stdio: "inherit",
			})
			if (build.status !== 0) throw new Error("backend build failed")
		}
		const { COMPANY_ADMIN_APP_ROUTE_PATHS } = await import(
			pathToFileURL(path.join(REPO_ROOT, "packages/contracts/dist/app-routes.js")).href
		)

		mail = startMailpit()
		const mailApi = `http://127.0.0.1:${mail.apiPort}`
		backend = backendRunner({
			databaseUrl: stack.databaseUrl,
			dbTls: stack.dbTls,
			port,
			origins,
			mail,
		})
		log("phase 1: creating the firm administrator and read-only accounts through the API")
		await backend.start([PLATFORM_DEMO_USER_ID])
		const { clientId, accounts } = await provisionSandboxAccounts({
			backendOrigin: backend.origin,
			container: stack.container,
			seedCredentialsFile: stack.credentialsFile,
			companyAdminRoutes: COMPANY_ADMIN_APP_ROUTE_PATHS,
		})
		log("phase 2: restarting with the read-only account allowlisted for its viewer membership")
		await backend.start([PLATFORM_DEMO_USER_ID, accounts.get("read-only").id])

		// Check every role as the Android emulator would call it: its API host as Origin.
		const appOrigin = `http://10.0.2.2:${port}`
		const facts = await verifyRoles(backend.origin, accounts, clientId, appOrigin)

		log("creating the two-factor account and turning two-factor on")
		const admin = await northAdminClient({
			backendOrigin: backend.origin,
			seedCredentialsFile: stack.credentialsFile,
			appOrigin,
		})
		const twoFactor = await provisionTwoFactorAccount({
			admin,
			backendOrigin: backend.origin,
			container: stack.container,
			mailApi,
			appOrigin,
		})
		const challenge = await apiClient(backend.origin, appOrigin).call(
			"POST",
			"/auth/sign-in/email",
			{
				email: twoFactor.email,
				password: twoFactor.password,
			}
		)
		if (challenge.json?.twoFactorRedirect !== true)
			throw new Error("two-factor: sign-in did not ask for a code")

		log("creating the account that must change its password")
		const passwordChange = await provisionPasswordChangeAccount({ admin })
		const required = await apiClient(backend.origin, appOrigin).signIn(
			passwordChange.email,
			passwordChange.password
		)
		if (required.json?.user?.mustChangePassword !== true)
			throw new Error("password-change: sign-in did not report a required change")
		const apiBaseUrls = {
			iosSimulator: `http://localhost:${port}/api`,
			androidEmulator: `http://10.0.2.2:${port}/api`,
		}
		writePrivateJson(SANDBOX_CREDENTIALS_FILE, {
			...buildCredentialsFile({ apiBaseUrls, accounts }),
			clientWorkspaceId: clientId,
			mailInbox: {
				web: mailApi,
				androidEmulator: `http://10.0.2.2:${mail.apiPort}`,
			},
			passwordChangeAccount: {
				role: SANDBOX_PASSWORD_CHANGE_ACCOUNT.role,
				label: SANDBOX_PASSWORD_CHANGE_ACCOUNT.label,
				email: passwordChange.email,
				company: SANDBOX_PASSWORD_CHANGE_ACCOUNT.company,
				password: passwordChange.password,
			},
			twoFactorAccount: {
				role: SANDBOX_TWO_FACTOR_ACCOUNT.role,
				label: SANDBOX_TWO_FACTOR_ACCOUNT.label,
				email: twoFactor.email,
				company: SANDBOX_TWO_FACTOR_ACCOUNT.company,
				password: twoFactor.password,
			},
		})

		log(`database: harness container ${stack.container} (throwaway; never the shared database)`)
		log(`client workspace: ${SANDBOX_CLIENT_NAME}`)
		log(`role two-factor     ${twoFactor.email}  {"twoFactorRedirect":true}`)
		log(`role password-change ${passwordChange.email}  {"mustChangePassword":true}`)
		log(`mail inbox (codes): ${mailApi}`)
		for (const role of SANDBOX_ROLES)
			log(`role ${role.role.padEnd(14)} ${role.email}  ${JSON.stringify(facts[role.role])}`)
		const errors = backend.errorLines()
		log(
			errors.length
				? `backend logged ${errors.length} ERROR line(s):\n${errors.join("\n")}`
				: "backend logged no errors"
		)
		log(
			`credentials: ${path.relative(REPO_ROOT, SANDBOX_CREDENTIALS_FILE)} (0600; deliver only through the secret channel)`
		)
		log(`iOS simulator:    flutter run --dart-define=API_BASE_URL=${apiBaseUrls.iosSimulator}`)
		log(`Android emulator: flutter run --dart-define=API_BASE_URL=${apiBaseUrls.androidEmulator}`)

		if (once) {
			await shutdown()
			log("--once: sandbox verified and removed")
			process.exit(0)
		}
		log("sandbox is running; press Ctrl-C to stop and delete it")
		await new Promise(() => {})
	} catch (error) {
		console.error(`[sandbox] ${error.message}`)
		await shutdown()
		process.exit(1)
	}
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main()
