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
	// Finance chart account ids reused from seeded bank accounts (cash GL accounts).
	let cashGlAccountId: number
	let altGlAccountId: number

	jest.setTimeout(30_000)

	beforeAll(async () => {
		const moduleFixture: TestingModule = await Test.createTestingModule({
			providers: [TreasuryService],
		}).compile()

		service = moduleFixture.get(TreasuryService)

		const accounts = await service.listBankAccounts({})
		const main = accounts.find(a => a.accountName === "Main Operating Account")
		const payroll = accounts.find(a => a.accountName === "Payroll Account")
		cashGlAccountId = main?.cashGlAccountId ?? 0
		altGlAccountId = payroll?.cashGlAccountId ?? 0
	})

	it("creates a bank account with code, opening balance, notes, and cash GL account", async () => {
		const created = await service.createBankAccount({
			accountCode: `E2E-${uniqueSuffix()}`,
			accountName: `E2E Account ${uniqueSuffix()}`,
			bankName: "E2E Test Bank",
			accountNo: `E2E-${uniqueSuffix()}`,
			currencyCode: "PHP",
			cashGlAccountId,
			openingBalance: "1000.00",
			currentBalance: "1000.00",
			notes: "E2E created account",
		})

		expect(created.status).toBe("Active")
		expect(created.accountCode).toContain("E2E-")
		expect(Number(created.openingBalance)).toBeCloseTo(1000, 2)
		expect(created.cashGlAccountId).toBe(cashGlAccountId)
		expect(created.notes).toBe("E2E created account")
	})

	it("posts a typed transaction to the GL and updates the running balance", async () => {
		const account = await service.createBankAccount({
			accountName: `E2E GL ${uniqueSuffix()}`,
			bankName: "E2E Test Bank",
			accountNo: `E2E-${uniqueSuffix()}`,
			currencyCode: "PHP",
			cashGlAccountId,
			openingBalance: "1000.00",
			currentBalance: "1000.00",
		})

		const deposit = await service.createBankTransaction({
			bankAccountId: account.id,
			transactionDate: "2026-06-01",
			transactionType: "Deposit",
			description: "E2E deposit",
			debitAmount: "0.00",
			creditAmount: "500.00",
			glAccountId: altGlAccountId,
		})
		expect(deposit.transactionType).toBe("Deposit")
		expect(deposit.status).toBe("Posted")
		// Cash GL account + offset GL account differ, so a journal entry is posted.
		expect(deposit.journalEntryId).not.toBeNull()

		const afterDeposit = await service.listBankAccounts({})
		expect(Number(afterDeposit.find(a => a.id === account.id)?.currentBalance)).toBeCloseTo(1500, 2)
	})

	it("records a transfer between two accounts and validates source != destination", async () => {
		const from = await service.createBankAccount({
			accountName: `E2E From ${uniqueSuffix()}`,
			bankName: "E2E Test Bank",
			accountNo: `E2E-${uniqueSuffix()}`,
			currencyCode: "PHP",
			cashGlAccountId,
			currentBalance: "2000.00",
		})
		const to = await service.createBankAccount({
			accountName: `E2E To ${uniqueSuffix()}`,
			bankName: "E2E Test Bank",
			accountNo: `E2E-${uniqueSuffix()}`,
			currencyCode: "PHP",
			cashGlAccountId: altGlAccountId,
			currentBalance: "0.00",
		})

		await expect(
			service.createTransfer({
				fromBankAccountId: from.id,
				toBankAccountId: from.id,
				transactionDate: "2026-06-02",
				amount: "300.00",
				description: "E2E same-account transfer",
			})
		).rejects.toThrow(/different/i)

		const transfer = await service.createTransfer({
			fromBankAccountId: from.id,
			toBankAccountId: to.id,
			transactionDate: "2026-06-02",
			amount: "300.00",
			description: "E2E transfer",
		})

		expect(transfer.transferGroupRef).toBeTruthy()
		expect(transfer.fromTransaction.transactionType).toBe("Transfer")
		expect(transfer.toTransaction.transactionType).toBe("Transfer")

		const accounts = await service.listBankAccounts({})
		expect(Number(accounts.find(a => a.id === from.id)?.currentBalance)).toBeCloseTo(1700, 2)
		expect(Number(accounts.find(a => a.id === to.id)?.currentBalance)).toBeCloseTo(300, 2)
	})

	it("reverses a posted transaction and restores the balance", async () => {
		const account = await service.createBankAccount({
			accountName: `E2E Reverse ${uniqueSuffix()}`,
			bankName: "E2E Test Bank",
			accountNo: `E2E-${uniqueSuffix()}`,
			currencyCode: "PHP",
			cashGlAccountId,
			currentBalance: "1000.00",
		})

		const txn = await service.createBankTransaction({
			bankAccountId: account.id,
			transactionDate: "2026-06-03",
			transactionType: "Withdrawal",
			description: "E2E withdrawal to reverse",
			debitAmount: "400.00",
			creditAmount: "0.00",
			glAccountId: altGlAccountId,
		})

		const afterWithdrawal = await service.listBankAccounts({})
		expect(Number(afterWithdrawal.find(a => a.id === account.id)?.currentBalance)).toBeCloseTo(
			600,
			2
		)

		const reversal = await service.reverseTransaction({ id: txn.id, reason: "Wrong amount" })
		expect(reversal.reversalOfId).toBe(txn.id)

		const afterReversal = await service.listBankAccounts({})
		expect(Number(afterReversal.find(a => a.id === account.id)?.currentBalance)).toBeCloseTo(
			1000,
			2
		)

		// The original is now marked Reversed and cannot be reversed again.
		await expect(service.reverseTransaction({ id: txn.id, reason: "again" })).rejects.toThrow(
			/already been reversed/i
		)
	})

	it("blocks deleting a reconciled transaction but allows deleting an unposted one", async () => {
		const account = await service.createBankAccount({
			accountName: `E2E Delete ${uniqueSuffix()}`,
			bankName: "E2E Test Bank",
			accountNo: `E2E-${uniqueSuffix()}`,
			currencyCode: "PHP",
			currentBalance: "0.00",
		})

		const reconciled = await service.createBankTransaction({
			bankAccountId: account.id,
			transactionDate: "2026-06-04",
			transactionType: "Adjustment",
			description: "E2E reconciled",
			debitAmount: "0.00",
			creditAmount: "100.00",
			isReconciled: true,
		})
		await expect(service.deleteTransaction({ id: reconciled.id })).rejects.toThrow(/reconciled/i)

		// Account has no cash GL account, so this transaction was not posted to the GL.
		const unposted = await service.createBankTransaction({
			bankAccountId: account.id,
			transactionDate: "2026-06-05",
			transactionType: "Adjustment",
			description: "E2E deletable",
			debitAmount: "0.00",
			creditAmount: "50.00",
		})
		const deleted = await service.deleteTransaction({ id: unposted.id })
		expect(deleted.id).toBe(unposted.id)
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
				transactionDate: "2026-06-06",
				transactionType: "Deposit",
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
		expect(infra?.utilizationRate).toBeCloseTo(60, 1)
	})
})
