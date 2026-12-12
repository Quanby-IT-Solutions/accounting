import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

import { runUptime } from "../einvoice-uptime.mjs"

const cli = fileURLToPath(new URL("../einvoice-uptime.mjs", import.meta.url))
const base = Date.parse("2026-12-06T05:00:00.000Z")
const start = offset => base + offset * 60_000
const at = offset => new Date(start(offset)).toISOString()

async function directory(t) {
	const path = await mkdtemp(join(tmpdir(), "qei-monitor-"))
	t.after(() => rm(path, { recursive: true, force: true }))
	return path
}

async function listen(fixture, port = 0) {
	await new Promise((resolve, reject) => {
		fixture.once("error", reject)
		fixture.listen(port, "127.0.0.1", resolve)
	})
	return fixture.address().port
}

async function stop(fixture) {
	await new Promise(resolve => fixture.close(resolve))
}

async function runCli(args) {
	const child = spawn(process.execPath, [cli, ...args], { stdio: ["ignore", "pipe", "pipe"] })
	let stdout = ""
	let stderr = ""
	child.stdout.on("data", chunk => {
		stdout += chunk.toString()
	})
	child.stderr.on("data", chunk => {
		stderr += chunk.toString()
	})
	const status = await new Promise((resolve, reject) => {
		child.once("error", reject)
		child.once("close", resolve)
	})
	return { status, stdout, stderr }
}

test("retains a successful check, dependency failure, connection outage and recovery independently", async t => {
	let failure = false
	let requests = 0
	const server = createServer((req, res) => {
		requests++
		assert.equal(req.url, "/api/v1/health")
		assert.equal(req.headers.cookie, undefined)
		assert.equal(req.headers.authorization, undefined)
		res.setHeader("Content-Type", "application/json")
		res.end(
			JSON.stringify({
				status: failure ? "error" : "ok",
				checks: { database: { status: failure ? "down" : "up", message: "unretained secret" } },
			})
		)
	})
	t.after(() => stop(server))
	const port = await listen(server)
	const options = {
		journal: await directory(t),
		workspaceId: "fixture-company",
		monitorId: "ingress",
		ownedOrigin: `http://127.0.0.1:${port}`,
	}
	const check = step => runUptime("sample", options, () => start(step))
	const initial = await check(0)
	assert.equal(initial.outcome, "healthy")
	assert.equal(initial.alert, false)
	assert.equal(initial.reference, `ingress-${base}`)
	failure = true
	assert.deepEqual(await check(0), initial)
	assert.equal(requests, 1)
	assert.equal((await check(1)).outcome, "dependency-unavailable")
	await stop(server)
	assert.equal((await check(2)).outcome, "connection-error")
	failure = false
	await listen(server, port)
	assert.equal((await check(3)).outcome, "healthy")

	const report = async count =>
		runUptime("report", { ...options, from: at(0), to: at(count) }, () => start(9))
	const complete = await report(4)
	assert.equal(complete.healthy, 2)
	assert.equal(complete.failed, 2)
	assert.equal(complete.missed, 0)
	assert.equal(complete.coveragePercent, 100)
	assert.equal(complete.availabilityPercent, 50)
	assert.equal(complete.observations[0].reference, initial.reference)
	assert.equal(JSON.stringify(complete).includes("unretained secret"), false)
	const gap = await report(5)
	assert.equal(gap.missed, 1)
	assert.equal(gap.coveragePercent, 80)
	assert.equal(gap.availabilityPercent, null)
	await assert.rejects(
		runUptime("report", { ...options, workspaceId: "foreign", from: at(0), to: at(4) }, () =>
			start(9)
		),
		/Could not identify/
	)
	await assert.rejects(
		runUptime("sample", { ...options, cadenceSeconds: 120 }),
		/different definition/
	)
	await assert.rejects(
		runUptime("sample", { ...options, ownedOrigin: `${options.ownedOrigin}/not-health` }),
		/without credentials or a path/
	)
})

