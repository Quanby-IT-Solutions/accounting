import { createHash, randomUUID } from "node:crypto"
import { link, mkdir, open, readFile, unlink } from "node:fs/promises"
import { resolve } from "node:path"
import { parseArgs } from "node:util"

const reference = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/
const outcomes = new Set([
	"healthy",
	"dependency-unavailable",
	"schema-upgrade-required",
	"http-error",
	"invalid-health-response",
	"connection-error",
	"timeout",
])
const maximumBody = 4 * 1024
const maximumSlots = 50_000
const time = value => new Date(value).toISOString()

function integer(value, min, max, label) {
	if (!/^\d+$/.test(String(value)) || Number(value) < min || Number(value) > max)
		throw new Error(`Set ${label} between ${min} and ${max}.`)
	return Number(value)
}

function targetEndpoint(value) {
	let url
	try {
		url = new URL(value)
	} catch {
		throw new Error("Provide the authorized health origin.")
	}
	const loopback = new Set(["127.0.0.1", "localhost", "[::1]"])
	if (
		url.username ||
		url.password ||
		url.search ||
		url.hash ||
		url.pathname !== "/" ||
		(url.protocol !== "https:" && !(url.protocol === "http:" && loopback.has(url.hostname)))
	)
		throw new Error(
			"Use an authorized HTTPS origin or loopback HTTP, without credentials or a path."
		)
	return new URL("/api/v1/health", url)
}

async function classify(endpoint, timeoutMs) {
	const signal = AbortSignal.timeout(timeoutMs)
	try {
		const response = await fetch(endpoint, {
			redirect: "manual",
			cache: "no-store",
			headers: { Accept: "application/json" },
			signal,
		})
		if (!response.ok) {
			await response.body?.cancel()
			return "http-error"
		}
		const contentType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase()
		if (contentType !== "application/json") {
			await response.body?.cancel()
			return "invalid-health-response"
		}
		const chunks = []
		let size = 0
		for await (const chunk of response.body ?? []) {
			size += chunk.byteLength
			if (size > maximumBody) return "invalid-health-response"
			chunks.push(chunk)
		}
		let health
		try {
			health = JSON.parse(Buffer.concat(chunks).toString("utf8"))
		} catch {
			return "invalid-health-response"
		}
		const database = health?.checks?.database?.status
		if (health?.status === "error" && database === "down") return "dependency-unavailable"
		if (health?.status !== "ok" || database !== "up") return "invalid-health-response"
		return health.moduleSchema === "upgrade_required" ? "schema-upgrade-required" : "healthy"
	} catch {
		return signal.aborted ? "timeout" : "connection-error"
	}
}

async function readRecord(path) {
	try {
		return JSON.parse(await readFile(path, { encoding: "utf8" }))
	} catch (error) {
		if (error.code === "ENOENT") return undefined
		throw new Error("Could not read a valid journal record.")
	}
}

async function writeOnce(path, value) {
	const temporary = `${path}.${randomUUID()}.tmp`
	const handle = await open(temporary, "wx", 0o600)
	try {
		try {
			await handle.writeFile(`${JSON.stringify(value)}\n`)
			await handle.sync()
		} finally {
			await handle.close()
		}
		try {
			await link(temporary, path)
			return value
		} catch (error) {
			if (error.code !== "EEXIST") throw error
			return await readRecord(path)
		}
	} finally {
		await unlink(temporary)
	}
}

function observationPath(directory, slot) {
	return resolve(directory, `${slot}.json`)
}

function validObservation(value, slot, interval) {
	if (!value) return undefined
	const observed = Date.parse(value.observedAt)
	if (
		value.slotAt !== time(slot) ||
		observed < slot ||
		observed >= slot + interval ||
		!Number.isFinite(observed) ||
		!Number.isSafeInteger(value.elapsedMs) ||
		value.elapsedMs < 0 ||
		!outcomes.has(value.outcome)
	)
		throw new Error("An observation does not match its journal slot.")
	return {
		slotAt: time(slot),
		observedAt: time(observed),
		elapsedMs: value.elapsedMs,
		outcome: value.outcome,
	}
}

function summarizeLatency(latencies) {
	latencies.sort((left, right) => left - right)
	const sampleCount = latencies.length
	const percentile = fraction => latencies[Math.ceil(sampleCount * fraction) - 1] ?? null
	return {
		sampleCount,
		mean: sampleCount
			? Number((latencies.reduce((sum, elapsedMs) => sum + elapsedMs, 0) / sampleCount).toFixed(2))
			: null,
		p50: percentile(0.5),
		p95: percentile(0.95),
		max: latencies.at(-1) ?? null,
	}
}

