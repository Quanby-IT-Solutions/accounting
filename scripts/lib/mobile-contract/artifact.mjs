/**
 * FND-1. Builds the pinned mobile contract artifact and its PR diff.
 *
 * Inputs are plain data (the served OpenAPI document, the oRPC router, probe
 * results, the curated family map), so every function here is testable
 * without a server or a database.
 */
import { createHash } from "node:crypto"
import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"

import { describeSemantics, sampleFromSchema } from "./schema-examples.mjs"

export const ARTIFACT_VERSION = 1
export const API_PREFIX = "/api"

// ── oRPC contract export ────────────────────────────────────────────────

/** Every procedure in an oRPC contract router, keyed by its dotted router path. */
export function listProcedures(router, prefix = []) {
	const result = []
	for (const [key, value] of Object.entries(router ?? {})) {
		if (!value || typeof value !== "object") continue
		if (value["~orpc"]) result.push({ key: [...prefix, key].join("."), procedure: value["~orpc"] })
		else result.push(...listProcedures(value, [...prefix, key]))
	}
	return result.sort((a, b) => a.key.localeCompare(b.key))
}

/**
 * `orpc-contract.json`: method, path, metadata and input/output JSON Schema
 * for every procedure. `convert(schema, strategy)` returns a JSON Schema.
 */
export async function buildOrpcContract(sources, convert) {
	const procedures = {}
	// `sources`: [{ name, router, prefix? }]. `v1` keys stay bare (`users.get`);
	// other sources are namespaced (`payments.list`). `prefix` mirrors the
	// version router for contracts that are not registered under it.
	for (const { name: source, router, prefix = "" } of sources) {
		for (const { key, procedure } of listProcedures(router)) {
			const route = procedure.route ?? {}
			const fullKey = source === "v1" ? key : `${source}.${key}`
			procedures[fullKey] = {
				source,
				method: route.method ?? "POST",
				path: route.path ? `${prefix}${route.path}` : null,
				summary: route.summary ?? null,
				description: route.description ?? null,
				tags: route.tags ?? [],
				successStatus: route.successStatus ?? 200,
				inputStructure: route.inputStructure ?? "compact",
				input: procedure.inputSchema ? await convert(procedure.inputSchema, "input") : null,
				output: procedure.outputSchema ? await convert(procedure.outputSchema, "output") : null,
			}
		}
	}
	return { artifactVersion: ARTIFACT_VERSION, procedures }
}

// ── Next.js adapters (web-only) ─────────────────────────────────────────

const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"]

function walkRoutes(directory) {
	const files = []
	for (const entry of readdirSync(directory)) {
		const full = path.join(directory, entry)
		if (statSync(full).isDirectory()) files.push(...walkRoutes(full))
		else if (entry === "route.ts") files.push(full)
	}
	return files
}

/**
 * Every Next.js route handler under `apps/web/app` that serves an API-like
 * path, except the transparent `/api/v1/[...path]` proxy (which forwards to
 * the backend unchanged) and the service worker. These URLs exist only in the
 * web app, so the mobile app must call the backend path they forward to.
 */
