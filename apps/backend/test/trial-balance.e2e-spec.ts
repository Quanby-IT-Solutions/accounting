import { Test, type TestingModule } from "@nestjs/testing"
import { config as loadEnv } from "dotenv"
import path from "node:path"

import { GeneralLedgerService } from "@/modules/v1/general-ledger/general-ledger.service"
import { TrialBalanceService } from "@/modules/v1/trial-balance/trial-balance.service"

loadEnv({ path: path.resolve(__dirname, "../.env") })

function uniqueSuffix() {
	return Math.abs(Math.floor(Date.now() % 1_000_000))
}

function uniqueFiscalYear() {
	return String(5000 + (uniqueSuffix() % 3000))
}

describe("Trial Balance Service (e2e)", () => {
	let glService: GeneralLedgerService
	let trialBalanceService: TrialBalanceService

	jest.setTimeout(60_000)

	beforeAll(async () => {
		const moduleFixture: TestingModule = await Test.createTestingModule({
			providers: [GeneralLedgerService, TrialBalanceService],
		}).compile()

		glService = moduleFixture.get(GeneralLedgerService)
		trialBalanceService = moduleFixture.get(TrialBalanceService)
	})

	it("generates, reviews, annotates, and exports a balanced trial balance", async () => {
		const suffix = uniqueSuffix()
		const fiscalYear = uniqueFiscalYear()

		const priorPeriod = await glService.createPeriod({
			fiscalYear,
			periodNo: 1,
			label: `E2E-TB-P1-${suffix}`,
		})

		const targetPeriod = await glService.createPeriod({
			fiscalYear,
			periodNo: 2,
			label: `E2E-TB-P2-${suffix}`,
		})

		const cashAccount = await glService.createChartAccount({
			accountCode: `E2ETBA-${suffix}`,
			title: `E2E TB Asset ${suffix}`,
			classification: "Asset",
			normalBalance: "debit",
		})

		const revenueAccount = await glService.createChartAccount({
			accountCode: `E2ETBR-${suffix}`,
			title: `E2E TB Revenue ${suffix}`,
			classification: "Revenue",
			normalBalance: "credit",
		})

		const beginningJournal = await glService.createJournalEntry({
			entryDate: "2026-05-01",
			description: `E2E TB beginning ${suffix}`,
			periodId: priorPeriod.id,
			currencyCode: "PHP",
			lines: [
				{
					accountId: cashAccount.id,
					debitAmount: "1000.00",
					creditAmount: "0.00",
					remarks: "Beginning balance",
				},
				{
					accountId: revenueAccount.id,
					debitAmount: "0.00",
					creditAmount: "1000.00",
					remarks: "Beginning offset",
				},
			],
			source: {
				sourceModule: "E2E",
				sourceDocumentType: "Trial Balance Opening",
				sourceDocumentId: `TB-OPEN-${suffix}`,
			},
		})
		await glService.postJournalEntry(beginningJournal.id)

		const periodJournal = await glService.createJournalEntry({
			entryDate: "2026-06-01",
			description: `E2E TB period ${suffix}`,
			periodId: targetPeriod.id,
			currencyCode: "PHP",
			lines: [
				{
					accountId: cashAccount.id,
					debitAmount: "250.00",
					creditAmount: "0.00",
					remarks: "Period debit",
				},
				{
					accountId: revenueAccount.id,
					debitAmount: "0.00",
					creditAmount: "250.00",
					remarks: "Period credit",
				},
			],
			source: {
				sourceModule: "E2E",
				sourceDocumentType: "Trial Balance Current",
				sourceDocumentId: `TB-CUR-${suffix}`,
			},
		})
		await glService.postJournalEntry(periodJournal.id)

		await glService.closePeriod(targetPeriod.id)

		const generated = await trialBalanceService.generate({
			periodId: targetPeriod.id,
			mode: "official",
		})

		expect(generated.mode).toBe("official")
		expect(generated.status).toBe("generated")
		expect(generated.isBalanced).toBe(true)
		expect(Number(generated.totalDebit)).toBeCloseTo(Number(generated.totalCredit), 2)
		expect(generated.lines.length).toBeGreaterThan(0)

		const cashLine = generated.lines.find(line => line.accountId === cashAccount.id)
		expect(cashLine).toBeDefined()
		expect(Number(cashLine?.beginningBalance ?? "0")).toBeCloseTo(1000, 2)
		expect(Number(cashLine?.periodDebit ?? "0")).toBeCloseTo(250, 2)
		expect(cashLine?.ledgerDrillDown.periodId).toBe(targetPeriod.id)

		const reviewed = await trialBalanceService.review({
			id: generated.id,
			annotation: `Reviewed ${suffix}`,
		})
		expect(reviewed.status).toBe("reviewed")
		expect(reviewed.annotations.length).toBeGreaterThan(0)

		const annotation = await trialBalanceService.createAnnotation({
			id: generated.id,
			comment: `Annotation ${suffix}`,
		})
		expect(annotation.comment).toContain(String(suffix))

		const csvExport = await trialBalanceService.exportRun({
			id: generated.id,
			format: "csv",
		})
		expect(csvExport.mimeType).toBe("text/csv")
		expect(csvExport.content).toContain(cashAccount.accountCode)

		const pdfExport = await trialBalanceService.exportRun({
			id: generated.id,
			format: "pdf",
			final: true,
		})
		expect(pdfExport.mimeType).toBe("application/pdf")
		expect(pdfExport.encoding).toBe("base64")

		const finalRun = await trialBalanceService.get(generated.id)
		expect(finalRun.status).toBe("final")
	})
})
