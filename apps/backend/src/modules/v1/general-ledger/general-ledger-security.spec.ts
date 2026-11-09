import { PgDialect } from "drizzle-orm/pg-core"

import { glJournalEntries } from "@repo/db/schema"

import { assertPlatformAdministrator, requireCompanyActor } from "@/common/security/actor-policy"

import { GeneralLedgerService } from "./general-ledger.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/security/actor-policy", () => ({
	...jest.requireActual("@/common/security/actor-policy"),
	assertPlatformAdministrator: jest.fn(),
	requireCompanyActor: jest.fn(),
}))

function manualCreateFixture() {
	jest
		.mocked(requireCompanyActor)
		.mockResolvedValue({ id: "author-a", companyId: "company-a", isAdmin: true } as never)
	const headerValues = jest.fn().mockReturnValue({
		returning: jest.fn().mockResolvedValue([{ id: 71 }]),
	})
	const lineValues = jest.fn().mockResolvedValue(undefined)
	const linkSet = jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(undefined) })
	const tx = {
		insert: jest.fn((table: unknown) => ({
			values: table === glJournalEntries ? headerValues : lineValues,
		})),
		update: jest.fn(() => ({ set: linkSet })),
	}
	const service = new GeneralLedgerService() as any
	service.db = { transaction: jest.fn((work: (transaction: unknown) => unknown) => work(tx)) }
	service.getPeriodRow = jest.fn().mockResolvedValue({
		companyId: "company-a",
		label: "November 2026",
		fiscalYear: "2026",
	})
	service.resolveUserCompanyId = jest.fn().mockResolvedValue("company-a")
	service.getCurrencyRow = jest.fn().mockResolvedValue({
		currencyCode: "PHP",
		exchangeRateToPhp: "1",
	})
	service.normalizeJournalLines = jest.fn().mockResolvedValue([
		{
			accountId: 1,
			debitAmount: "100.00",
			creditAmount: "0.00",
			currencyAmount: "100.00",
			remarks: null,
		},
		{
			accountId: 2,
			debitAmount: "0.00",
			creditAmount: "100.00",
			currencyAmount: "100.00",
			remarks: null,
		},
	])
	service.generateJournalReference = jest.fn().mockResolvedValue("JE-2026-71")
	service.auditJournal = jest.fn().mockResolvedValue(undefined)
	service.getJournalEntry = jest.fn().mockResolvedValue({ id: 71 })
	const input = {
		createdById: "author-a",
		entryDate: "2026-11-09",
		description: "Manual accrual",
		periodId: 1,
		lines: [
			{ accountId: 1, debitAmount: "100.00", creditAmount: "0.00" },
			{ accountId: 2, debitAmount: "0.00", creditAmount: "100.00" },
		],
	}
	return { service, input, headerValues, linkSet, tx }
}

describe("manual journal creation provenance", () => {
	it("persists the General Journal marker for a new source-free manual entry", async () => {
		const f = manualCreateFixture()
		await expect(f.service.createJournalEntry(f.input)).resolves.toEqual({ id: 71 })
		expect(f.headerValues).toHaveBeenCalledWith(
			expect.objectContaining({
				companyId: "company-a",
				status: "Draft",
				isManual: true,
				sourceModule: "general-journal",
				sourceDocumentType: "manual-journal",
				sourceDocumentId: null,
				sourceReference: null,
			})
		)
		expect(f.linkSet).not.toHaveBeenCalled()
	})

	it("retains a validated special-book identity instead of tagging it as General Journal", async () => {
		const f = manualCreateFixture()
		f.service.resolveLooseleafSourceDocument = jest.fn().mockResolvedValue({
			id: 9,
			sourceReference: "Original sales book record",
		})
		await f.service.createJournalEntry({
			...f.input,
			source: {
				sourceModule: "sales-book-journal",
				sourceDocumentType: "looseleaf-source-document",
				sourceDocumentId: "9",
			},
		})
		expect(f.headerValues).toHaveBeenCalledWith(
			expect.objectContaining({
				isManual: true,
				sourceModule: "sales-book-journal",
				sourceDocumentType: "looseleaf-source-document",
				sourceDocumentId: "9",
				sourceReference: "Original sales book record",
			})
		)
		expect(f.linkSet).toHaveBeenCalledWith(expect.objectContaining({ canonicalJournalEntryId: 71 }))
	})

	it("does not let callers supply the server's manual-GJ source identity", async () => {
		const f = manualCreateFixture()
		await expect(
			f.service.createJournalEntry({
				...f.input,
				source: { sourceModule: "general-journal", sourceDocumentType: "manual-journal" },
			})
		).rejects.toThrow("Automatic source identities")
		expect(f.service.db.transaction).not.toHaveBeenCalled()
	})
})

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
