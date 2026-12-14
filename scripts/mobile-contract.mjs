#!/usr/bin/env node
/**
 * FND-1. Pinned API contract artifact for the mobile app.
 *
 *   node scripts/mobile-contract.mjs build [--out <dir>] [--root <repo>] [--commit <sha>] [--skip-build] [--allow-missing]
 *   node scripts/mobile-contract.mjs diff --base <dir> --head <dir> [--summary <file>]
 *
 * `build` compiles the backend, starts it with ENABLE_API_DOCS=true and an
 * unreachable DATABASE_URL (it never connects to a database, and it never
 * reads .env: the server runs in an empty directory with a clean
 * environment), downloads /api/v1/spec.json, probes every family operation
 * without a session, and writes to <out> (default packages/contracts/mobile):
 *
 *   openapi.json          the served /api/v1/spec.json, tagged with the commit
 *   orpc-contract.json    every oRPC procedure with input/output JSON Schema
 *   mobile-families.json  guide §7 families: examples, semantics, errors, status
 *   manifest.json         commit, counts and the operations that are not mounted
 *
 * `diff` compares two artifact directories and prints Markdown for the PR
 * summary. It always exits 0: the diff is information for the reviewer.
 */
import { spawn, spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import {
	appendFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs"
import { createRequire } from "node:module"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { parseArgs } from "node:util"

import {
	ARTIFACT_VERSION,
	assertLoopbackOrigin,
	boundedProbeBody,
	buildFamilyIndex,
	buildOrpcContract,
	diffArtifacts,
	discoverWebAdapters,
	parseOpenapiDocument,
	probeTargets,
	renderDiffMarkdown,
	routeShape,
} from "./lib/mobile-contract/artifact.mjs"
import { FAMILIES } from "./lib/mobile-contract/families.mjs"

const REPO_ROOT = path.resolve(import.meta.dirname, "..")
const FILES = ["openapi.json", "orpc-contract.json", "mobile-families.json", "manifest.json"]
const FIXED_TIMESTAMP = "2026-12-09T01:30:00.000Z"
// Port 1 on loopback refuses connections: the server starts, every query fails fast.
const UNREACHABLE_DATABASE_URL =
	"postgres://mobile_contract:unused@127.0.0.1:1/mobile_contract_unreachable"

const log = message => process.stderr.write(`[mobile-contract] ${message}\n`)

function writeJson(file, value) {
	writeFileSync(file, `${JSON.stringify(value, null, "\t")}\n`)
}

function git(root, ...args) {
	const result = spawnSync("git", args, { cwd: root, encoding: "utf8" })
	return result.status === 0 ? result.stdout.trim() : null
}

async function freePort() {
	return new Promise((resolve, reject) => {
		const server = net.createServer()
		server.once("error", reject)
		server.listen(0, "127.0.0.1", () => {
			const { port } = server.address()
			server.close(() => resolve(port))
		})
	})
}

async function loadModules(root) {
	const require = createRequire(path.join(root, "apps/backend/package.json"))
	const load = specifier => import(pathToFileURL(require.resolve(specifier)).href)
	const [{ v1Contract }, { paymentsContract }, { ZodToJsonSchemaConverter }] = await Promise.all([
		load("@repo/contracts"),
		load("@repo/contracts/src/modules/v1/payments/payments.contract"),
		load("@orpc/zod/zod4"),
	])
	return { v1Contract, paymentsContract, converter: new ZodToJsonSchemaConverter() }
}

/** Start the built backend with a clean environment. Returns { origin, stop, logs }. */
async function startBackend(root) {
	const main = path.join(root, "apps/backend/dist/main.js")
	if (!existsSync(main)) throw new Error(`${main} is missing; run without --skip-build`)
	const port = await freePort()
	const origin = `http://127.0.0.1:${port}`
	const cwd = mkdtempSync(path.join(os.tmpdir(), "mobile-contract-backend-"))
	const storage = realpathSync(mkdtempSync(path.join(os.tmpdir(), "mobile-contract-storage-")))
	const env = {
		PATH: process.env.PATH,
		// Windows: Node cannot open sockets without SystemRoot. Unset elsewhere.
		...(process.env.SYSTEMROOT ? { SYSTEMROOT: process.env.SYSTEMROOT } : {}),
		HOME: process.env.HOME ?? cwd,
		NODE_ENV: "development",
		PORT: String(port),
		DATABASE_URL: UNREACHABLE_DATABASE_URL,
		ENABLE_API_DOCS: "true",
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
	const logs = []
	const child = spawn(process.execPath, [main], { cwd, env, stdio: ["ignore", "pipe", "pipe"] })
	child.stdout.on("data", chunk => logs.push(chunk.toString()))
	child.stderr.on("data", chunk => logs.push(chunk.toString()))
	const stop = () => {
		if (child.exitCode === null) child.kill("SIGTERM")
		// Windows can keep the folders locked after the kill. They are empty
		// temporary folders: leaving one behind must not fail a run that
		// already succeeded.
		for (const dir of [cwd, storage]) {
			try {
				rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
			} catch (error) {
				log(`could not remove ${dir}: ${error.code ?? error.message}`)
			}
		}
	}
	const deadline = Date.now() + 120_000
	while (Date.now() < deadline) {
		if (child.exitCode !== null) break
		try {
			const response = await fetch(`${origin}/api/v1/spec.json`)
			if (response.ok) return { origin, stop, logs }
		} catch {
			// not listening yet
		}
		await new Promise(resolve => setTimeout(resolve, 500))
	}
	stop()
	throw new Error(`backend did not serve /api/v1/spec.json:\n${logs.join("").slice(-4000)}`)
}

/** Replace volatile values so the artifact is byte-stable between runs. */
function stable(body) {
	if (Array.isArray(body)) return body.map(stable)
	if (!body || typeof body !== "object") return body
	return Object.fromEntries(
		Object.entries(body).map(([key, value]) => [
			key,
			key === "timestamp" && typeof value === "string" ? FIXED_TIMESTAMP : stable(value),
		])
	)
}

async function request(origin, method, url) {
	const response = await fetch(`${origin}${url}`, {
		method,
		redirect: "manual",
		headers: method === "GET" ? {} : { "content-type": "application/json", origin },
		body: method === "GET" ? undefined : "{}",
	})
	return { status: response.status, body: stable(boundedProbeBody(await response.text())) }
}

/**
 * Call every operation without a session. A mounted route answers with its
 * guard or validation error; an unmounted one answers exactly like a route
 * that does not exist.
 */
async function probe(backendOrigin, targets) {
	const origin = assertLoopbackOrigin(backendOrigin)
	const UNKNOWN = "/api/v1/fnd1-no-such-route"
	const unknown = await request(origin, "GET", UNKNOWN)
	const unknownShape = routeShape(unknown.body, "GET", UNKNOWN)
	const results = {}
	for (const target of targets) {
		const result = await request(origin, target.method, target.url)
		const mounted = !(
			result.status === 404 && routeShape(result.body, target.method, target.url) === unknownShape
		)
		results[target.key] = {
			status: result.status,
			body: result.body,
			mounted,
			anonymous: target.anonymous,
		}
	}
	return results
}

async function build(options) {
	const root = path.resolve(options.root ?? REPO_ROOT)
	const out = path.resolve(options.out ?? path.join(REPO_ROOT, "packages/contracts/mobile"))
	const commit = options.commit ?? git(root, "rev-parse", "HEAD") ?? "unknown"
	if (!options["skip-build"]) {
		log(`building backend in ${root}`)
		const result = spawnSync("pnpm", ["turbo", "run", "build", "--filter=@repo/backend"], {
			cwd: root,
			stdio: "inherit",
			// Windows: pnpm is a .cmd shim, which only a shell can run.
			shell: process.platform === "win32",
		})
		if (result.status !== 0) throw new Error("backend build failed")
	}
	const { v1Contract, paymentsContract, converter } = await loadModules(root)
	const convert = async (schema, strategy) => (await converter.convert(schema, { strategy }))[1]
	const orpc = await buildOrpcContract(
		[
			{ name: "v1", router: v1Contract },
			{ name: "payments", router: paymentsContract, prefix: "/v1" },
		],
		convert
	)

	log("starting backend (no database, API docs on)")
	const backend = await startBackend(root)
	let openapi
	let probes
	try {
		const specResponse = await fetch(`${assertLoopbackOrigin(backend.origin)}/api/v1/spec.json`)
		if (!specResponse.ok) throw new Error(`/api/v1/spec.json answered ${specResponse.status}`)
		openapi = parseOpenapiDocument(await specResponse.text())
		probes = await probe(backend.origin, probeTargets(FAMILIES, orpc))
	} finally {
		backend.stop()
	}
	const serverErrors = backend.logs
		.join("")
		.split("\n")
		.filter(line => /\bERROR\b/.test(line))
	if (serverErrors.length)
		log(`backend logged ${serverErrors.length} error line(s):\n${serverErrors.join("\n")}`)

	const webAdapters = discoverWebAdapters(path.join(root, "apps/web/app"))
	const families = buildFamilyIndex({
		families: FAMILIES,
		orpc,
		openapi,
		probes,
		webAdapters,
		allowMissing: Boolean(options["allow-missing"]),
	})
	const operations = families.families.flatMap(family => family.operations)
	const tagged = { ...openapi, info: { ...openapi.info, "x-backend-commit": commit } }

	mkdirSync(out, { recursive: true })
	writeJson(path.join(out, "openapi.json"), tagged)
	writeJson(path.join(out, "orpc-contract.json"), { ...orpc, backendCommit: commit })
	writeJson(path.join(out, "mobile-families.json"), { ...families, backendCommit: commit })
	writeJson(path.join(out, "manifest.json"), {
		artifactVersion: ARTIFACT_VERSION,
		backendCommit: commit,
		generatedFrom: "/api/v1/spec.json (ENABLE_API_DOCS=true) and @repo/contracts",
		files: FILES,
		families: families.families.length,
		operations: operations.length,
		webOnlyAdapters: webAdapters.length,
		notMounted: operations
			.filter(operation => operation.mounted === false)
			.map(operation => `${operation.id} ${operation.method} ${operation.path}`),
		unprobed: operations
			.filter(operation => operation.mounted === null)
			.map(operation => operation.id),
	})
	log(`wrote ${FILES.join(", ")} to ${out} (commit ${commit}, ${operations.length} operations)`)
	return out
}

function readArtifact(directory) {
	const read = file => JSON.parse(readFileSync(path.join(directory, file), "utf8"))
	return {
		openapi: read("openapi.json"),
		orpc: read("orpc-contract.json"),
		families: read("mobile-families.json"),
		manifest: read("manifest.json"),
	}
}

function diff(options) {
	if (!options.base || !options.head) throw new Error("diff needs --base <dir> and --head <dir>")
	const base = readArtifact(path.resolve(options.base))
	const head = readArtifact(path.resolve(options.head))
	const markdown = renderDiffMarkdown(diffArtifacts(base, head), {
		baseCommit: base.manifest.backendCommit,
		headCommit: head.manifest.backendCommit,
	})
	process.stdout.write(markdown)
	if (options.summary) appendFileSync(options.summary, markdown)
}

const [command, ...rest] = process.argv.slice(2)
const { values } = parseArgs({
	args: rest,
	options: {
		"out": { type: "string" },
		"root": { type: "string" },
		"commit": { type: "string" },
		"skip-build": { type: "boolean" },
		"allow-missing": { type: "boolean" },
		"base": { type: "string" },
		"head": { type: "string" },
		"summary": { type: "string" },
	},
})

try {
	if (command === "build") await build(values)
	else if (command === "diff") diff(values)
	else {
		process.stderr.write("usage: node scripts/mobile-contract.mjs build|diff [options]\n")
		process.exit(2)
	}
} catch (error) {
	log(error instanceof Error ? error.message : String(error))
	process.exit(1)
}
