import { randomBytes } from "node:crypto"
import { existsSync, lstatSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs"
import path from "node:path"
import { parseEnv } from "node:util"

export class HybridConfigurationError extends Error {
	constructor(public readonly code: string) {
		super(code)
		this.name = "HybridConfigurationError"
	}
}
function fail(code: string): never {
	throw new HybridConfigurationError(code)
}
type Environment = Record<string, string | undefined>
export function parseConfigurationArguments(args: string[]) {
	if (args.length === 1 && args[0] === "--help") return { help: true as const }
	let target: string | undefined
	let root: string | undefined
	let output: string | undefined
	for (let index = 0; index < args.length; index += 2) {
		const value = args[index + 1]
		if (!value) fail("HYBRID_CONFIG_INVALID_ARGUMENTS")
		switch (args[index]) {
			case "--target":
				if (target) fail("HYBRID_CONFIG_INVALID_ARGUMENTS")
				target = value
				break
			case "--root":
				if (root) fail("HYBRID_CONFIG_INVALID_ARGUMENTS")
				root = value
				break
			case "--output":
				if (output) fail("HYBRID_CONFIG_INVALID_ARGUMENTS")
				output = value
				break
			default:
				fail("HYBRID_CONFIG_INVALID_ARGUMENTS")
		}
	}
	if (target !== "aws" && target !== "laptop") fail("HYBRID_CONFIG_TARGET_REQUIRED")
	return {
		help: false as const,
		target: target as "aws" | "laptop",
		root: path.resolve(root || process.cwd()),
		output,
	}
}
function quote(value: string) {
	if (/[\u0000\r\n']/.test(value)) fail("HYBRID_CONFIG_UNSAFE_VALUE")
	return `'${value}'`
}
/** Normalize credentials for a literal Compose env-file without shell expansion. */
export function privateDatabaseUrl(value: string) {
	let url: URL
	try {
		url = new URL(value)
	} catch {
		fail("HYBRID_CONFIG_DATABASE_URL_INVALID")
	}
	if (!["postgres:", "postgresql:"].includes(url!.protocol) || !url!.hostname || url!.hash)
		fail("HYBRID_CONFIG_DATABASE_URL_INVALID")
	try {
		url!.username = encodeURIComponent(decodeURIComponent(url!.username)).replaceAll("'", "%27")
		url!.password = encodeURIComponent(decodeURIComponent(url!.password)).replaceAll("'", "%27")
	} catch {
		fail("HYBRID_CONFIG_DATABASE_URL_INVALID")
	}
	return url!.toString().replaceAll("'", "%27")
}
export function buildHybridEnvironment(
	target: "aws" | "laptop",
	backend: Environment,
	root: Environment,
	random = () => randomBytes(32).toString("hex")
) {
	const database = backend.DATABASE_URL || backend.POSTGRES_URL
	if (!database) fail("HYBRID_CONFIG_DATABASE_URL_REQUIRED")
	const session = backend.STORAGE_MIRROR_DATABASE_URL || backend.REALTIME_DATABASE_URL || database!
	const explicitMode = backend.DB_SSL_MODE || backend.DRIZZLE_SSL_MODE
	let ssl =
		explicitMode ||
		new URL(privateDatabaseUrl(database!)).searchParams.get("sslmode") ||
		"verify-full"
	if (ssl === "require" && backend.DB_ALLOW_UNVERIFIED_TLS_IN_DEVELOPMENT === "true")
		ssl = "no-verify"
	if (!["verify-full", "verify-ca", "require", "no-verify"].includes(ssl))
		fail("HYBRID_CONFIG_REMOTE_TLS_REQUIRED")
	const result: Record<string, string> = {
		APP_URL: target === "aws" ? "https://qaccounting.quanbyit.com" : "http://localhost:3001",
		GATEWAY_BIND: "127.0.0.1",
		GATEWAY_PORT: "3001",
		DEPLOYMENT_MODE: target === "aws" ? "cloud" : "onpremise",
		BACKGROUND_JOBS_ENABLED: target === "aws" ? "true" : "false",
		STORAGE_MIRROR_NODE_ID: target === "aws" ? "aws-production" : `laptop-${random().slice(0, 12)}`,
		HYBRID_DATABASE_URL: privateDatabaseUrl(database!),
		HYBRID_REALTIME_DATABASE_URL: privateDatabaseUrl(session),
		HYBRID_DB_SSL_MODE: ssl,
		LOCAL_STORAGE_TOKEN: random(),
		PADDLEOCR_TOKEN:
			(root.PADDLEOCR_TOKEN || backend.PADDLEOCR_TOKEN || "").length >= 32
				? (root.PADDLEOCR_TOKEN || backend.PADDLEOCR_TOKEN)!
				: random(),
		LOCAL_MIRROR_POSTGRES_IMAGE: "postgres:16-alpine",
		LOCAL_MIRROR_ADMIN_PASSWORD: random(),
		LOCAL_MIRROR_APP_PASSWORD: random(),
	}
	if (target === "laptop") {
		if (backend.SMTP_HOST) {
			result.HYBRID_SMTP_HOST = backend.SMTP_HOST
			result.HYBRID_SMTP_PORT = backend.SMTP_PORT || (backend.SMTP_SECURE === "true" ? "465" : "25")
			result.HYBRID_SMTP_SECURE = backend.SMTP_SECURE || "false"
		} else if (backend.EMAIL_USER && backend.EMAIL_PASS) {
			result.HYBRID_SMTP_HOST = "smtp.gmail.com"
			result.HYBRID_SMTP_PORT = "465"
			result.HYBRID_SMTP_SECURE = "true"
		}
	}
	const settings = Object.entries(result)
		.map(([key, value]) => `${key}=${quote(value)}`)
		.join("\n")
	return `# Private generated hybrid settings. Do not commit or paste credentials into chat.\n# Existing authentication secret, AWS credentials and email credentials stay in apps/backend/.env.\n${settings}\n`
}
const ROOT_BLOCK_START = "# BEGIN QCAS HYBRID SETTINGS"
const ROOT_BLOCK_END = "# END QCAS HYBRID SETTINGS"

/** Keep unrelated records, including multiline values containing assignment-like text. */
export function mergeRootEnvironment(contents: string, updates: Record<string, string>) {
	const lines = contents.split(/\r?\n/)
	const retained: string[] = []
	for (let index = 0; index < lines.length; index++) {
		const line = lines[index]!
		if (line === ROOT_BLOCK_START || line === ROOT_BLOCK_END) continue
		const record = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/)
		let last = index
		const opening = record?.[2]?.[0]
		if (opening && ["'", '"', "`"].includes(opening)) {
			let found = false
			for (; last < lines.length && !found; last++) {
				const value = last === index ? record![2]! : lines[last]!
				for (let position = last === index ? 1 : 0; position < value.length; position++) {
					if (opening === '"' && value[position] === "\\") {
						position++
						continue
					}
					if (value[position] === opening) {
						found = true
						break
					}
				}
			}
			if (!found) fail("HYBRID_CONFIG_SOURCE_INVALID")
			last--
		}
		if (!record || !Object.hasOwn(updates, record[1]!))
			retained.push(...lines.slice(index, last + 1))
		index = last
	}
	const original = retained.join("\n").trimEnd()
	const settings = Object.entries(updates)
		.map(([key, value]) => `${key}=${quote(value)}`)
		.join("\n")
	const prefix = original ? `${original}\n\n` : ""
	return `${prefix}${ROOT_BLOCK_START}\n${settings}\n${ROOT_BLOCK_END}\n`
}

function readPrivateEnvironment(filename: string): Environment {
	try {
		return existsSync(filename) ? parseEnv(readFileSync(filename, "utf8")) : {}
	} catch {
		fail("HYBRID_CONFIG_SOURCE_INVALID")
	}
}

const STABLE_SETTINGS = [
	"HYBRID_DATABASE_URL",
	"HYBRID_REALTIME_DATABASE_URL",
	"HYBRID_DB_SSL_MODE",
	"LOCAL_STORAGE_TOKEN",
	"PADDLEOCR_TOKEN",
	"LOCAL_MIRROR_POSTGRES_IMAGE",
	"LOCAL_MIRROR_ADMIN_PASSWORD",
	"LOCAL_MIRROR_APP_PASSWORD",
	"LOCAL_FILE_MEMORY_LIMIT",
	"HYBRID_SMTP_HOST",
	"HYBRID_SMTP_PORT",
	"HYBRID_SMTP_SECURE",
] as const

export function runHybridConfigurationCommand(args: string[]) {
	const options = parseConfigurationArguments(args)
	if (options.help) return { status: "help" as const }
	const filename = path.resolve(options.root, options.output || ".env")
	const relative = path.relative(options.root, filename)
	if (
		!relative ||
		relative.startsWith("..") ||
		path.isAbsolute(relative) ||
		!/^(?:\.env|\.env\.hybrid(?:\.(?:aws|laptop))?)$/.test(relative)
	)
		fail("HYBRID_CONFIG_OUTPUT_INVALID")
	const isRoot = relative === ".env"
	if (!isRoot && existsSync(filename)) return { status: "preserved" as const, path: filename }
	const source = path.join(options.root, "apps/backend/.env")
	if (!existsSync(source)) fail("HYBRID_CONFIG_BACKEND_ENV_MISSING")
	if (
		existsSync(filename) &&
		(!lstatSync(filename).isFile() || lstatSync(filename).isSymbolicLink())
	)
		fail("HYBRID_CONFIG_OUTPUT_NOT_REGULAR")
	const backend = readPrivateEnvironment(source)
	const rootFile = path.join(options.root, ".env")
	let rootContents = ""
	let root: Environment
	try {
		rootContents = existsSync(rootFile) ? readFileSync(rootFile, "utf8") : ""
		root = parseEnv(rootContents)
	} catch {
		fail("HYBRID_CONFIG_SOURCE_INVALID")
	}
	let contents = buildHybridEnvironment(options.target, backend, root)
	let previous = ""
	if (isRoot) {
		previous = rootContents
		const expectedMode = options.target === "aws" ? "cloud" : "onpremise"
		if (root.STORAGE_MIRROR_NODE_ID && root.DEPLOYMENT_MODE !== expectedMode)
			fail("HYBRID_CONFIG_ROOT_TARGET_MISMATCH")
		let profile: Environment = {}
		if (!root.STORAGE_MIRROR_NODE_ID) {
			const candidates =
				options.target === "aws" ? [".env.hybrid.aws", ".env.hybrid"] : [".env.hybrid.laptop"]
			const legacy = candidates
				.map(name => path.join(options.root, name))
				.find(name => existsSync(name))
			if (legacy) profile = readPrivateEnvironment(legacy)
			if (profile.DEPLOYMENT_MODE && profile.DEPLOYMENT_MODE !== expectedMode)
				fail("HYBRID_CONFIG_PROFILE_TARGET_MISMATCH")
		}
		const updates: Record<string, string> = {}
		for (const [key, value] of Object.entries(parseEnv(contents)))
			if (value !== undefined) updates[key] = value
		for (const key of STABLE_SETTINGS) {
			const value = root[key] || profile[key]
			if (value) updates[key] = key.endsWith("DATABASE_URL") ? privateDatabaseUrl(value) : value
		}
		const identity = root.STORAGE_MIRROR_NODE_ID || profile.STORAGE_MIRROR_NODE_ID
		if (identity) updates.STORAGE_MIRROR_NODE_ID = identity
		const sameTarget = root.STORAGE_MIRROR_NODE_ID ? root : profile
		for (const key of ["APP_URL", "GATEWAY_BIND", "GATEWAY_PORT", "BACKGROUND_JOBS_ENABLED"])
			if (sameTarget[key]) updates[key] = sameTarget[key]!
		// The current host's explicit gateway binding wins over an imported profile.
		for (const key of ["GATEWAY_BIND", "GATEWAY_PORT"]) if (root[key]) updates[key] = root[key]!
		updates.NEXT_PUBLIC_APP_URL = updates.APP_URL!
		updates.NEXT_PUBLIC_API_BASE_URL = `${updates.APP_URL}/api`
		updates.NEXT_PUBLIC_API_VERSION = "v1"
		if (!["verify-full", "verify-ca", "require", "no-verify"].includes(updates.HYBRID_DB_SSL_MODE!))
			fail("HYBRID_CONFIG_REMOTE_TLS_REQUIRED")
		if (
			!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/.test(updates.STORAGE_MIRROR_NODE_ID!) ||
			updates.STORAGE_MIRROR_NODE_ID === "laptop-CHANGE_ME"
		)
			fail("HYBRID_CONFIG_NODE_ID_INVALID")
		if (["LOCAL_STORAGE_TOKEN", "PADDLEOCR_TOKEN"].some(key => (updates[key] || "").length < 32))
			fail("HYBRID_CONFIG_TOKEN_INVALID")
		contents = mergeRootEnvironment(previous, updates)
	}
	const temporary = path.join(
		options.root,
		`.env.root-merge-${randomBytes(12).toString("hex")}.tmp`
	)
	try {
		if (isRoot) {
			writeFileSync(temporary, contents, { mode: 0o600, flag: "wx" })
			if ((existsSync(filename) ? readFileSync(filename, "utf8") : "") !== previous)
				fail("HYBRID_CONFIG_CONCURRENT_EDIT")
			renameSync(temporary, filename)
		} else writeFileSync(filename, contents, { mode: 0o600, flag: "wx" })
	} catch (error) {
		if (error instanceof HybridConfigurationError) throw error
		fail("HYBRID_CONFIG_WRITE_FAILED")
	} finally {
		if (existsSync(temporary)) unlinkSync(temporary)
	}
	return {
		status: isRoot && previous ? ("updated" as const) : ("created" as const),
		path: filename,
	}
}
if (require.main === module) {
	try {
		const result = runHybridConfigurationCommand(process.argv.slice(2))
		if (result.status === "help")
			console.log(
				"Merge hybrid settings into root .env without printing secrets: --target aws|laptop [--root PATH]. Unrelated values and existing tokens are preserved. Optional --output .env.hybrid|.env.hybrid.aws|.env.hybrid.laptop creates a separate file without overwriting it."
			)
		else
			console.log(
				`Hybrid configuration ${result.status}: ${result.path}. Secret values were not printed.`
			)
	} catch (error) {
		console.error(
			`Hybrid configuration failed (${error instanceof HybridConfigurationError ? error.code : "HYBRID_CONFIG_FAILED"}).`
		)
		process.exitCode = 1
	}
}
