#!/usr/bin/env node
// CI-8: release notes for a v1 tag, grouped by epic label (docs/RELEASE-AND-CHANGELOG.md).
//
// Usage: node scripts/release-notes.mjs <tag> [--previous <tag>]
// Needs git history and, for PR titles and labels, `gh` with GH_TOKEN. Without
// gh it falls back to the commit subjects.
import { execFileSync } from "node:child_process"

export const EPICS = [
	"template-sync",
	"ci-quality",
	"deps",
	"agent-rules",
	"auth-hardening",
	"api-hardening",
	"observability",
	"redis-optional",
	"e2e",
	"mobile",
]

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim()

/** Parses v1.<minor>.<patch>; anything else is null. */
export function parseVersion(tag) {
	const match = /^v1\.(\d+)\.(\d+)$/.exec(tag)
	return match ? [1, Number(match[1]), Number(match[2])] : null
}

/** The highest v1 tag below `tag`, or null for the first release. */
export function previousTag(tag, tags) {
	const current = parseVersion(tag)
	if (!current) throw new Error(`${tag} is not v1.<minor>.<patch>`)
	const older = tags
		.map(t => ({ t, v: parseVersion(t) }))
		.filter(({ v }) => v && (v[1] < current[1] || (v[1] === current[1] && v[2] < current[2])))
		.sort((a, b) => b.v[1] - a.v[1] || b.v[2] - a.v[2])
	return older[0]?.t ?? null
}

/** PR numbers referenced by merge or squash commit subjects ("... (#123)", "Merge pull request #123"). */
export function prNumbers(subjects) {
	const numbers = new Set()
	for (const subject of subjects) {
		for (const match of subject.matchAll(/(?:\(#|pull request #)(\d+)/g))
			numbers.add(Number(match[1]))
	}
	return [...numbers].sort((a, b) => a - b)
}

/** Markdown notes: one section per epic label in EPICS order, then "Other". */
export function renderNotes(tag, previous, entries) {
	const groups = new Map()
	for (const entry of entries) {
		const epic = entry.labels.find(label => EPICS.includes(label)) ?? "Other"
		if (!groups.has(epic)) groups.set(epic, [])
		groups.get(epic).push(entry)
	}
	const lines = [
		`## ${tag}`,
		"",
		previous ? `Changes since ${previous}.` : "First v1 release with generated notes.",
		"",
	]
	if (!entries.length) lines.push("_No pull requests found in this range._", "")
	for (const epic of [...EPICS, "Other"]) {
		const items = groups.get(epic)
		if (!items?.length) continue
		lines.push(`### ${epic}`, "")
		for (const item of items)
			lines.push(
				`- ${item.title.replace(/[\r\n]+/g, " ")}${item.number ? ` (#${item.number})` : ""}`
			)
		lines.push("")
	}
	lines.push(
		"Product version, API version (`/api/v1`) and BIR payload profile versions are separate; see docs/RELEASE-AND-CHANGELOG.md."
	)
	return `${lines.join("\n")}\n`
}

function pullRequest(number) {
	try {
		const json = execFileSync("gh", ["pr", "view", String(number), "--json", "title,labels"], {
			encoding: "utf8",
		})
		const pr = JSON.parse(json)
		return { number, title: pr.title, labels: pr.labels.map(label => label.name) }
	} catch {
		return null
	}
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
	const [tag, flag, explicitPrevious] = process.argv.slice(2)
	if (!tag) {
		console.error("usage: node scripts/release-notes.mjs <tag> [--previous <tag>]")
		process.exit(2)
	}
	const previous =
		flag === "--previous"
			? explicitPrevious
			: previousTag(tag, git("tag", "--list", "v1.*").split("\n").filter(Boolean))
	const subjects = git("log", "--format=%s", previous ? `${previous}..${tag}` : tag)
		.split("\n")
		.filter(Boolean)
	const numbers = prNumbers(subjects)
	const entries = numbers.length
		? numbers.map(n => pullRequest(n) ?? { number: n, title: `Pull request #${n}`, labels: [] })
		: subjects.map(subject => ({ number: null, title: subject, labels: [] }))
	process.stdout.write(renderNotes(tag, previous, entries))
}
