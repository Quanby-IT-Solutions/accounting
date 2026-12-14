/**
 * FND-2. Synthetic accounts for the mobile sandbox, one per role.
 *
 * Two roles come straight from the existing demo seeder (`seed:invoicing`).
 * The seeder has no firm administrator and no read-only user, and its files
 * are never modified (CLAUDE.md §1), so those two are created through the
 * running sandbox's own API as the platform demo administrator:
 *
 *   1. POST /client-workspaces           a managed client; the platform demo
 *                                        company becomes an accounting firm
 *   2. users.create (x2)                 a firm administrator and a firm staff
 *                                        member in that firm
 *   3. POST /client-workspaces/{id}/members
 *                                        the staff member gets `viewer` access
 *                                        to the client: the read-only user
 *
 * Every write goes through the server's own validation, page grants and audit
 * log. The only direct database statement clears `must_change_password` for
 * those two accounts, because users.create forces a first-sign-in password
 * change that the mobile app cannot complete before ACC-2. It runs with
 * `docker exec` inside this run's own harness container and nowhere else.
 *
 * Passwords are generated per run and written only to a 0600 file under
 * packages/e2e-web/.auth/ (git-ignored). They are never logged.
 */
import { spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import fs from "node:fs"

/** Containers created by stack.mjs. The only target for the one SQL statement. */
export const HARNESS_CONTAINER = /^qe-e2e-[0-9a-f]{8}$/

export const SANDBOX_CREDENTIALS_PURPOSE = "quanby-mobile-sandbox"

export const SANDBOX_CLIENT_NAME = "Sandbox Client Demo"

/** The four roles FND-2 requires, by stable synthetic email. */
export const SANDBOX_ROLES = [
	{
		role: "business-admin",
		label: "Business administrator",
		email: "admin@north.demo.quanby.example",
		source: "seed:invoicing",
		company: "North Trading Demo",
	},
	{
		role: "firm-admin",
		label: "Accounting-firm administrator",
		email: "firm-admin@sandbox.demo.quanby.example",
		name: "Sandbox Firm Administrator",
		source: "sandbox",
		company: "Quanby Platform Demo (accounting firm)",
	},
	{
		role: "branch-staff",
		label: "Assigned branch staff",
		email: "branch-1@north.demo.quanby.example",
		source: "seed:invoicing",
		company: "North Trading Demo, North Branch",
	},
	{
		role: "read-only",
		label: "Read-only workspace user",
		email: "read-only@sandbox.demo.quanby.example",
		name: "Sandbox Read-only Viewer",
		source: "sandbox",
		company: `${SANDBOX_CLIENT_NAME} (viewer)`,
	},
]

export const PLATFORM_DEMO_EMAIL = "platform@demo.quanby.example"
export const PLATFORM_DEMO_USER_ID = "8b03e600-253a-4a80-9fa6-000000000001"

/**
 * A password that meets NewPasswordSchema (12–128 characters, upper, lower,
 * digit, special, no common stem). 24 random bytes carry the entropy; the
 * fixed prefix only guarantees each character class.
 */
export function generateSandboxPassword() {
	return `Sbx9!${randomBytes(24).toString("base64url")}`
}

/** Read the seeder's 0600 credentials file and return the accounts by email. */
export function readSeedCredentials(file) {
	const parsed = JSON.parse(fs.readFileSync(file, "utf8"))
	if (parsed.purpose !== "quanby-invoicing-demo" || !Array.isArray(parsed.accounts))
		throw new Error("Unexpected demo credentials file.")
	return new Map(parsed.accounts.map(account => [account.email, account]))
}

/** The credentials file handed to mobile developers through the secret channel. */
export function buildCredentialsFile({ apiBaseUrls, accounts }) {
	return {
		purpose: SANDBOX_CREDENTIALS_PURPOSE,
		generatedAt: new Date().toISOString(),
		apiBaseUrls,
		accounts: SANDBOX_ROLES.map(role => {
			const account = accounts.get(role.role)
			if (!account?.password) throw new Error(`No credentials for ${role.role}.`)
			return {
				role: role.role,
				label: role.label,
				email: role.email,
				company: role.company,
				password: account.password,
			}
		}),
	}
}

/** Write a JSON file readable only by the current user. Refuses symlinks and non-files. */
export function writePrivateJson(file, value) {
	// lstat, not existsSync: existsSync follows a symlink and misses a dangling one.
	const existing = fs.lstatSync(file, { throwIfNoEntry: false })
	if (existing && !existing.isFile())
		throw new Error("Credentials destination must be a regular file.")
	fs.rmSync(file, { force: true })
	fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
	fs.chmodSync(file, 0o600)
}

/** A minimal cookie-carrying client for the sandbox backend (the same calls the app makes). */
export function apiClient(backendOrigin, origin = backendOrigin) {
	let cookie = ""
	const call = async (method, path, body) => {
		const response = await fetch(`${backendOrigin}/api/v1${path}`, {
			method,
			redirect: "manual",
			headers: {
				origin,
				...(cookie ? { cookie } : {}),
				...(body === undefined ? {} : { "content-type": "application/json" }),
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		})
		const setCookie = response.headers.getSetCookie?.() ?? []
		if (setCookie.length) cookie = setCookie.map(value => value.split(";")[0]).join("; ")
		const text = await response.text()
		let json = null
		try {
			json = text ? JSON.parse(text) : null
		} catch {
			json = null
		}
		return { status: response.status, json }
	}
	return {
		call,
		async signIn(email, password) {
			const result = await call("POST", "/auth/sign-in/email", { email, password })
			if (result.status !== 200)
				throw new Error(`Sign-in failed for ${email} (HTTP ${result.status}).`)
			return result
		},
		async expect(method, path, body, statuses = [200, 201]) {
			const result = await call(method, path, body)
			if (!statuses.includes(result.status)) {
				const message = result.json?.error?.message ?? result.json?.message ?? "no message"
				throw new Error(`${method} ${path} answered ${result.status}: ${message}`)
			}
			return result.json
		},
	}
}

/** Clear the forced first-sign-in password change, only inside a harness container. */
export function clearPasswordChange(container, emails) {
	if (!HARNESS_CONTAINER.test(container))
		throw new Error(`Refusing to write outside a harness container: ${container}`)
	for (const email of emails)
		if (!/^[a-z0-9.-]+@sandbox\.demo\.quanby\.example$/.test(email))
			throw new Error(`Not a sandbox account: ${email}`)
	const list = emails.map(email => `'${email}'`).join(",")
	const result = spawnSync(
		"docker",
		[
			"exec",
			container,
			"psql",
			"-U",
			"postgres",
			"-d",
			"invoicing",
			"-v",
			"ON_ERROR_STOP=1",
			"-qtAc",
			`UPDATE users SET must_change_password = false WHERE email IN (${list}) RETURNING email`,
		],
		{ encoding: "utf8" }
	)
	if (result.status !== 0)
		throw new Error(`Could not finish the sandbox accounts: ${result.stderr.trim()}`)
	const updated = result.stdout
		.split("\n")
		.map(line => line.trim())
		.filter(line => line.includes("@"))
		.sort()
	if (updated.join() !== [...emails].sort().join())
		throw new Error(
			`Not every sandbox account was found (updated: ${updated.length} of ${emails.length}).`
		)
}

/**
 * Create the firm administrator and the read-only user through the API, and
 * return every role's credentials. `companyAdminRoutes` are the page grants
 * for the firm administrator (COMPANY_ADMIN_APP_ROUTE_PATHS).
 */
export async function provisionSandboxAccounts({
	backendOrigin,
	container,
	seedCredentialsFile,
	companyAdminRoutes,
}) {
	const seed = readSeedCredentials(seedCredentialsFile)
	const platform = seed.get(PLATFORM_DEMO_EMAIL)
	if (!platform || platform.id !== PLATFORM_DEMO_USER_ID)
		throw new Error("The platform demo account is missing from the seed.")

	const admin = apiClient(backendOrigin)
	await admin.signIn(platform.email, platform.password)
	const client = await admin.expect("POST", "/client-workspaces", {
		legalName: SANDBOX_CLIENT_NAME,
	})
	const clientId = client?.id ?? client?.companyId
	if (typeof clientId !== "string") throw new Error("Creating the sandbox client returned no id.")

	// Firm staff must be assigned one active branch of the firm (users.service);
	// administrators use all branches and take none.
	const firmBranches = await admin.expect("GET", "/branch-workspaces")
	const firmBranch =
		firmBranches?.branches?.find(branch => branch.isHeadOffice) ?? firmBranches?.branches?.[0]
	if (!Number.isInteger(firmBranch?.id)) throw new Error("The firm has no branch for its staff.")

	const created = new Map()
	for (const role of SANDBOX_ROLES.filter(item => item.source === "sandbox")) {
		const password = generateSandboxPassword()
		const isFirmAdmin = role.role === "firm-admin"
		const user = await admin.expect("POST", "/users", {
			email: role.email,
			name: role.name,
			password,
			isAdmin: isFirmAdmin,
			role: isFirmAdmin ? "super_administrator" : "accountant",
			...(isFirmAdmin ? { allowedRoutes: companyAdminRoutes } : { branchId: firmBranch.id }),
		})
		if (typeof user?.id !== "string") throw new Error(`Creating ${role.role} returned no id.`)
		created.set(role.role, { id: user.id, email: role.email, password })
	}
	await admin.expect("POST", `/client-workspaces/${clientId}/members`, {
		userId: created.get("read-only").id,
		role: "viewer",
	})
	clearPasswordChange(
		container,
		[...created.values()].map(account => account.email)
	)

	const accounts = new Map(created)
	for (const role of SANDBOX_ROLES.filter(item => item.source === "seed:invoicing")) {
		const account = seed.get(role.email)
		if (!account) throw new Error(`${role.email} is missing from the seed.`)
		accounts.set(role.role, { id: account.id, email: account.email, password: account.password })
	}
	return { clientId, accounts }
}

// ── ACC-1: email second factor ─────────────────────────────────────────

/** A sandbox account with two-factor on, for the code screen. Not one of the four roles. */
export const SANDBOX_TWO_FACTOR_ACCOUNT = {
	role: "two-factor",
	label: "Account with email two-factor",
	email: "two-factor@sandbox.demo.quanby.example",
	name: "Sandbox Two-Factor Staff",
	company: "North Trading Demo, Head Office",
}

/** The six-digit code from a "Verification Code" email body (HTML). */
export function codeFromEmail(html) {
	const after = String(html).slice(String(html).indexOf("Verification Code"))
	const match = after.match(/>\s*(\d{6})\s*</)
	if (!match) throw new Error("No verification code in the email.")
	return match[1]
}

/**
 * The newest code emailed to [email] after [since] (ISO time), read from the
 * sandbox's Mailpit API. Polls for up to 15 seconds.
 */
export async function latestEmailedCode(mailApi, email, since) {
	const deadline = Date.now() + 15_000
	while (Date.now() < deadline) {
		const list = await (await fetch(`${mailApi}/api/v1/messages?limit=50`)).json()
		const message = (list.messages ?? [])
			.filter(item => item.To?.some(to => to.Address?.toLowerCase() === email.toLowerCase()))
			.filter(item => !since || new Date(item.Created) > new Date(since))
			.sort((a, b) => new Date(b.Created) - new Date(a.Created))[0]
		if (message) {
			const full = await (await fetch(`${mailApi}/api/v1/message/${message.ID}`)).json()
			return codeFromEmail(full.HTML ?? full.Text ?? "")
		}
		await new Promise(resolve => setTimeout(resolve, 300))
	}
	throw new Error(`No email reached ${email}.`)
}

/**
 * Creates the two-factor account through the API ([admin] is North's
 * administrator, users.create), then turns two-factor on the way the web account page does:
 * signed in as that user, an "enable" code by email, verified. Returns its
 * credentials. Two-factor requests are spaced past the server's limiter.
 */
/** North's administrator, signed in once and shared (sign-in is limited to 10 a minute). */
export async function northAdminClient({ backendOrigin, seedCredentialsFile, appOrigin }) {
	const northAdmin = readSeedCredentials(seedCredentialsFile).get("admin@north.demo.quanby.example")
	if (!northAdmin) throw new Error("The North administrator is missing from the seed.")
	const admin = apiClient(backendOrigin, appOrigin)
	await admin.signIn(northAdmin.email, northAdmin.password)
	return admin
}

export async function provisionTwoFactorAccount({
	admin,
	backendOrigin,
	container,
	mailApi,
	appOrigin,
}) {
	const branches = await admin.expect("GET", "/branch-workspaces")
	const branch = branches?.branches?.find(item => item.isHeadOffice) ?? branches?.branches?.[0]
	if (!Number.isInteger(branch?.id))
		throw new Error("North has no branch for the two-factor account.")

	const password = generateSandboxPassword()
	const user = await admin.expect("POST", "/users", {
		email: SANDBOX_TWO_FACTOR_ACCOUNT.email,
		name: SANDBOX_TWO_FACTOR_ACCOUNT.name,
		password,
		isAdmin: false,
		role: "accountant",
		branchId: branch.id,
	})
	if (typeof user?.id !== "string")
		throw new Error("Creating the two-factor account returned no id.")
	clearPasswordChange(container, [SANDBOX_TWO_FACTOR_ACCOUNT.email])

	const self = apiClient(backendOrigin, appOrigin)
	await self.signIn(SANDBOX_TWO_FACTOR_ACCOUNT.email, password)
	const since = new Date(Date.now() - 1000).toISOString()
	await self.expect("POST", "/auth/two-factor/send-otp", { purpose: "enable", trustDevice: true })
	const code = await latestEmailedCode(mailApi, SANDBOX_TWO_FACTOR_ACCOUNT.email, since)
	await self.expect("POST", "/auth/two-factor/verify-otp", { code })
	// The server's /two-factor/* limiter resets after 10 quiet seconds.
	await new Promise(resolve => setTimeout(resolve, 10_500))
	return { id: user.id, email: SANDBOX_TWO_FACTOR_ACCOUNT.email, password }
}

// ── ACC-2: required password change ────────────────────────────────────

/** A sandbox account that must set a new password at its first sign-in. */
export const SANDBOX_PASSWORD_CHANGE_ACCOUNT = {
	role: "password-change",
	label: "Account that must change its password",
	email: "password-change@sandbox.demo.quanby.example",
	name: "Sandbox Password-Change Staff",
	company: "North Trading Demo, Head Office",
}

/**
 * Creates the account through the API as North's administrator. users.create
 * sets `mustChangePassword`, exactly like an administrator-issued temporary
 * password; the flag is left on.
 */
export async function provisionPasswordChangeAccount({ admin }) {
	const branches = await admin.expect("GET", "/branch-workspaces")
	const branch = branches?.branches?.find(item => item.isHeadOffice) ?? branches?.branches?.[0]
	const password = generateSandboxPassword()
	const user = await admin.expect("POST", "/users", {
		email: SANDBOX_PASSWORD_CHANGE_ACCOUNT.email,
		name: SANDBOX_PASSWORD_CHANGE_ACCOUNT.name,
		password,
		isAdmin: false,
		role: "accountant",
		branchId: branch.id,
	})
	if (typeof user?.id !== "string")
		throw new Error("Creating the password-change account returned no id.")
	return { id: user.id, email: SANDBOX_PASSWORD_CHANGE_ACCOUNT.email, password }
}
