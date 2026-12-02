import { archiveRetentionMetadata, selectArchiveHistory } from "./archive-retention"

describe("archive engineering retention minimum", () => {
	it("derives five UTC calendar years from capture independently of public-link expiry", () => {
		expect(archiveRetentionMetadata("2026-12-02T06:07:08.123Z")).toEqual({
			policy: "minimum-5-years-from-capture",
			minimumYears: 5,
			capturedAt: "2026-12-02T06:07:08.123Z",
			minimumUntil: "2031-12-02T06:07:08.123Z",
			automaticPurge: false,
			publicLinkExpiryIndependent: true,
			offboardingAccess: "pending_business_policy",
		})
	})
	it("clamps a leap-day anniversary to February28 while preserving UTC time", () => {
		const date = new Date("2024-02-29T23:59:58.456Z")
		expect(archiveRetentionMetadata(date).minimumUntil).toBe("2029-02-28T23:59:58.456Z")
		expect(date.toISOString()).toBe("2024-02-29T23:59:58.456Z")
	})
	it("normalizes an actual capture instant before its UTC anniversary", () => {
		expect(archiveRetentionMetadata("2024-03-01T00:30:00+08:00").minimumUntil).toBe(
			"2029-02-28T16:30:00.000Z"
		)
	})
	it.each([
		"",
		"not-a-date",
		"2026-02-30T00:00:00Z",
		"2026-12-02",
		"2026-12-02T24:00:00Z",
		new Date(NaN),
		null,
	])("rejects invalid capture %s instead of substituting now", value => {
		expect(() => archiveRetentionMetadata(value as never)).toThrow("capture timestamp needs review")
	})
})

describe("bounded saved-document history", () => {
	const entry = (index: number, event = "draft_updated") => ({
		id: String(index).padStart(5, "0"),
		kind: "invoice",
		event,
		createdAt: new Date(Date.UTC(2026, 0, 1, 0, index)),
		storageKey: `immutable-${index}`,
		hash: `original-hash-${index}`,
	})
	it("retains the earliest issued original after more than100 later versions", () => {
		const original = entry(0, "invoice_posted")
		const entries = [original, ...Array.from({ length: 140 }, (_, index) => entry(index + 1))]
		const before = structuredClone(entries)
		const selected = selectArchiveHistory(entries)
		expect(selected).toHaveLength(100)
		expect(selected.at(-1)).toBe(original)
		expect(selected[0]!.id).toBe(entry(140).id)
		expect(selected).not.toContainEqual(entry(41))
		expect(entries).toEqual(before)
	})
	it("returns exactly100 without losing or duplicating an original already in the recent window", () => {
		const entries = Array.from({ length: 100 }, (_, index) =>
			entry(index, index === 50 ? "invoice_posted" : "draft_updated")
		)
		const selected = selectArchiveHistory([...entries, entries[50]!])
		expect(selected).toHaveLength(100)
		expect(new Set(selected.map(row => row.id)).size).toBe(100)
		expect(selected).toContain(entries[50])
	})
	it("keeps latest100 for a history with no issued original and preserves payment artifacts", () => {
		const entries = Array.from({ length: 105 }, (_, index) => entry(index))
		expect(selectArchiveHistory(entries)).toHaveLength(100)
		const payment = { ...entry(1, "payment_recorded"), kind: "payment-receipt" }
		expect(selectArchiveHistory([payment])).toEqual([payment])
	})
})
