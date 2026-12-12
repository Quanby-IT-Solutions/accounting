// REL-4 device matrix seed. Run ONLY against a running sandbox (FND-2): its
// backend on http://localhost:3000 and its harness database (container
// qe-e2e-<8 hex>), never a configured database.
//
//   node apps/mobile/integration_test/support/release_matrix_seed.mjs <out.json>
//
// Creates three synthetic North accounts through the real API (as the North
// business administrator): one for the wrong-password and lockout rows, one
// suspended (sandbox database flag), and one branch staff member whose
// assignment the test revokes. Clears the first-sign-in password change on
// them (sandbox database only). Writes their credentials and IDs to <out.json>
// (0600) for the device; prints nothing secret.
import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"

const root = resolve(import.meta.dirname, "../../../..")
const out = process.argv[2]
if (!out) throw new Error("usage: release_matrix_seed.mjs <out.json>")
const base = process.env.SANDBOX_API ?? "http://localhost:3000/api/v1"
const origin = new URL(base).origin
const credentials = JSON.parse(
	readFileSync(join(root, "packages/e2e-web/.auth/sandbox-accounts.json"), "utf8")
)
const account = role => credentials.accounts.find(item => item.role === role)
const container = execFileSync("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8" })
	.split("\n")
	.find(name => /^qe-e2e-[0-9a-f]{8}$/.test(name))
if (!container) throw new Error("No running sandbox database container (qe-e2e-*)")
const sql = statement =>
	execFileSync(
		"docker",
		["exec", container, "psql", "-U", "postgres", "-d", "invoicing", "-tAc", statement],
		{ encoding: "utf8" }
	).trim()

const jar = new Map()
async function call(method, route, body, headers = {}) {
	const response = await fetch(`${base}${route}`, {
		method,
		headers: {
			origin,
			cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "),
			...(body === undefined ? {} : { "content-type": "application/json" }),
			...headers,
		},
		body: body === undefined ? undefined : JSON.stringify(body),
	})
	for (const cookie of response.headers.getSetCookie()) {
		const [pair] = cookie.split(";")
		const at = pair.indexOf("=")
		jar.set(pair.slice(0, at), pair.slice(at + 1))
	}
	const text = await response.text()
	if (response.status >= 300) throw new Error(`${method} ${route}: ${response.status}`)
	return text ? JSON.parse(text) : null
}

const admin = account("business-admin")
await call("POST", "/auth/sign-in/email", { email: admin.email, password: admin.password })
const branches = (await call("GET", "/branch-workspaces")).branches
const head = branches.find(b => b.isHeadOffice) ?? branches[0]
const other = branches.find(b => b.id !== head.id)
const tag = Date.now().toString(36)
const make = async (key, branchId) => {
	const password = `Rel4!${randomBytes(18).toString("base64url")}`
	const email = `rel4-${key}-${tag}@north.demo.quanby.example`
	const user = await call("POST", "/users", {
		email,
		name: `REL-4 ${key}`,
		password,
		isAdmin: false,
		role: "accountant",
		branchId,
	})
	sql(`UPDATE users SET must_change_password = false WHERE id = '${user.id}'`)
	return { id: user.id, email, password }
}
const wrong = await make("lockout", head.id)
const suspended = await make("suspended", head.id)
const revoked = await make("revoked", head.id)
sql(`UPDATE users SET is_suspended = true WHERE id = '${suspended.id}'`)
await call("POST", "/auth/sign-out", {})
writeFileSync(
	out,
	JSON.stringify({ wrong, suspended, revoked, headOffice: head.id, otherBranch: other.id }),
	{ mode: 0o600 }
)
console.log(`REL4 seeded lockout, suspended and revoked accounts (tag ${tag})`)
