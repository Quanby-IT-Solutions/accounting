import { constants } from "node:fs"
import { open } from "node:fs/promises"
import { join } from "node:path"
import { z } from "zod"

const reference = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/
const maxSummaryBytes = 16 * 1024
const day = 86_400_000
const count = z.number().int().nonnegative().max(50_000)
const latency = z.number().nonnegative().nullable()
const date = z.iso.date()
const summarySchema = z.object({
	version: z.literal(1),
	workspaceId: z.string().regex(reference),
	monitorId: z.string().regex(reference),
	cadenceSeconds: z.number().int().min(30).max(3600),
	from: z.iso.datetime(),
	to: z.iso.datetime(),
	expected: count.positive(),
	healthy: count,
	failed: count,
	missed: count,
	coveragePercent: z.number().min(0).max(100),
	availabilityPercent: z.number().min(0).max(100).nullable(),
	healthyLatencyMs: z.object({
		sampleCount: count,
		mean: latency,
		p50: latency,
		p95: latency,
		max: latency,
	}),
	failuresByOutcome: z.object({
		"dependency-unavailable": count,
		"schema-upgrade-required": count,
		"http-error": count,
		"invalid-health-response": count,
		"connection-error": count,
		"timeout": count,
	}),
})

type Period = { companyId: string; from: string; to: string }
type AvailabilitySummary = z.infer<typeof summarySchema>

function matchesPeriod(summary: AvailabilitySummary, { companyId, from, to }: Period) {
	const start = Date.parse(`${from}T00:00:00+08:00`)
	const end = Date.parse(`${to}T00:00:00+08:00`) + day
	const interval = summary.cadenceSeconds * 1000
	return (
		summary.workspaceId === companyId &&
		Date.parse(summary.from) === start &&
		Date.parse(summary.to) === end &&
		start % interval === 0 &&
		end % interval === 0 &&
		summary.expected === (end - start) / interval
	)
}

function consistent(summary: AvailabilitySummary) {
	const { expected, healthy, failed, missed, coveragePercent, availabilityPercent } = summary
	const { sampleCount, mean, p50, p95, max } = summary.healthyLatencyMs
	const failures = Object.values(summary.failuresByOutcome).reduce(
		(total, value) => total + value,
		0
	)
	const validLatency =
		healthy === 0
			? mean === null && p50 === null && p95 === null && max === null
			: mean !== null &&
				p50 !== null &&
				p95 !== null &&
				max !== null &&
				mean <= max &&
				p50 <= p95 &&
				p95 <= max
	return (
		healthy + failed + missed === expected &&
		failures === failed &&
		sampleCount === healthy &&
		coveragePercent === ((healthy + failed) / expected) * 100 &&
		availabilityPercent === (missed === 0 ? (healthy / expected) * 100 : null) &&
		validLatency
	)
}

/** Read the independent monitor's compact report for this workspace and complete period. */
export async function readOperationsAvailability(directory: string | undefined, period: Period) {
	const { companyId, from, to } = period
	if (
		!directory ||
		!reference.test(companyId) ||
		!date.safeParse(from).success ||
		!date.safeParse(to).success
	)
		return null
	try {
		const path = join(directory, companyId, `${from}_${to}.json`)
		const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
		try {
			if (!(await file.stat()).isFile()) return null
			const buffer = Buffer.alloc(maxSummaryBytes + 1)
			const { bytesRead } = await file.read(buffer)
			if (bytesRead > maxSummaryBytes) return null
			const parsed = summarySchema.safeParse(JSON.parse(buffer.toString("utf8", 0, bytesRead)))
			if (!parsed.success || !matchesPeriod(parsed.data, period) || !consistent(parsed.data))
				return null
			return parsed.data
		} finally {
			await file.close()
		}
	} catch {
		return null
	}
}
