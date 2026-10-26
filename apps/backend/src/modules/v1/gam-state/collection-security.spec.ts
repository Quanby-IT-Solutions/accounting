import {
	companyCollectionLogModule,
	companyCollectionModule,
	validateCollectionPayload,
} from "./collection-policy"

describe("generic collection ownership policy", () => {
	it("allows public module log filters without granting an unapproved collection tuple", () => {
		expect(companyCollectionLogModule("supply-inventory-item", "company-a")).toBe(
			"supply-inventory-item:company:company-a"
		)
		expect(companyCollectionLogModule("reports-compile-reports", "company-a")).toBe(
			"reports-compile-reports:company:company-a"
		)
		expect(() => companyCollectionModule("supply-inventory-item", "rows", "company-a")).toThrow()
		for (const moduleKey of [
			"system-notifications",
			"unknown",
			"supply-inventory-item:company:company-b",
		]) {
			expect(() => companyCollectionLogModule(moduleKey, "company-a")).toThrow()
		}
	})
	it.each([
		["enduser-request-item", "rows"],
		["return-delivery-tracking", "rows"],
		["supply-inventory-item", "items-v3"],
		["supply-inventory-item", "movements-v3"],
		["supply-inventory-item", "phys-counts-v3"],
		["supply-inventory-item", "units-v1"],
		["supply-batch-expiry-monitoring", "batches"],
		["supply-batch-expiry-monitoring", "issue-logs"],
		["reports-compile-reports", "reports"],
		["reports-compile-reports", "packages"],
		["reports-ris", "records"],
		["supply-picking-criteria", "rules"],
		["enduser-ppmp", "rows"],
		["enduser-app", "rows"],
	])("permits only the supplemental %s/%s tuple within its company", (moduleKey, collectionKey) => {
		expect(companyCollectionModule(moduleKey, collectionKey, "company-a")).toBe(
			`${moduleKey}:company:company-a`
		)
		expect(() => companyCollectionModule(moduleKey, "unknown", "company-a")).toThrow()
		expect(() =>
			companyCollectionModule(`${moduleKey}:company:company-b`, collectionKey, "company-a")
		).toThrow()
	})

	it.each([
		["supply-inventory-item", "rows"],
		["supply-inventory-item", "batches"],
		["reports-compile-reports", "rows"],
		["reports-ris", "items-v3"],
		["system-notifications", "items"],
		["system-audit-trail", "rows"],
		["accounting-sales-invoice", "rows"],
		["constructor", "rows"],
		["__proto__", "rows"],
	])("rejects an unapproved or internal %s/%s tuple", (moduleKey, collectionKey) => {
		expect(() => companyCollectionModule(moduleKey, collectionKey, "company-a")).toThrow()
	})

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
