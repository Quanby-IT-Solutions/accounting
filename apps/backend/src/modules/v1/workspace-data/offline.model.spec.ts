import {
	canonicalOfflineJson,
	offlineLeaseExpiresAt,
	offlineReceiptKey,
	offlineRequestHash,
	offlineSyncSchema,
	parseOfflinePlan,
} from "./offline.model"

describe("offline operation identity and safety", () => {
	const mutationId = "b8d1b910-ccf7-41cd-926f-52a376388e11"
	const schedule = {
		scheduleType: "Inventory Listing",
		period: "October 2026",
		owner: "Accounting",
		status: "Scheduled",
	}

	it("canonicalizes nested property order without changing array order", () => {
		expect(canonicalOfflineJson({ z: [{ b: 2, a: 1 }], a: "x" })).toBe(
			canonicalOfflineJson({ a: "x", z: [{ a: 1, b: 2 }] })
		)
		expect(canonicalOfflineJson([1, 2])).not.toBe(canonicalOfflineJson([2, 1]))
	})

	it("binds the operation hash to user, company, UUID, kind, and full payload", () => {
		const hash = (
			user = "u",
			company = "c",
			id = mutationId,
			kind: "schedule" | "backup-plan" = "schedule",
			data = schedule
		) => offlineRequestHash(user, company, id, kind, data)
		const original = hash()
		expect(original).toMatch(/^[a-f0-9]{64}$/)
		expect(hash("other")).not.toBe(original)
		expect(hash("u", "other")).not.toBe(original)
		expect(hash("u", "c", "different")).not.toBe(original)
		expect(hash("u", "c", mutationId, "backup-plan")).not.toBe(original)
		expect(hash("u", "c", mutationId, "schedule", { ...schedule, owner: "Other" })).not.toBe(
			original
		)
	})

	it("uses one receipt key across kinds, scoped to the company and user", () => {
		const key = offlineReceiptKey({ userId: "u", companyId: "c", mutationId })
		expect(key).toBe(offlineReceiptKey({ companyId: "c", mutationId, userId: "u" }))
		expect(key).not.toBe(offlineReceiptKey({ userId: "other", companyId: "c", mutationId }))
		expect(key).not.toBe(offlineReceiptKey({ userId: "u", companyId: "other", mutationId }))
	})

	it("limits offline session leases to the current session or 24 hours", () => {
		const now = new Date("2026-10-17T01:00:00.000Z")
		expect(offlineLeaseExpiresAt("2026-10-17T03:00:00.000Z", now)).toBe("2026-10-17T03:00:00.000Z")
		expect(offlineLeaseExpiresAt("2026-11-01T00:00:00.000Z", now)).toBe("2026-10-18T01:00:00.000Z")
		expect(() => offlineLeaseExpiresAt("2026-10-17T00:00:00.000Z", now)).toThrow("expired")
		expect(() => offlineLeaseExpiresAt("invalid", now)).toThrow("expired")
	})

	it("accepts only known create operation kinds and UUIDs", () => {
		expect(
			offlineSyncSchema.parse({
				companyId: "c",
				mutationId: mutationId.toUpperCase(),
				kind: "schedule",
				payload: schedule,
			}).mutationId
		).toBe(mutationId)
		expect(() =>
			offlineSyncSchema.parse({
				companyId: "c",
				mutationId: "arbitrary",
				kind: "schedule",
				payload: schedule,
			})
		).toThrow()
		expect(() =>
			offlineSyncSchema.parse({ companyId: "c", mutationId, kind: "payment", payload: {} })
		).toThrow()
	})

	it("allows planned work without marking filings or backups as completed offline", () => {
		expect(parseOfflinePlan("schedule", schedule).status).toBe("Scheduled")
		expect(
			parseOfflinePlan("backup-plan", { jobNo: "Recovery plan", status: "Scheduled" }).jobNo
		).toBe("Recovery plan")
		expect(() => parseOfflinePlan("schedule", { ...schedule, status: "Filed" })).toThrow("online")
		expect(() =>
			parseOfflinePlan("backup-plan", {
				jobNo: "Recovery",
				status: "Reviewed",
				started: "09:00",
				completed: "10:00",
				restoreResult: "Passed",
			})
		).toThrow("online")
	})

	it("rejects existing-record edits and missing required fields", () => {
		expect(() => parseOfflinePlan("schedule", { ...schedule, id: mutationId })).toThrow(
			"new records"
		)
		expect(() =>
			parseOfflinePlan("schedule", { ...schedule, updatedAt: new Date().toISOString() })
		).toThrow("new records")
		expect(() => parseOfflinePlan("schedule", { ...schedule, owner: " " })).toThrow("required")
	})
})
