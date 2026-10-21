import { BadRequestException } from "@nestjs/common"

import { GeneralLedgerService } from "./general-ledger.service"

function query(rows: unknown[] = []) {
	const result: any = {
		then: (resolve: (value: unknown[]) => unknown) => Promise.resolve(rows).then(resolve),
	}
	for (const key of ["from", "where", "for", "limit"])
		result[key] = jest.fn().mockReturnValue(result)
	return result
}

function fixture(input: Record<string, unknown> = {}, existingReversal?: number) {
	const original = {
		id: 5,
		companyId: "company-a",
		status: "Posted",
		isManual: true,
		reversedEntryId: null,
		referenceNo: "JE-2026-5",
		fiscalYear: "2026",
		period: "September 2026",
		currencyCode: "PHP",
		exchangeRate: "1",
		sourceModule: null,
		...input,
	}
	const locked = query([original])
	const prior = query(existingReversal ? [{ id: existingReversal }] : [])
	const values = jest.fn().mockReturnValue({ returning: jest.fn().mockResolvedValue([{ id: 6 }]) })
	const set = jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(undefined) })
	const tx = {
		select: jest.fn().mockReturnValueOnce(locked).mockReturnValueOnce(prior),
		insert: jest.fn().mockReturnValue({ values }),
		update: jest.fn().mockReturnValue({ set }),
	}
	const service: any = Object.create(GeneralLedgerService.prototype)
	service.db = { transaction: jest.fn((work: (transaction: unknown) => unknown) => work(tx)) }
	service.getJournalEntryRow = jest.fn().mockResolvedValue(original)
	service.assertJournalCompany = jest.fn().mockResolvedValue("company-a")
	service.getPeriodByLabel = jest.fn().mockResolvedValue({ status: "Open" })
	service.getJournalLineRows = jest.fn().mockResolvedValue([
		{ accountId: 1, debitAmount: "100.00", creditAmount: "0.00", remarks: null },
		{ accountId: 2, debitAmount: "0.00", creditAmount: "100.00", remarks: null },
	])
	service.generateJournalReference = jest.fn().mockResolvedValue("JE-REV-6")
	service.getJournalEntry = jest.fn((id: number) => Promise.resolve({ id }))
	service.auditJournal = jest.fn().mockResolvedValue(undefined)
	return { service, tx, locked, values, set }
}

describe("general journal reversal integrity", () => {
	beforeAll(() => {
		jest.useFakeTimers()
		jest.setSystemTime(new Date("2026-09-30T16:30:00.000Z"))
	})
	afterAll(() => jest.useRealTimers())

	it("requires system-generated entries to be corrected through the source workflow", async () => {
		const { service } = fixture({ isManual: false, sourceModule: "payments" })
		await expect(service.reverseJournalEntry(5, "Duplicate", "actor")).rejects.toThrow(
			"source transaction"
		)
		expect(service.db.transaction).not.toHaveBeenCalled()
	})

	it("prevents reversing a reversal entry", async () => {
		const { service } = fixture({ reversedEntryId: 2 })
		await expect(service.reverseJournalEntry(5, "Again", "actor")).rejects.toThrow(
			BadRequestException
		)
	})

	it("locks the source, creates one opposite movement, and keeps the original posted", async () => {
		const { service, locked, values, set } = fixture()
		await expect(service.reverseJournalEntry(5, "Correction", "actor")).resolves.toEqual({ id: 6 })
		expect(locked.for).toHaveBeenCalledWith("update")
		expect(values.mock.calls[0][0]).toMatchObject({
			period: "October 2026",
			fiscalYear: "2026",
			status: "Posted",
			reversedEntryId: 5,
			sourceModule: "general-ledger",
			sourceDocumentType: "manual-journal-reversal",
			sourceDocumentId: "5",
		})
		expect(values.mock.calls[1][0]).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ accountId: 1, debitAmount: "0.00", creditAmount: "100.00" }),
				expect.objectContaining({ accountId: 2, debitAmount: "100.00", creditAmount: "0.00" }),
			])
		)
		expect(set.mock.calls[0][0]).not.toHaveProperty("status")
	})

	it("returns the existing reversal on a retry rather than inserting another journal", async () => {
		const { service, tx } = fixture({}, 17)
		await expect(service.reverseJournalEntry(5, "Retry", "actor")).resolves.toEqual({ id: 17 })
		expect(tx.insert).not.toHaveBeenCalled()
	})

	it("uses Manila dates for ledger display and month buckets at year boundaries", () => {
		const { service } = fixture()
		const timestamp = new Date("2026-12-31T16:30:00Z")
		expect(service.formatDate(timestamp)).toBe("2027-01-01")
		expect(service.toMonthBucket(timestamp)).toBe("2027-01")
	})
})
