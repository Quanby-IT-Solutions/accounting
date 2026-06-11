import { Test, type TestingModule } from "@nestjs/testing"
import { config as loadEnv } from "dotenv"
import path from "node:path"

import { GeneralLedgerService } from "@/modules/v1/general-ledger/general-ledger.service"

loadEnv({ path: path.resolve(__dirname, "../.env") })

function uniqueSuffix() {
	return Math.abs(Math.floor(Date.now() % 1_000_000))
}

function uniqueFiscalYear() {
	return String(4000 + (uniqueSuffix() % 4000))
}

describe("General Ledger Service (e2e)", () => {
	let service: GeneralLedgerService

	jest.setTimeout(60_000)

	beforeAll(async () => {
		const moduleFixture: TestingModule = await Test.createTestingModule({
			providers: [GeneralLedgerService],
		}).compile()

		service = moduleFixture.get(GeneralLedgerService)
	})

	it("creates, posts, reads, and exports account ledger activity", async () => {
		const suffix = uniqueSuffix()
		const fiscalYear = uniqueFiscalYear()

		const period = await service.createPeriod({
			fiscalYear,
			periodNo: 1,
			label: `E2E-GL-${suffix}`,
		})

		const debitAccount = await service.createChartAccount({
			accountCode: `E2EGLD-${suffix}`,
			title: `E2E GL Debit ${suffix}`,
			classification: "Asset",
			normalBalance: "debit",
		})

		const creditAccount = await service.createChartAccount({
			accountCode: `E2EGLC-${suffix}`,
			title: `E2E GL Credit ${suffix}`,
			classification: "Revenue",
			normalBalance: "credit",
		})

		const journal = await service.createJournalEntry({
			entryDate: "2026-06-01",
			description: `E2E general ledger ${suffix}`,
			periodId: period.id,
			currencyCode: "PHP",
			lines: [
				{
					accountId: debitAccount.id,
					debitAmount: "1500.00",
					creditAmount: "0.00",
					remarks: "E2E debit line",
				},
				{
					accountId: creditAccount.id,
					debitAmount: "0.00",
					creditAmount: "1500.00",
					remarks: "E2E credit line",
				},
			],
			source: {
				sourceModule: "E2E",
				sourceDocumentType: "GL Test",
				sourceDocumentId: `GL-${suffix}`,
			},
		})

		expect(journal.status).toBe("Draft")
		expect(journal.source.sourceModule).toBe("E2E")

		const posted = await service.postJournalEntry(journal.id)
		expect(posted.status).toBe("Posted")

		const listed = await service.listJournalEntries({
			accountId: debitAccount.id,
			periodId: period.id,
			fiscalYear,
			search: `GL-${suffix}`,
		})
		expect(listed.some(entry => entry.id === posted.id)).toBe(true)

		const ledger = await service.getAccountLedger({
			accountId: debitAccount.id,
			periodId: period.id,
			fiscalYear,
		})

		expect(ledger.accountId).toBe(debitAccount.id)
		expect(ledger.normalBalance).toBe("debit")
		expect(Number(ledger.totalDebit)).toBeCloseTo(1500, 2)
		expect(Number(ledger.totalCredit)).toBeCloseTo(0, 2)
		expect(Number(ledger.endingBalance)).toBeCloseTo(1500, 2)
		expect(ledger.lines.length).toBeGreaterThan(0)
		expect(ledger.lines[0]?.source.sourceModule).toBe("E2E")

		const exported = await service.exportLedger({
			accountId: debitAccount.id,
			periodId: period.id,
			fiscalYear,
		})

		expect(exported.fileName).toContain("ledger")
		expect(exported.mimeType).toBe("text/csv")
		expect(exported.rowCount).toBeGreaterThan(0)
		expect(exported.content).toContain(debitAccount.accountCode)
	})
})