export async function runUptime(command, options, now = Date.now) {
	const { journal, workspaceId, monitorId } = options
	if (!journal || !reference.test(workspaceId ?? "") || !reference.test(monitorId ?? ""))
		throw new Error("Provide a journal directory, workspace ID, and monitor ID.")
	const directory = resolve(journal, workspaceId, monitorId)
	const path = resolve(directory, "monitor.json")
	const identity = { version: 1, workspaceId, monitorId }
	if (command === "sample") {
		const endpoint = targetEndpoint(options.ownedOrigin)
		const cadenceSeconds = integer(options.cadenceSeconds ?? 60, 30, 3600, "cadence seconds")
		const timeoutMs = integer(options.timeoutMs ?? 5000, 100, 15000, "timeout milliseconds")
		const targetHash = createHash("sha256").update(endpoint.href).digest("hex")
		await mkdir(directory, { recursive: true, mode: 0o700 })
		const definition =
			(await readRecord(path)) ??
			(await writeOnce(path, { ...identity, cadenceSeconds, targetHash }))
		if (
			definition?.version !== 1 ||
			definition.workspaceId !== workspaceId ||
			definition.monitorId !== monitorId ||
			definition.cadenceSeconds !== cadenceSeconds ||
			definition.targetHash !== targetHash
		)
			throw new Error("This monitor already has a different definition.")
		const interval = cadenceSeconds * 1000
		const observedAt = now()
		const slot = Math.floor(observedAt / interval) * interval
		const samplePath = observationPath(directory, slot)
		let entry = validObservation(await readRecord(samplePath), slot, interval)
		if (!entry) {
			const started = performance.now()
			const outcome = await classify(endpoint, timeoutMs)
			entry = validObservation(
				await writeOnce(samplePath, {
					slotAt: time(slot),
					observedAt: time(observedAt),
					elapsedMs: Math.round(performance.now() - started),
					outcome,
				}),
				slot,
				interval
			)
		}
		return {
			...identity,
			cadenceSeconds,
			reference: `${monitorId}-${slot}`,
			...entry,
			alert: entry.outcome !== "healthy",
		}
	}
	if (command !== "report") throw new Error("Choose sample or report.")
	const definition = await readRecord(path)
	if (
		definition?.version !== 1 ||
		definition.workspaceId !== workspaceId ||
		definition.monitorId !== monitorId
	)
		throw new Error("Could not identify this monitor journal.")
	const cadenceSeconds = integer(definition.cadenceSeconds, 30, 3600, "cadence seconds")
	const interval = cadenceSeconds * 1000
	const start = Date.parse(options.from)
	const end = Date.parse(options.to)
	const expected = (end - start) / interval
	if (
		!Number.isFinite(expected) ||
		start % interval !== 0 ||
		end % interval !== 0 ||
		expected <= 0 ||
		expected > maximumSlots ||
		end > Math.floor(now() / interval) * interval
	)
		throw new Error("Use a completed, cadence-aligned reporting interval of up to 50,000 slots.")

	const observations = []
	const healthyLatencies = []
	const failuresByOutcome = Object.fromEntries(
		[...outcomes].filter(outcome => outcome !== "healthy").map(outcome => [outcome, 0])
	)
	let failed = 0
	for (let slot = start; slot < end; slot += interval) {
		const entry = validObservation(
			await readRecord(observationPath(directory, slot)),
			slot,
			interval
		)
		if (!entry) continue
		if (entry.outcome === "healthy") healthyLatencies.push(entry.elapsedMs)
		else {
			failed++
			failuresByOutcome[entry.outcome]++
		}
		if (!options.summary) observations.push({ reference: `${monitorId}-${slot}`, ...entry })
	}
	const healthy = healthyLatencies.length
	const observed = healthy + failed
	const missed = expected - observed
	return {
		...identity,
		cadenceSeconds,
		from: time(start),
		to: time(end),
		expected,
		healthy,
		failed,
		missed,
		coveragePercent: (observed / expected) * 100,
		availabilityPercent: missed === 0 ? (healthy / expected) * 100 : null,
		healthyLatencyMs: summarizeLatency(healthyLatencies),
		failuresByOutcome,
		...(options.summary ? {} : { observations }),
	}
}

if (import.meta.main) {
	try {
		const [command, ...args] = process.argv.slice(2)
		const { values } = parseArgs({
			args,
			options: {
				"journal": { type: "string" },
				"workspace-id": { type: "string" },
				"monitor-id": { type: "string" },
				"owned-origin": { type: "string" },
				"cadence-seconds": { type: "string" },
				"timeout-ms": { type: "string" },
				"from": { type: "string" },
				"to": { type: "string" },
				"summary": { type: "boolean" },
			},
		})
		const result = await runUptime(command, {
			journal: values.journal,
			workspaceId: values["workspace-id"],
			monitorId: values["monitor-id"],
			ownedOrigin: values["owned-origin"],
			cadenceSeconds: values["cadence-seconds"],
			timeoutMs: values["timeout-ms"],
			from: values.from,
			to: values.to,
			summary: values.summary,
		})
		process.stdout.write(`${JSON.stringify(result)}\n`)
		process.exitCode = result.alert ? 1 : 0
	} catch {
		// Never print arguments, target responses or raw runtime errors.
		process.stderr.write('{"error":"uptime-monitor-runner-error"}\n')
		process.exitCode = 2
	}
}