test("summarizes observed healthy ingress latency and separates failed and missing checks", async t => {
	const options = { journal: await directory(t), workspaceId: "fixture", monitorId: "ingress" }
	const path = join(options.journal, options.workspaceId, options.monitorId)
	await mkdir(path, { recursive: true })
	await writeFile(
		join(path, "monitor.json"),
		JSON.stringify({ version: 1, workspaceId: "fixture", monitorId: "ingress", cadenceSeconds: 60 })
	)
	const samples = [
		["healthy", 300],
		["timeout", 5000],
		["healthy", 100],
		["connection-error", 2500],
		["healthy", 200],
		["healthy", 100],
	]
	for (const [offset, [outcome, elapsedMs]] of samples.entries()) {
		await writeFile(
			join(path, `${start(offset)}.json`),
			JSON.stringify({ slotAt: at(offset), observedAt: at(offset), outcome, elapsedMs })
		)
	}
	const report = await runUptime("report", { ...options, from: at(0), to: at(7) }, () => start(9))
	assert.equal(report.availabilityPercent, null)
	assert.equal(report.failed, 2)
	assert.equal(report.missed, 1)
	assert.equal(report.failuresByOutcome.timeout, 1)
	assert.equal(report.failuresByOutcome["connection-error"], 1)
	assert.equal(report.failuresByOutcome["dependency-unavailable"], 0)
	assert.deepEqual(report.healthyLatencyMs, {
		sampleCount: 4,
		mean: 175,
		p50: 100,
		p95: 300,
		max: 300,
	})
	const summary = await runUptime(
		"report",
		{ ...options, from: at(0), to: at(7), summary: true },
		() => start(9)
	)
	const { observations, ...expectedSummary } = report
	assert.equal(observations.length, 6)
	assert.deepEqual(summary, expectedSummary)

	const noSamples = await runUptime("report", { ...options, from: at(6), to: at(7) }, () =>
		start(9)
	)
	assert.deepEqual(noSamples.healthyLatencyMs, {
		sampleCount: 0,
		mean: null,
		p50: null,
		p95: null,
		max: null,
	})

	const currentSlot = Math.floor(Date.now() / 60_000) * 60_000
	const cliSummary = await runCli([
		"report",
		"--summary",
		"--journal",
		options.journal,
		"--workspace-id",
		options.workspaceId,
		"--monitor-id",
		options.monitorId,
		"--from",
		new Date(currentSlot - 60_000).toISOString(),
		"--to",
		new Date(currentSlot).toISOString(),
	])
	assert.equal(cliSummary.status, 0)
	const parsed = JSON.parse(cliSummary.stdout)
	assert.equal(Object.hasOwn(parsed, "observations"), false)
	assert.equal(parsed.healthyLatencyMs.sampleCount, 0)
})

test("uses bounded checks, refuses redirects, and distinguishes alert and runner exit codes", async t => {
	let requests = 0
	const server = createServer((req, res) => {
		requests++
		if (requests === 1) {
			res.writeHead(302, { Location: "/another-path" }).end()
			return
		}
		if (requests === 2) return
		res.setHeader("Content-Type", "application/json")
		res.end(`{"status":"ok","checks":{"database":{"status":"up"}},"extra":"${"x".repeat(8000)}"}`)
	})
	t.after(() => stop(server))
	const port = await listen(server)
	const journal = await directory(t)
	const options = {
		journal,
		workspaceId: "fixture",
		monitorId: "bounds-test",
		ownedOrigin: `http://127.0.0.1:${port}`,
		timeoutMs: 100,
	}
	const check = step => runUptime("sample", options, () => start(step))
	assert.equal((await check(0)).outcome, "http-error")
	assert.equal(requests, 1)
	assert.equal((await check(1)).outcome, "timeout")
	assert.equal((await check(2)).outcome, "invalid-health-response")
	const args = [
		"sample",
		"--journal",
		journal,
		"--workspace-id",
		"fixture",
		"--monitor-id",
		"exit-codes",
		"--owned-origin",
		options.ownedOrigin,
	]
	const alert = await runCli(args)
	assert.equal(alert.status, 1)
	assert.equal(alert.stderr, "")
	assert.equal(JSON.parse(alert.stdout).alert, true)
	const invalid = await runCli([...args, "--cadence-seconds", "1"])
	assert.equal(invalid.status, 2)
	assert.equal(invalid.stdout, "")
	assert.equal(JSON.parse(invalid.stderr).error, "uptime-monitor-runner-error")
})
