#!/usr/bin/env node
/**
 * SYNC-2 capture. Starts the harness stack for one checkout (in default mode
 * unless --env is given) and records what the default-mode diff compares:
 *
 *   responses.json  status, masked headers and body key shape per endpoint
 *   startup.txt     backend startup log lines, with volatile values masked
 *   chunks.txt      apps/web/.next/static file list, with build ID and hashes masked
 *   routes.txt      `next build` route list (app path routes manifest)
 *   bundle.txt      `node scripts/check-client-bundle.mjs` exit code and output
 *   latency.json    p95 for 200 health calls and one authenticated invoice-list call (information only)
 *
 * Usage: node capture.mjs --app-root <checkout> --out <dir> [--env KEY=VALUE ...] [--skip-build]
 */
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { parseArgs } from "node:util"

import { startStack } from "../scripts/stack.mjs"
import { ENDPOINTS } from "./endpoints.mjs"

const { values } = parseArgs({
	options: {
		"app-root": { type: "string" },
		out: { type: "string" },
		env: { type: "string", multiple: true, default: [] },
		"skip-build": { type: "boolean", default: false },
	},
})
if (!values["app-root"] || !values.out) {
	console.error("Usage: node capture.mjs --app-root <checkout> --out <dir> [--env KEY=VALUE ...]")
	process.exit(2)
}
const out = path.resolve(values.out)
fs.mkdirSync(out, { recursive: true })
const extraEnv = Object.fromEntries(
	values.env.map(pair => {
		const i = pair.indexOf("=")
		if (i < 1) throw new Error(`--env expects KEY=VALUE, got "${pair}"`)
		return [pair.slice(0, i), pair.slice(i + 1)]
	})
)

// Headers whose values change on every request or every build.
const VOLATILE_HEADERS = new Set(["date", "etag", "last-modified", "age", "x-request-id", "content-length", "keep-alive", "x-nextjs-stale-time", "x-nextjs-prerender", "x-nextjs-postponed"])

export function bodyShape(value) {
	if (Array.isArray(value)) return value.length ? [bodyShape(value[0])] : []
	if (value === null) return "null"
	if (typeof value === "object") {
		return Object.fromEntries(Object.keys(value).sort().map(key => [key, bodyShape(value[key])]))
	}
	return typeof value
}

export function maskHeaders(headers, origins) {
	const result = {}
	for (const [name, raw] of [...headers.entries()].sort(([a], [b]) => a.localeCompare(b))) {
		if (VOLATILE_HEADERS.has(name)) {
			result[name] = "<masked>"
			continue
		}
		let value = raw
		for (const origin of origins) value = value.split(origin).join("<origin>")
		if (name === "set-cookie") {
			// Keep cookie names and attributes; mask values and expiry dates.
			value = headers
				.getSetCookie()
				.map(cookie => cookie.replace(/^([^=]+)=[^;]*/, "$1=<value>").replace(/(Expires=)[^;]+/i, "$1<date>"))
				.sort()
				.join(" | ")
		}
		result[name] = value
	}
	return result
}

export function maskLogLine(line) {
	return line
		.replace(/\x1b\[[0-9;]*m/g, "")
		.replace(/\d{4}-\d{2}-\d{2}[T ][\d:.]+Z?/g, "<time>")
		.replace(/\d{1,2}\/\d{1,2}\/\d{4},? \d{1,2}:\d{2}:\d{2}( [AP]M)?/g, "<time>")
		.replace(/\b(pid|PID)[ :=]+\d+/g, "$1 <pid>")
		.replace(/\[Nest\] \d+/g, "[Nest] <pid>")
		.replace(/\+\d+ms/g, "+<ms>")
		.replace(/\b\d+(\.\d+)?\s?ms\b/g, "<ms>")
		.replace(/qe-e2e-[a-z0-9-]+/g, "<tmp>")
}

function p95(samples) {
	const sorted = [...samples].sort((a, b) => a - b)
	return Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] * 10) / 10
}

const startup = []
let collectingStartup = true
const stack = await startStack({
	appRoot: values["app-root"],
	skipBuild: values["skip-build"],
	extraEnv,
	onBackendLine: line => collectingStartup && startup.push(maskLogLine(line)),
})
collectingStartup = false

