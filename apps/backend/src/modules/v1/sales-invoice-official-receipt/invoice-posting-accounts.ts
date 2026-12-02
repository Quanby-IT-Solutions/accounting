import { BadRequestException } from "@nestjs/common"
import { and, eq } from "drizzle-orm"

import { chartOfAccounts } from "@repo/db/schema"

const STANDARD_INVOICE_ACCOUNTS = {
	"1010": { accountName: "Cash on Hand", accountType: "asset", normalBalance: "debit" },
	"1100": { accountName: "Accounts Receivable", accountType: "asset", normalBalance: "debit" },
	"1150": {
		accountName: "Creditable Withholding Tax",
		accountType: "asset",
		normalBalance: "debit",
	},
	"1300": { accountName: "Inventory", accountType: "asset", normalBalance: "debit" },
	"2100": {
		accountName: "Output VAT Payable",
		accountType: "liability",
		normalBalance: "credit",
	},
	"4000": { accountName: "Sales Revenue", accountType: "income", normalBalance: "credit" },
	"4010": { accountName: "Service Revenue", accountType: "income", normalBalance: "credit" },
	"4030": {
		accountName: "Sales Discounts",
		accountType: "contra_income",
		normalBalance: "debit",
	},
	"5000": { accountName: "Cost of Sales", accountType: "expense", normalBalance: "debit" },
} as const

/** Pass the source transaction so account creation and availability restore roll back with the invoice. */
export async function ensureInvoicePostingAccount(
	db: any,
	companyId: string,
	code: string,
	purpose: string,
	options: { restoreAvailability?: boolean } = {}
): Promise<number> {
	if (!companyId.trim() || !code.trim())
		throw new BadRequestException("A company and account code are required for invoice posting.")
	const standard = Object.hasOwn(STANDARD_INVOICE_ACCOUNTS, code)
		? STANDARD_INVOICE_ACCOUNTS[code as keyof typeof STANDARD_INVOICE_ACCOUNTS]
		: undefined

	const findAccount = async () => {
		const [account] = await db
			.select({
				id: chartOfAccounts.id,
				companyId: chartOfAccounts.companyId,
				accountCode: chartOfAccounts.accountCode,
				accountType: chartOfAccounts.accountType,
				normalBalance: chartOfAccounts.normalBalance,
				isActive: chartOfAccounts.isActive,
				isPostingAccount: chartOfAccounts.isPostingAccount,
				status: chartOfAccounts.status,
			})
			.from(chartOfAccounts)
			.where(and(eq(chartOfAccounts.companyId, companyId), eq(chartOfAccounts.accountCode, code)))
			.limit(1)
		return account as
			| Pick<
					typeof chartOfAccounts.$inferSelect,
					| "id"
					| "companyId"
					| "accountCode"
					| "accountType"
					| "normalBalance"
					| "isActive"
					| "isPostingAccount"
					| "status"
			  >
			| undefined
	}

	let account = await findAccount()
	if (!account) {
		if (!standard)
			throw new BadRequestException(
				`Posting blocked: active account ${code} is required for ${purpose}.`
			)
		await db
			.insert(chartOfAccounts)
			.values({
				companyId,
				accountCode: code,
				...standard,
				isPostingAccount: true,
				isSystemRequired: true,
				isActive: true,
				status: "active",
			})
			.onConflictDoNothing({ target: [chartOfAccounts.companyId, chartOfAccounts.accountCode] })
		// A simultaneous posting may have inserted the same company account first.
		account = await findAccount()
	}
	if (
		options.restoreAvailability !== false &&
		standard &&
		account?.companyId === companyId &&
		account.accountCode === code &&
		account.isPostingAccount &&
		account.accountType === standard.accountType &&
		account.normalBalance === standard.normalBalance &&
		(!account.isActive ||
			(account.status !== null && account.status !== undefined && account.status !== "active"))
	) {
		// Restore only the workflow availability of the existing standard leaf account.
		// Keep its identity, customized name, classification and all ledger references.
		await db
			.update(chartOfAccounts)
			.set({ isActive: true, status: "active", updatedAt: new Date() })
			.where(
				and(
					eq(chartOfAccounts.id, account.id),
					eq(chartOfAccounts.companyId, companyId),
					eq(chartOfAccounts.accountCode, code),
					eq(chartOfAccounts.isPostingAccount, true),
					eq(chartOfAccounts.accountType, standard.accountType),
					eq(chartOfAccounts.normalBalance, standard.normalBalance)
				)
			)
		account = await findAccount()
	}
	if (
		!account ||
		account.companyId !== companyId ||
		account.accountCode !== code ||
		!account.isActive ||
		!account.isPostingAccount ||
		(standard &&
			(account.accountType !== standard.accountType ||
				account.normalBalance !== standard.normalBalance)) ||
		(account.status !== null && account.status !== undefined && account.status !== "active")
	)
		throw new BadRequestException(
			`Posting blocked: account ${code} must be an active company posting account for ${purpose}.`
		)
	return account.id
}