export function discoverWebAdapters(webAppDirectory) {
	const adapters = []
	for (const file of walkRoutes(webAppDirectory).sort()) {
		const relative = path.relative(webAppDirectory, path.dirname(file)).split(path.sep).join("/")
		if (relative === "api/v1/[...path]" || relative === "offline-worker.js") continue
		if (!relative.startsWith("api/") && !relative.startsWith("upload/")) continue
		const source = readFileSync(file, "utf8")
		const methods = HTTP_METHODS.filter(method =>
			new RegExp(`export\\s+(async\\s+)?function\\s+${method}\\b`).test(source)
		)
		const forward = source.match(/proxySetupRequest\(\s*request\s*,\s*["'`]([^"'`]+)["'`]/)
		const backendFetch = source.match(/\$\{getApiUrl\(\)\}(\/[^?`"']+)/)
		adapters.push({
			path: `/${relative}`,
			methods,
			status: "web-only",
			note: "web-only, not for mobile",
			forwardsTo: forward
				? `${API_PREFIX}/v1/${forward[1]}`
				: backendFetch
					? `${API_PREFIX}/v1${backendFetch[1]}`
					: null,
			file: path
				.relative(path.resolve(webAppDirectory, "../../.."), file)
				.split(path.sep)
				.join("/"),
		})
	}
	return adapters
}

// ── Family index ────────────────────────────────────────────────────────

function fullPath(routePath) {
	return `${API_PREFIX}${routePath.startsWith("/") ? "" : "/"}${routePath}`
}

/** Fill `{param}` placeholders with schema-typed sample values for probing. */
export function concretePath(routePath, inputSchema) {
	return routePath.replace(/\{([^}]+)\}/g, (_match, name) => {
		const property =
			inputSchema?.properties?.params?.properties?.[name] ?? inputSchema?.properties?.[name]
		if (property?.format === "uuid") return "00000000-0000-4000-8000-000000000001"
		if (property?.type === "integer" || property?.type === "number") return "999999999"
		return `fnd1-probe-${name}`
	})
}

function inSpec(openapi, method, routePath) {
	const servedPath = routePath.replace(/^\/api/, "")
	return Boolean(openapi?.paths?.[servedPath]?.[method.toLowerCase()])
}

function documentedErrors({ envelope, hasInput, hasPathParam, extra = [] }) {
	const body = (status, code, message) =>
		envelope === "orpc"
			? { defined: false, code, status, message }
			: { success: false, error: { code, message }, timestamp: "2026-12-09T01:30:00.000Z" }
	const errors = []
	if (hasInput)
		errors.push({
			status: 400,
			source: "envelope",
			example:
				envelope === "orpc"
					? { ...body(400, "BAD_REQUEST", "Input validation failed"), data: { issues: [] } }
					: body(400, "BAD_REQUEST", "Bad Request"),
		})
	errors.push({
		status: 403,
		source: "envelope",
		when: "missing page grant, read-only workspace, or x-workspace-* headers that do not match the session (P02)",
		example: body(403, "FORBIDDEN", "Forbidden"),
	})
	if (hasPathParam)
		errors.push({ status: 404, source: "envelope", example: body(404, "NOT_FOUND", "Not Found") })
	for (const { adapterBody, details, ...item } of extra) {
		let example = body(item.status, item.code, item.message)
		// workspace-data adapters answer with their own `{ message }` body.
		if (adapterBody) example = adapterBody
		else if (details && envelope === "nest")
			example = { ...example, error: { ...example.error, details } }
		else if (details) example = { ...example, data: details }
		errors.push({ source: adapterBody ? "adapter" : "envelope", ...item, example })
	}
	return errors
}

function probeError(probe) {
	if (!probe) return []
	return [
		{
			status: probe.status,
			source: "captured",
			when: probe.anonymous
				? "anonymous request with an empty or invalid body"
				: "no session cookie",
			example: probe.body,
		},
	]
}

function contractOperation(spec, orpc, openapi, probes) {
	const procedure = orpc.procedures[spec.contract]
	if (!procedure)
		throw new Error(`FND-1 family map names unknown contract procedure ${spec.contract}`)
	const routePath = fullPath(procedure.path)
	const probe = probes[`${procedure.method} ${routePath}`]
	const hasInput = Boolean(procedure.input && Object.keys(procedure.input.properties ?? {}).length)
	const status = spec.status ?? (probe?.mounted === false ? "contract-only-not-mounted" : "mobile")
	return {
		id: spec.contract,
		transport: "orpc",
		status,
		method: procedure.method,
		path: routePath,
		summary: procedure.summary ?? spec.summary ?? null,
		inOpenapi: inSpec(openapi, procedure.method, routePath),
		mounted: probe ? probe.mounted : null,
		anonymous: spec.anonymous ?? false,
		inputStructure: procedure.inputStructure,
		...(spec.note ? { note: spec.note } : {}),
		request: procedure.input
			? {
					example: sampleFromSchema(procedure.input),
					semantics: describeSemantics(procedure.input),
				}
			: null,
		response: {
			status: procedure.successStatus,
			...(spec.contentType ? { contentType: spec.contentType } : {}),
			example: procedure.output ? sampleFromSchema(procedure.output) : null,
			semantics: procedure.output ? describeSemantics(procedure.output) : null,
		},
		errors: [
			...probeError(probe),
			...documentedErrors({
				envelope: "orpc",
				hasInput,
				hasPathParam: procedure.path.includes("{"),
				extra: spec.errors ?? [],
			}),
		],
	}
}

function restOperation(spec, openapi, probes) {
	const [method, rest] = spec.rest.split(" ")
	const routePath = fullPath(`/v1${rest}`)
	const probe = probes[`${method} ${routePath}`]
	const requestSchema = spec.request?.schema ?? null
	const responseSchema = spec.response?.schema ?? null
	const params = spec.params ? sampleFromSchema({ type: "object", properties: spec.params }) : null
	const hasRequest = Boolean(spec.request || params)
	return {
		id: spec.id,
		transport: spec.transport ?? "rest",
		status: spec.status ?? (probe?.mounted === false ? "not-mounted" : "mobile"),
		method,
		path: routePath,
		summary: spec.summary ?? null,
		inOpenapi: inSpec(openapi, method, routePath),
		mounted: probe ? probe.mounted : null,
		anonymous: spec.anonymous ?? false,
		...(spec.note ? { note: spec.note } : {}),
		...(spec.source ? { source: spec.source } : {}),
		request: hasRequest
			? {
					...(params ? { params } : {}),
					...(spec.request?.contentType ? { contentType: spec.request.contentType } : {}),
					...(spec.request?.query
						? { query: sampleFromSchema({ type: "object", properties: spec.request.query }) }
						: {}),
					example:
						spec.request?.example ?? (requestSchema ? sampleFromSchema(requestSchema) : null),
					semantics: requestSchema ? describeSemantics(requestSchema) : null,
					schema: requestSchema,
				}
			: null,
		response: {
			status: spec.response?.status ?? 200,
			...(spec.response?.contentType ? { contentType: spec.response.contentType } : {}),
			example: spec.response?.example ?? (responseSchema ? sampleFromSchema(responseSchema) : null),
			semantics: responseSchema ? describeSemantics(responseSchema) : null,
			schema: responseSchema,
		},
		errors: [
			...probeError(probe),
			...documentedErrors({
				envelope: "nest",
				hasInput: hasRequest,
				hasPathParam: rest.includes("{"),
				extra: spec.errors ?? [],
			}),
		],
	}
}

// ── Inputs from the local backend ───────────────────────────────────────
// Everything read over HTTP comes from the backend this tool started on
// loopback. It is still checked before it is written into the artifact, so a
// misbehaving server cannot publish arbitrary or oversized content.

export const MAX_PROBE_BODY_BYTES = 4096
export const MAX_SPEC_BYTES = 8 * 1024 * 1024

/** Accept only an http origin on the loopback interface. */
export function assertLoopbackOrigin(origin) {
	const url = new URL(origin)
	if (url.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
		throw new Error(`refusing to read the contract from a non-loopback origin: ${url.origin}`)
	return url.origin
}

/** Parse and check the served /api/v1/spec.json. Throws unless it is an OpenAPI 3 document. */
export function parseOpenapiDocument(text) {
	if (typeof text !== "string" || text.length === 0) throw new Error("spec.json is empty")
	if (Buffer.byteLength(text) > MAX_SPEC_BYTES) throw new Error("spec.json is larger than 8 MiB")
	const document = JSON.parse(text)
	if (!document || typeof document !== "object" || Array.isArray(document))
		throw new Error("spec.json is not a JSON object")
	if (typeof document.openapi !== "string" || !/^3\.\d+\.\d+$/.test(document.openapi))
		throw new Error("spec.json has no OpenAPI 3 version")
	if (!document.info || typeof document.info.title !== "string")
		throw new Error("spec.json has no info.title")
	if (!document.paths || typeof document.paths !== "object" || Array.isArray(document.paths))
		throw new Error("spec.json has no paths object")
	for (const key of Object.keys(document.paths))
		if (!key.startsWith("/"))
			throw new Error(`spec.json has an invalid path key: ${key.slice(0, 80)}`)
	return document
}

/**
 * A probe response body as recorded in the artifact: parsed JSON when it is
 * JSON, otherwise text; anything over MAX_PROBE_BODY_BYTES is replaced by a
 * marker so an error example can never carry a large payload.
 */
export function boundedProbeBody(text) {
	const raw = typeof text === "string" ? text : ""
	if (Buffer.byteLength(raw) > MAX_PROBE_BODY_BYTES)
		return { truncated: true, bytes: Buffer.byteLength(raw) }
	try {
		return JSON.parse(raw)
	} catch {
		return raw
	}
}

/**
 * A response body with the requested route replaced by a placeholder, so that
 * Express's "Cannot GET /x" 404 for any path compares equal to the 404 of a
 * route known not to exist.
 */
export function routeShape(body, method, url) {
	const pathname = url.split("?")[0]
	return JSON.stringify(body ?? null)
		.replaceAll(`${method} ${pathname}`, "<ROUTE>")
		.replaceAll(pathname, "<PATH>")
}

/** Operations to probe on a running server: method, served path and whether it is anonymous. */
export function probeTargets(families, orpc) {
	const targets = []
	for (const family of families) {
		for (const spec of family.operations) {
			if (spec.contract) {
				const procedure = orpc.procedures[spec.contract]
				if (!procedure) continue
				targets.push({
					key: `${procedure.method} ${fullPath(procedure.path)}`,
					method: procedure.method,
					url: fullPath(concretePath(procedure.path, procedure.input)),
					anonymous: spec.anonymous ?? false,
				})
			} else if (spec.rest) {
				const [method, rest] = spec.rest.split(" ")
				targets.push({
					key: `${method} ${fullPath(`/v1${rest}`)}`,
					method,
					url: fullPath(`/v1${concretePath(rest, { properties: spec.params ?? {} })}`),
					anonymous: spec.anonymous ?? false,
				})
			}
		}
	}
	return targets
}

/** Build `mobile-families.json` from the curated map and the generated inputs. */
export function buildFamilyIndex({
	families,
	orpc,
	openapi,
	probes = {},
	webAdapters = [],
	allowMissing = false,
}) {
	// allowMissing: building an older tree (the PR merge base) with this map,
	// where a procedure the PR adds does not exist yet. It is left out, so the
	// diff reports it as added.
	const present = spec => !spec.contract || !allowMissing || Boolean(orpc.procedures[spec.contract])
	return {
		artifactVersion: ARTIFACT_VERSION,
		conventions: {
			basePath: `${API_PREFIX}/v1`,
			money: "decimal string, never a JSON number (P05); exact cents preserved",
			businessDates: "YYYY-MM-DD Asia/Manila calendar day (P06)",
			dateTimes: "ISO 8601 UTC instant",
			ids: "integers unless the schema names format uuid",
			nullability:
				"`nullable` lists fields that may be null; `optional` lists fields that may be absent",
			invoiceNumbers: "strings; leading zeros are significant (P07)",
			errorEnvelopes: {
				nest: "{ success: false, error: { code, message, details? }, timestamp } from guards and REST controllers",
				orpc: "{ defined, code, status, message, data? } from contract handlers (input validation: data.issues)",
				bodyParser: "{ statusCode, code, message } for malformed or oversized JSON",
			},
			statuses: {
				"mobile": "for mobile use",
				"web-only":
					"web-only, not for mobile: a Next.js adapter; call the backend path it forwards to",
				"contract-only-not-mounted":
					"described by a contract but not mounted by the backend; do not call",
				"gated": "exists but its feature is gated (guide §8); do not build a screen for it",
			},
		},
		families: families.map(family => ({
			key: family.key,
			title: family.title,
			guide: family.guide,
			...(family.note ? { note: family.note } : {}),
			operations: family.operations
				.filter(present)
				.map(spec =>
					spec.contract
						? contractOperation(spec, orpc, openapi, probes)
						: restOperation(spec, openapi, probes)
				),
			webOnly: webAdapters.filter(adapter =>
				(family.webAdapters ?? []).some(prefix => adapter.path.startsWith(prefix))
			),
		})),
		webOnly: webAdapters,
	}
}

// ── Diff ────────────────────────────────────────────────────────────────

function digest(value) {
	return createHash("sha256")
		.update(JSON.stringify(value ?? null))
		.digest("hex")
		.slice(0, 12)
}

function operationParts(operation, orpc) {
	const procedure = operation.transport === "orpc" ? orpc?.procedures?.[operation.id] : null
	return {
		route: `${operation.method} ${operation.path}`,
		status: operation.status,
		mounted: operation.mounted,
		request: digest(
			procedure ? procedure.input : (operation.request?.schema ?? operation.request?.example)
		),
		response: digest(
			procedure ? procedure.output : (operation.response?.schema ?? operation.response?.example)
		),
	}
}

/**
 * Compare two artifacts. Only operations the mobile app uses are reported
 * (every family operation); `openapiChanged` flags other spec changes.
 */
export function diffArtifacts(base, head) {
	const index = artifact => {
		const map = new Map()
		for (const family of artifact.families?.families ?? [])
			for (const operation of family.operations)
				map.set(operation.id, { family: family.title, ...operationParts(operation, artifact.orpc) })
		return map
	}
	const before = index(base)
	const after = index(head)
	const added = []
	const removed = []
	const changed = []
	for (const [id, value] of after) {
		const old = before.get(id)
		if (!old) added.push({ id, ...value })
		else {
			const fields = ["route", "status", "mounted", "request", "response"].filter(
				key => old[key] !== value[key]
			)
			if (fields.length)
				changed.push({ id, family: value.family, fields, before: old, after: value })
		}
	}
	for (const [id, value] of before) if (!after.has(id)) removed.push({ id, ...value })
	const webBefore = new Set((base.families?.webOnly ?? []).map(adapter => adapter.path))
	const webAfter = new Set((head.families?.webOnly ?? []).map(adapter => adapter.path))
	return {
		added,
		removed,
		changed,
		webOnlyAdded: [...webAfter].filter(item => !webBefore.has(item)).sort(),
		webOnlyRemoved: [...webBefore].filter(item => !webAfter.has(item)).sort(),
		openapiChanged: digest(base.openapi?.paths) !== digest(head.openapi?.paths),
	}
}

export function hasChanges(diff) {
	return Boolean(
		diff.added.length ||
		diff.removed.length ||
		diff.changed.length ||
		diff.webOnlyAdded.length ||
		diff.webOnlyRemoved.length ||
		diff.openapiChanged
	)
}

const LABELS = {
	route: "method or path",
	status: "mobile status",
	mounted: "mounted",
	request: "request schema",
	response: "response schema",
}

/** Markdown for the CI job summary. */
export function renderDiffMarkdown(diff, { baseCommit, headCommit } = {}) {
	const lines = ["## Mobile contract", ""]
	if (baseCommit || headCommit)
		lines.push(`Base \`${baseCommit ?? "?"}\` → head \`${headCommit ?? "?"}\``, "")
	if (!hasChanges(diff)) {
		lines.push(
			"No change to any mobile-used operation, web-only adapter or the served OpenAPI paths."
		)
		return `${lines.join("\n")}\n`
	}
	const row = cells => `| ${cells.map(cell => String(cell).replaceAll("|", "\\|")).join(" | ")} |`
	if (diff.changed.length) {
		lines.push(
			"### Changed operations",
			"",
			row(["Operation", "Family", "Route", "What changed"]),
			row(["---", "---", "---", "---"])
		)
		for (const item of diff.changed)
			lines.push(
				row([
					`\`${item.id}\``,
					item.family,
					`\`${item.after.route}\``,
					item.fields.map(field => LABELS[field]).join(", "),
				])
			)
		lines.push("")
	}
	if (diff.added.length) {
		lines.push(
			"### Added operations",
			"",
			row(["Operation", "Family", "Route", "Status"]),
			row(["---", "---", "---", "---"])
		)
		for (const item of diff.added)
			lines.push(row([`\`${item.id}\``, item.family, `\`${item.route}\``, item.status]))
		lines.push("")
	}
	if (diff.removed.length) {
		lines.push(
			"### Removed operations",
			"",
			row(["Operation", "Family", "Route"]),
			row(["---", "---", "---"])
		)
		for (const item of diff.removed)
			lines.push(row([`\`${item.id}\``, item.family, `\`${item.route}\``]))
		lines.push("")
	}
	if (diff.webOnlyAdded.length || diff.webOnlyRemoved.length) {
		lines.push("### Web-only adapters (not for mobile)", "")
		for (const item of diff.webOnlyAdded) lines.push(`- added \`${item}\``)
		for (const item of diff.webOnlyRemoved) lines.push(`- removed \`${item}\``)
		lines.push("")
	}
	if (diff.openapiChanged)
		lines.push(
			"The served `/api/v1/spec.json` paths changed. Compare `openapi.json` in the two artifacts.",
			""
		)
	return `${lines.join("\n")}\n`
}
