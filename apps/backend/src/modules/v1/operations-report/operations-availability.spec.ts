import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { assertPlatformAdministrator } from "@/common/security/actor-policy"

import { readOperationsAvailability } from "./operations-availability"
import { OperationsReportService } from "./operations-report.service"

jest.mock("@/common/security/actor-policy", () => ({ assertPlatformAdministrator: jest.fn() }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))

const period = { companyId: "fixture-company", from: "2026-11-03", to: "2026-11-03" }
const exampleSummary = {
	version: 1,
	workspaceId: period.companyId,
	monitorId: "fixture-ingress",
	cadenceSeconds: 3600,
	from: "2026-11-02T16:00:00.000Z",
	to: "2026-11-03T16:00:00.000Z",
	expected: 24,
	healthy: 23,
	failed: 1,
	missed: 0,
	coveragePercent: 100,
	availabilityPercent: (23 / 24) * 100,
	healthyLatencyMs: { sampleCount: 23, mean: 125, p50: 110, p95: 150, max: 500 },
	failuresByOutcome: {
		"dependency-unavailable": 0,
		"schema-upgrade-required": 0,
		"http-error": 0,
		"invalid-health-response": 0,
		"connection-error": 0,
		"timeout": 1,
	},
}

let directory: string
let path: string

beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), "operations-availability-"))
	await mkdir(join(directory, period.companyId))
	path = join(directory, period.companyId, `${period.from}_${period.to}.json`)
})

afterEach(() => rm(directory, { recursive: true, force: true }))

it("uses independent ingress health and latency for the exact Philippine reporting day", async () => {
	await writeFile(path, JSON.stringify(exampleSummary))
	await expect(readOperationsAvailability(directory, period)).resolves.toMatchObject({
		monitorId: "fixture-ingress",
		expected: 24,
		availabilityPercent: (23 / 24) * 100,
		healthyLatencyMs: { mean: 125, p95: 150 },
	})
})

it("keeps observed coverage and latency while leaving availability unknown when checks are missed", async () => {
	await writeFile(
		path,
		JSON.stringify({
			...exampleSummary,
			failed: 0,
			missed: 1,
			coveragePercent: (23 / 24) * 100,
			availabilityPercent: null,
			failuresByOutcome: { ...exampleSummary.failuresByOutcome, timeout: 0 },
		})
	)
	await expect(readOperationsAvailability(directory, period)).resolves.toMatchObject({
		missed: 1,
		coveragePercent: (23 / 24) * 100,
		availabilityPercent: null,
	})
})

it("rejects summaries from another workspace, another time range, or with inconsistent readings", async () => {
	for (const mixture of [
		{ workspaceId: "other-company" },
		{ to: "2026-11-03T15:00:00.000Z" },
		{ coveragePercent: 95 },
		{ healthy: 24 },
		{ availabilityPercent: 100 },
		{ healthyLatencyMs: { ...exampleSummary.healthyLatencyMs, sampleCount: 24 } },
		{ failuresByOutcome: { ...exampleSummary.failuresByOutcome, timeout: 2 } },
	]) {
		await writeFile(path, JSON.stringify({ ...exampleSummary, ...mixture }))
		await expect(readOperationsAvailability(directory, period)).resolves.toBeNull()
	}
})

it("leaves missing, oversized and invalid files unavailable without blocking other metrics", async () => {
	await expect(readOperationsAvailability(directory, period)).resolves.toBeNull()
	await writeFile(path, "{".repeat(24 * 1024))
	await expect(readOperationsAvailability(directory, period)).resolves.toBeNull()
	await expect(
		readOperationsAvailability(directory, { ...period, companyId: "../other" })
	).resolves.toBeNull()
})

it("adds the scoped deployment observations to the existing report and export payload", async () => {
	await writeFile(path, JSON.stringify(exampleSummary))
	const env = jest.replaceProperty(process, "env", {
		...process.env,
		OPERATIONS_UPTIME_REPORTS_DIRECTORY: directory,
	})
	try {
		jest
			.mocked(assertPlatformAdministrator)
			.mockResolvedValue({ companyId: period.companyId } as never)
		const service = Object.create(OperationsReportService.prototype) as OperationsReportService
		Object.defineProperty(service, "db", {
			value: { execute: async () => ({ rows: [{ lastProbeAt: null, tickets: 6 }] }) },
		})
		const result = await service.report("fixture-admin", period)
		expect(result.metrics).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ key: "availability", value: (23 / 24) * 100, unit: "percent" }),
				expect.objectContaining({ key: "availabilityFailedChecks", value: 1, unit: "count" }),
				expect.objectContaining({ key: "ingressP95Latency", value: 150, unit: "milliseconds" }),
				expect.objectContaining({ key: "tickets", value: 6, unit: "count" }),
			])
		)
	} finally {
		env.restore()
	}
})
