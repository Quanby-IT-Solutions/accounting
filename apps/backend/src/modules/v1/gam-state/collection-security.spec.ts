import { companyCollectionModule, validateCollectionPayload } from "./collection-policy"

describe("generic collection ownership policy", () => {
	it("derives separate namespaces and rejects exact foreign/internal keys", () => {
		expect(companyCollectionModule("reports-pr", "rows", "company-a")).toBe(
			"reports-pr:company:company-a"
		)
		expect(companyCollectionModule("reports-pr", "rows", "company-b")).not.toBe(
			companyCollectionModule("reports-pr", "rows", "company-a")
		)
		for (const key of [
			"reports-pr:company:company-b",
			"system-notifications",
			"offline-sync-receipts",
			"security-record-ownership",
			"not-allowlisted",
		]) {
			expect(() => companyCollectionModule(key, "rows", "company-a")).toThrow()
		}
		expect(() => companyCollectionModule("reports-pr", "items", "company-a")).toThrow()
	})
	it("accepts bounded report rows and refuses pollution/oversized structures", () => {
		expect(() =>
			validateCollectionPayload([{ id: "1", amount: 20, description: "Valid report" }])
		).not.toThrow()
		for (const payload of [
			{},
			["row"],
			Array.from({ length: 1001 }, () => ({})),
			JSON.parse('[{"__proto__":{"polluted":true}}]'),
			[{ text: "a".repeat(1_000_001) }],
		]) {
			expect(() => validateCollectionPayload(payload)).toThrow()
		}
	})
})