try {
	const origins = [stack.appOrigin, stack.backendOrigin]
	const accounts = JSON.parse(fs.readFileSync(stack.credentialsFile, "utf8")).accounts
	const north = accounts.find(a => a.name === "North Client Administrator")
	let cookie = ""

	const responses = {}
	for (const endpoint of ENDPOINTS) {
		const base = endpoint.target === "web" ? stack.appOrigin : stack.backendOrigin
		const headers = {}
		let body
		if (endpoint.method !== "GET") headers.origin = stack.appOrigin
		if (endpoint.signIn) {
			headers["content-type"] = "application/json"
			body = JSON.stringify({ email: north.email, password: endpoint.signIn === "good" ? north.password : "sync2-wrong-password-1A!" })
		} else if (endpoint.raw) {
			headers["content-type"] = "application/json"
			body = endpoint.raw
		} else if (endpoint.oversized) {
			headers["content-type"] = "application/json"
			body = JSON.stringify({ padding: "x".repeat(endpoint.oversized) })
		} else if (endpoint.json) {
			headers["content-type"] = "application/json"
			body = JSON.stringify(endpoint.json)
		}
		if (endpoint.auth && cookie) headers.cookie = cookie

		const res = await fetch(base + endpoint.path, { method: endpoint.method, headers, body, redirect: "manual" })
		const text = await res.text()
		if (endpoint.signIn === "good") {
			cookie = res.headers
				.getSetCookie()
				.map(c => c.split(";")[0])
				.join("; ")
		}
		const type = res.headers.get("content-type") ?? ""
		let shape
		if (type.includes("json")) {
			try {
				shape = bodyShape(JSON.parse(text))
			} catch {
				shape = "invalid json"
			}
		} else {
			shape = text.length === 0 ? "empty" : (type.split(";")[0] || "unknown")
		}
		responses[endpoint.name] = { request: `${endpoint.method} ${endpoint.target}${endpoint.path}`, status: res.status, headers: maskHeaders(res.headers, origins), body: shape }
	}
	fs.writeFileSync(path.join(out, "responses.json"), `${JSON.stringify(responses, null, 2)}\n`)
	fs.writeFileSync(path.join(out, "startup.txt"), `${startup.join("\n")}\n`)

	// Latency, information only.
	const healthSamples = []
	for (let i = 0; i < 200; i++) {
		const t = performance.now()
		await (await fetch(`${stack.backendOrigin}/api/v1/health`)).arrayBuffer()
		healthSamples.push(performance.now() - t)
	}
	const t = performance.now()
	await (await fetch(`${stack.appOrigin}/api/v1/sales-invoice-official-receipt/invoices`, { headers: { cookie } })).arrayBuffer()
	const invoiceListMs = Math.round((performance.now() - t) * 10) / 10
	fs.writeFileSync(path.join(out, "latency.json"), `${JSON.stringify({ healthP95Ms: p95(healthSamples), invoiceListMs }, null, 2)}\n`)
} finally {
	stack.stop()
}

// Build artefacts from the app root's own `next build`.
const nextDir = path.join(stack.appRoot, "apps/web/.next")
const buildId = fs.readFileSync(path.join(nextDir, "BUILD_ID"), "utf8").trim()
const chunks = []
;(function walk(dir) {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name)
		if (entry.isDirectory()) walk(full)
		else chunks.push(path.relative(nextDir, full).split(buildId).join("<build-id>").replace(/[-.~][a-zA-Z0-9_-]{8,}(?=\.)/g, "-<hash>"))
	}
})(path.join(nextDir, "static"))
fs.writeFileSync(path.join(out, "chunks.txt"), `${chunks.sort().join("\n")}\n`)

const manifest = path.join(nextDir, "app-path-routes-manifest.json")
const routes = fs.existsSync(manifest) ? [...new Set(Object.values(JSON.parse(fs.readFileSync(manifest, "utf8"))))].sort() : ["<no manifest>"]
fs.writeFileSync(path.join(out, "routes.txt"), `${routes.join("\n")}\n`)

const bundle = spawnSync(process.execPath, ["scripts/check-client-bundle.mjs"], { cwd: stack.appRoot, encoding: "utf8" })
fs.writeFileSync(path.join(out, "bundle.txt"), `exit ${bundle.status}\n${(bundle.stdout + bundle.stderr).trim()}\n`)
console.log(`[sync-2] captured ${values["app-root"]} into ${out}`)
