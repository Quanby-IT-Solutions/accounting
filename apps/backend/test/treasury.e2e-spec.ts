import { Test, type TestingModule } from "@nestjs/testing"
import { config as loadEnv } from "dotenv"
import path from "node:path"

import { TreasuryService } from "@/modules/v1/treasury/treasury.service"

loadEnv({ path: path.resolve(__dirname, "../.env") })

function uniqueSuffix() {
	return Math.abs(Math.floor(Date.now() % 1_000_000))
}

describe("Treasury Service (e2e)", () => {
	let service: TreasuryService

	jest.setTimeout(30_000)

	beforeAll(async () => {
		const moduleFixture: TestingModule = await Test.createTestingModule({
			providers: [TreasuryService],
		}).compile()

		service = moduleFixture.get(TreasuryService)
	})

	it("creates a bank account and lists it", async () => {
		const created = await service.createBankAccount({
			accountName: `E2E Account ${uniqueSuffix()}`,
			bankName: "E2E Test Bank",
			accountNo: `E2E-${uniqueSuffix()}`,
			currencyCode: "PHP",
			currentBalance: "1000.00",
		})

		expect(created.status).toBe("Active")
		expect(Number(created.currentBalance)).toBeCloseTo(1000, 2)
		expect(created.id).toBeGreaterThan(0)

		const list = await service.listBankAccounts({})
		expect(list.some(account => account.id === created.id)).toBe(true)
	})

	it("credits and debits a bank account and updates the running balance", async () => {
		const account = await service.createBankAccount({
			accountName: `E2E Balance ${uniqueSuffix()}`,
			bankName: "E2E Test Bank",
			accountNo: `E2E-${uniqueSuffix()}`,
			currencyCode: "PHP",
			currentBalance: "1000.00",
		})

		const deposit = await service.createBankTransaction({
			bankAccountId: account.id,
			transactionDate: "2026-06-01",
			description: "E2E deposit",
			debitAmount: "0.00",
			creditAmount: "500.00",
		})
		expect(Number(deposit.creditAmount)).toBeCloseTo(500, 2)

		const afterDeposit = await service.listBankAccounts({})
		expect(Number(afterDeposit.find(a => a.id === account.id)?.currentBalance)).toBeCloseTo(1500, 2)

		await service.createBankTransaction({
			bankAccountId: account.id,
			transactionDate: "2026-06-02",
			description: "E2E withdrawal",
			debitAmount: "200.00",
			creditAmount: "0.00",
		})

		const afterWithdrawal = await service.listBankAccounts({})
		expect(Number(afterWithdrawal.find(a => a.id === account.id)?.currentBalance)).toBeCloseTo(
			1300,
			2
		)
	})

	it("blocks transactions on a deactivated bank account", async () => {
		const account = await service.createBankAccount({
			accountName: `E2E Deactivate ${uniqueSuffix()}`,
			bankName: "E2E Test Bank",
			accountNo: `E2E-${uniqueSuffix()}`,
			currencyCode: "PHP",
			currentBalance: "500.00",
		})

		const deactivated = await service.deactivateBankAccount(account.id)
		expect(deactivated.status).toBe("Inactive")

		await expect(
			service.createBankTransaction({
				bankAccountId: account.id,
				transactionDate: "2026-06-03",
				description: "E2E should fail",
				debitAmount: "0.00",
				creditAmount: "100.00",
			})
		).rejects.toThrow(/active bank account/i)
	})

	it("imports a bank statement and skips duplicate rows on re-import", async () => {
		const account = await service.createBankAccount({
			accountName: `E2E Import ${uniqueSuffix()}`,
			bankName: "E2E Test Bank",
			accountNo: `E2E-${uniqueSuffix()}`,
			currencyCode: "PHP",
			currentBalance: "0.00",
		})

		const csvContent = [
			"Date,Description,Debit,Credit,Reference",
			"2026-06-01,Imported deposit,,5000.00,IMP-REF-001",
			"2026-06-02,Imported withdrawal,1500.00,,IMP-REF-002",
		].join("\n")

		const firstImport = await service.importBankStatement({
			bankAccountId: account.id,
			fileName: "statement.csv",
			csvContent,
		})
		expect(firstImport.importedCount).toBe(2)

		const secondImport = await service.importBankStatement({
			bankAccountId: account.id,
			fileName: "statement.csv",
			csvContent,
		})
		expect(secondImport.importedCount).toBe(0)
		expect(secondImport.duplicateCount).toBe(2)
	})

	it("computes a cash position that includes pending fund releases", async () => {
		const position = await service.getCashPosition({})

		expect(position.activeAccountCount).toBeGreaterThan(0)
		expect(Number(position.totalBankBalance)).toBeGreaterThan(0)
		// Seeded fund release FR-2026-0002 is Approved (pending) at 500,000.
		expect(Number(position.pendingReleaseAmount)).toBeGreaterThanOrEqual(500000)
		expect(Number(position.availableBalance)).toBeCloseTo(
			Number(position.totalBankBalance) - Number(position.pendingReleaseAmount),
			2
		)
	})

	it("reports release utilization from linked expenditure reports", async () => {
		const rows = await service.listReleaseUtilization({})
		const infra = rows.find(row => row.fundReleaseReference === "FR-2026-0001")

		expect(infra).toBeDefined()
		expect(Number(infra?.releasedAmount)).toBeCloseTo(1000000, 2)
		expect(Number(infra?.utilizedAmount)).toBeCloseTo(600000, 2)
		expect(Number(infra?.availableAmount)).toBeCloseTo(400000, 2)
		expect(infra?.utilizationRate).toBeCloseTo(60, 1)
		expect(infra?.linkedExpenditureCount).toBeGreaterThanOrEqual(1)
	})
})
