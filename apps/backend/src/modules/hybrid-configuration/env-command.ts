import { randomBytes } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { parseEnv } from "node:util"

export class HybridConfigurationError extends Error {
	constructor(public readonly code: string) {
		super(code)
		this.name = "HybridConfigurationError"
	}
}
const fail = (code: string): never => {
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
	return (
		"# Private generated hybrid settings. Do not commit or paste credentials into chat.\n# Existing authentication secret, AWS credentials and email credentials stay in apps/backend/.env.\n" +
		Object.entries(result)
			.map(([key, value]) => `${key}=${quote(value)}`)
			.join("\n") +
		"\n"
	)
}
export function runHybridConfigurationCommand(args: string[]) {
	const options = parseConfigurationArguments(args)
	if (options.help) return { status: "help" as const }
	const filename = path.resolve(
		options.root,
		options.output || (options.target === "aws" ? ".env.hybrid" : ".env.hybrid.laptop")
	)
	const relative = path.relative(options.root, filename)
	if (
		!relative ||
		relative.startsWith("..") ||
		path.isAbsolute(relative) ||
		!/^\.env\.hybrid(?:\.(?:aws|laptop))?$/.test(relative)
	)
		fail("HYBRID_CONFIG_OUTPUT_INVALID")
	if (existsSync(filename)) return { status: "preserved" as const, path: filename }
	const source = path.join(options.root, "apps/backend/.env")
	if (!existsSync(source)) fail("HYBRID_CONFIG_BACKEND_ENV_MISSING")
	let backend: Environment
	let root: Environment
	try {
		backend = parseEnv(readFileSync(source, "utf8"))
		root = existsSync(path.join(options.root, ".env"))
			? parseEnv(readFileSync(path.join(options.root, ".env"), "utf8"))
			: {}
	} catch {
		fail("HYBRID_CONFIG_SOURCE_INVALID")
	}
	const contents = buildHybridEnvironment(options.target, backend!, root!)
	try {
		writeFileSync(filename, contents, { mode: 0o600, flag: "wx" })
	} catch {
		fail("HYBRID_CONFIG_WRITE_FAILED")
	}
	return { status: "created" as const, path: filename }
}
if (require.main === module) {
	try {
		const result = runHybridConfigurationCommand(process.argv.slice(2))
		if (result.status === "help")
			console.log(
				"Create private hybrid settings without printing secrets: --target aws|laptop [--root PATH] [--output .env.hybrid|.env.hybrid.aws|.env.hybrid.laptop]. Existing files are preserved."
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
