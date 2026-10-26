import { PgDialect } from "drizzle-orm/pg-core"

import { assertPlatformAdministrator, requireCompanyActor } from "@/common/security/actor-policy"

import { GeneralLedgerService } from "./general-ledger.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/security/actor-policy", () => ({
	...jest.requireActual("@/common/security/actor-policy"),
	assertPlatformAdministrator: jest.fn(),
	requireCompanyActor: jest.fn(),
}))

describe("company ledger mappings", () => {
	it.each([
		"createChartAccount",
		"updateChartAccount",
		"deactivateChartAccount",
		"createCurrency",
		"updateCurrency",
		"deleteCurrency",
	])("requires explicit platform authorization for shared %s mutation", async method => {
		const service = new GeneralLedgerService() as any
		jest
			.mocked(assertPlatformAdministrator)
			.mockRejectedValueOnce(new Error("Platform administrator approval is required"))
		await expect(service[method]({}, "legacy-admin")).rejects.toThrow(
			"Platform administrator approval"
		)
		expect(assertPlatformAdministrator).toHaveBeenLastCalledWith("legacy-admin")
	})

	it("does not accept a known global account ID without an active company-owned posting mapping", async () => {
		const service = new GeneralLedgerService() as any
		let ownershipJoin: any
		service.db = {
			select: () => ({
				from: () => ({
					innerJoin: (_table: unknown, condition: unknown) => {
						ownershipJoin = condition
						return { where: async () => [] }
					},
				}),
			}),
		}
		await expect(service.ensureActiveAccounts([99], "company-a")).rejects.toThrow(
			"could not be found"
		)
		const compiled = new PgDialect().sqlToQuery(ownershipJoin)
		expect(compiled.sql).toContain('"company_id"')
		expect(compiled.sql).toContain('"is_posting_account"')
		expect(compiled.params).toContain("company-a")
	})

	it("rejects manual journals pretending to be an automatic source", () => {
		const service = new GeneralLedgerService() as any
		expect(() =>
			service.assertManualSource({
				sourceModule: "sales-invoice",
				sourceDocumentType: "sales_invoice",
				sourceDocumentId: "5",
			})
		).toThrow("Automatic source identities")
	})
	it.each([
		["Draft", "author-a", "An independent review"],
		["For Review", "author-a", "An independent review"],
	])("cannot post draft or self-reviewed manual journals", async (status, reviewerId, reason) => {
		jest
			.mocked(requireCompanyActor)
			.mockResolvedValue({ id: "poster-a", companyId: "company-a", isAdmin: true } as never)
		const service = new GeneralLedgerService() as any
		const query: any = {
			from: () => query,
			where: () => query,
			for: async () => [
				{
					id: 1,
					companyId: "company-a",
					isManual: true,
					status,
					reviewerId,
					preparerId: "author-a",
					createdById: "author-a",
				},
			],
		}
		service.db = { transaction: (work: (tx: unknown) => unknown) => work({ select: () => query }) }
		await expect(service.postJournalEntry(1, "poster-a")).rejects.toThrow(reason)
	})

	it("cannot mark one's own manual journal reviewed", async () => {
		jest
			.mocked(requireCompanyActor)
			.mockResolvedValue({ id: "author-a", companyId: "company-a", isAdmin: true } as never)
		const service = new GeneralLedgerService() as any
		const query: any = {
			from: () => query,
			where: () => query,
			for: async () => [
				{ id: 1, isManual: true, status: "Draft", preparerId: "author-a", createdById: "author-a" },
			],
		}
		service.db = { transaction: (work: (tx: unknown) => unknown) => work({ select: () => query }) }
		await expect(service.reviewJournalEntry(1, "author-a")).rejects.toThrow(
			"different company reviewer"
		)
	})
})
