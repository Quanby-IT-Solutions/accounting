#!/usr/bin/env node
/**
 * SYNC-2 diff. Compares two capture directories (merge base, head) and prints
 * a Markdown report. Exits 0 when the default-mode diff is empty and 1 when
 * it isn't. Latency is printed for information and never affects the result.
 *
 * Usage: node diff.mjs <base-dir> <head-dir> [--images <images.txt>]
 */
import fs from "node:fs"
import path from "node:path"

const [baseDir, headDir] = process.argv.slice(2)
const imagesIndex = process.argv.indexOf("--images")
const imagesFile = imagesIndex > 0 ? process.argv[imagesIndex + 1] : undefined
const read = (dir, file) => (fs.existsSync(path.join(dir, file)) ? fs.readFileSync(path.join(dir, file), "utf8") : "")

function flatten(value, prefix = "", out = {}) {
	if (value && typeof value === "object") {
		const entries = Array.isArray(value) ? value.map((v, i) => [`[${i}]`, v]) : Object.entries(value)
		if (entries.length === 0) out[prefix] = Array.isArray(value) ? "[]" : "{}"
		for (const [key, v] of entries) flatten(v, prefix ? `${prefix}.${key}` : key, out)
	} else {
		out[prefix] = JSON.stringify(value)
	}
	return out
}

function lineDiff(a, b) {
	const left = a.split("\n").filter(Boolean)
	const right = b.split("\n").filter(Boolean)
	const removed = left.filter(line => !right.includes(line)).map(line => `- ${line}`)
	const added = right.filter(line => !left.includes(line)).map(line => `+ ${line}`)
	return [...removed, ...added]
}

const sections = []
let differences = 0

const baseResponses = flatten(JSON.parse(read(baseDir, "responses.json") || "{}"))
const headResponses = flatten(JSON.parse(read(headDir, "responses.json") || "{}"))
const responseLines = []
for (const key of [...new Set([...Object.keys(baseResponses), ...Object.keys(headResponses)])].sort()) {
	if (baseResponses[key] !== headResponses[key]) {
		responseLines.push(`- \`${key}\`: ${baseResponses[key] ?? "(absent)"} → ${headResponses[key] ?? "(absent)"}`)
	}
}
sections.push(["Responses (status, headers, body shape)", responseLines])

for (const [title, file] of [
	["Backend startup log", "startup.txt"],
	["Client chunks (.next/static)", "chunks.txt"],
	["Routes (next build)", "routes.txt"],
	["check-client-bundle.mjs", "bundle.txt"],
]) {
	sections.push([title, lineDiff(read(baseDir, file), read(headDir, file)).map(line => `    ${line}`)])
}
if (imagesFile) {
	// "<side> <image> ok|FAILED ...": report a head failure or any base/head mismatch.
	const status = {}
	for (const line of fs.readFileSync(imagesFile, "utf8").split("\n").filter(Boolean)) {
		const [side, image, ...rest] = line.split(" ")
		;(status[image] ??= {})[side] = rest.join(" ")
	}
	const problems = Object.entries(status)
		.filter(([, s]) => s.head !== "ok" || s.base !== s.head)
		.map(([image, s]) => `- ${image}: merge base ${s.base ?? "?"}, head ${s.head ?? "?"}`)
	sections.push(["Production image builds", problems])
}

let report = "## Default-mode diff\n\n"
for (const [title, lines] of sections) {
	differences += lines.length
	report += `### ${title}\n${lines.length ? `${lines.join("\n")}\n` : "No difference.\n"}\n`
}
const latency = dir => JSON.parse(read(dir, "latency.json") || "{}")
const [lb, lh] = [latency(baseDir), latency(headDir)]
report += "### Latency (information only)\n| | merge base | head |\n|---|---|---|\n"
report += `| health p95 (200 calls) | ${lb.healthP95Ms ?? "?"} ms | ${lh.healthP95Ms ?? "?"} ms |\n`
report += `| invoice list (1 call) | ${lb.invoiceListMs ?? "?"} ms | ${lh.invoiceListMs ?? "?"} ms |\n\n`
report += differences === 0 ? "**Result: empty.** Default mode behaves exactly like the merge base.\n" : `**Result: ${differences} difference(s).** Explain every line in the PR description.\n`

console.log(report)
// exitCode, not exit(): exit() can drop the tail of a large report written to a pipe.
process.exitCode = differences === 0 ? 0 : 1
