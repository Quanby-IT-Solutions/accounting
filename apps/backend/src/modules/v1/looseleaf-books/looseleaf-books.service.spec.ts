import { ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common"
import { PgDialect } from "drizzle-orm/pg-core"

import { projectLooseleafDocument, projectLooseleafSalesSnapshot } from "@repo/contracts"
import { createDBClient } from "@repo/db/client"

import { LooseleafBooksService } from "./looseleaf-books.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("@repo/contracts", () =>
	jest.requireActual(
		"../../../../../../packages/contracts/src/modules/v1/looseleaf-books/looseleaf-books.projection"
	)
)

function query(rows: unknown[] = []) {
	const result: any = {
		then: (resolve: (value: unknown[]) => unknown) => Promise.resolve(rows).then(resolve),
	}
	for (const key of ["from", "where", "leftJoin", "orderBy", "limit", "returning"])
		result[key] = jest.fn().mockReturnValue(result)
	return result
}

const company = {
	id: "company-a",
	legalName: "Test company",
	tin: "000",
	businessAddress: "Test address",
}
const record = {
	id: 7,
	companyId: company.id,
	branchId: null,
	documentType: "sale",
	journalKind: "sales_book",
	documentDate: new Date("2026-10-16T16:00:00Z"),
	partyTin: null,
	partyName: "Customer",
	partyAddress: null,
	invoiceNo: "SI-7",
	referenceNo: "REF-7",
	sourceModule: null,
	sourceRecordId: null,
	postingStatus: "posted",
	canonicalJournalEntryId: null,
	reversalOfId: null,
	description: "Test sale",
	taxTreatment: "vatable",
	grossAmount: "1120.00",
	vatRate: "0.12",
	createdById: "actor",
	createdAt: new Date(),
	updatedAt: new Date(),
}
const snapshot = {
	vatableAmount: "1000.00",
	outputVatAmount: "120.00",
	vatExemptAmount: "500.00",
	zeroRatedAmount: "200.00",
}

function fixture(rows: unknown[] = []) {
	const selections = [query([{ companyId: company.id }]), query([company]), query(rows)]
	const select = jest.fn()
	selections.forEach(item => select.mockReturnValueOnce(item))
	const updateQuery = query([])
	const values = jest.fn().mockReturnValue({ returning: jest.fn().mockResolvedValue([record]) })
	const db = {
		select,
		update: jest.fn().mockReturnValue({ set: jest.fn().mockReturnValue(updateQuery) }),
		delete: jest.fn().mockReturnValue(updateQuery),
		insert: jest.fn().mockReturnValue({ values }),
	}
	jest.mocked(createDBClient).mockReturnValue(db as any)
	return { service: new LooseleafBooksService(), db, selections, updateQuery, values }
}

describe("looseleaf source register integrity", () => {
	it("uses the actor's company and posted/reversal movements instead of the first company", async () => {
		const { service, selections } = fixture([{ document: record, invoice: null }])
		const result = await service.list({}, "actor")
		expect(result.company.id).toBe(company.id)
		expect(result.records[0]?.documentDate).toBe("2026-10-17")
		const filter = new PgDialect().sqlToQuery(selections[2]!.where.mock.calls[0][0])
		expect(filter.params).toEqual(expect.arrayContaining([company.id, "posted", "reversed"]))
		expect(filter.params).not.toContain("unposted")
	})

	it("rejects a requested company outside the authenticated workspace", async () => {
		const { service, db } = fixture()
		await expect(service.list({ companyId: "company-b" }, "actor")).rejects.toThrow(
			ForbiddenException
		)
		expect(db.select).toHaveBeenCalledTimes(1)
	})

	it("scopes direct record lookup to the actor company", async () => {
		const { service, selections } = fixture()
		await expect(service.get(7, "actor")).rejects.toThrow(NotFoundException)
		const filter = new PgDialect().sqlToQuery(selections[2]!.where.mock.calls[0][0])
		expect(filter.params).toEqual(expect.arrayContaining([company.id, 7]))
	})

	it("attributes new manual records to the authenticated actor", async () => {
		const { service, values } = fixture()
		await service.create(
			{
				documentType: "sale",
				documentDate: "2026-10-17",
				invoiceNo: "SI-7",
				referenceNo: "REF-7",
				partyName: "Customer",
				description: "Test sale",
				taxTreatment: "vatable",
				grossAmount: "1120",
				vatRate: "0.12",
				createdById: "spoofed",
			},
			"actor"
		)
		expect(values.mock.calls[0][0].createdById).toBe("actor")
	})

	it.each([
		{ sourceModule: "sales-invoice" },
		{ sourceRecordId: "9" },
		{ canonicalJournalEntryId: 23 },
		{ reversalOfId: 3 },
	])("blocks independent changes to source-generated records: %j", async metadata => {
		const { service, db } = fixture([{ ...record, ...metadata }])
		await expect(service.update({ id: 7, description: "Changed" }, "actor")).rejects.toThrow(
			ConflictException
		)
		expect(db.update).not.toHaveBeenCalled()
	})

	it("guards generated records against deletion", async () => {
		const { service, db } = fixture([{ ...record, sourceModule: "payments" }])
		await expect(service.remove(7, "actor")).rejects.toThrow(ConflictException)
		expect(db.delete).not.toHaveBeenCalled()
	})

	it("a concurrent journal linkage prevents a previously manual row from being edited", async () => {
		const { service, updateQuery } = fixture([record])
		await expect(service.update({ id: 7, description: "Changed" }, "actor")).rejects.toThrow(
			ConflictException
		)
		const filter = new PgDialect().sqlToQuery(updateQuery.where.mock.calls[0][0])
		expect(filter.params).toEqual(expect.arrayContaining([7, company.id]))
		expect(filter.sql).toContain('"canonical_journal_entry_id" is null')
		expect(filter.sql).toContain('"source_module" is null')
	})

	it("keeps mixed-tax invoice buckets in the Sales Book, including tax-treatment filters", async () => {
		const { service } = fixture([
			{
				document: { ...record, grossAmount: "1820.00", sourceModule: "sales-invoice" },
				invoice: snapshot,
			},
		])
		const result = await service.list({ taxTreatment: "tax_exempt" }, "actor")
		expect(result.records).toHaveLength(1)
		expect(result.records[0]).toMatchObject({
			vatableAmount: "1120.00",
			taxExemptAmount: "500.00",
			zeroRatedAmount: "200.00",
			vatAmount: "120.00",
		})
	})
})

describe("signed book projections", () => {
	it.each(["sale", "purchase"] as const)(
		"reverses %s gross and VAT without clamping away the movement",
		documentType => {
			const positive = projectLooseleafDocument({
				documentType,
				taxTreatment: "vatable",
				grossAmount: "1120.00",
				vatRate: "0.12",
			})
			const reversal = projectLooseleafDocument({
				documentType,
				taxTreatment: "vatable",
				grossAmount: "-1120.00",
				vatRate: "0.12",
			})
			for (const key of Object.keys(positive) as Array<keyof typeof positive>)
				expect(Number(positive[key]) + Number(reversal[key])).toBe(0)
		}
	)
	it("preserves signed partial receipt allocation for mixed-tax invoices", () => {
		expect(projectLooseleafSalesSnapshot("-910.00", snapshot)).toEqual({
			vatExclusiveAmount: "-850.00",
			vatAmount: "-60.00",
			vatableAmount: "-560.00",
			taxExemptAmount: "-250.00",
			zeroRatedAmount: "-100.00",
		})
	})
})
