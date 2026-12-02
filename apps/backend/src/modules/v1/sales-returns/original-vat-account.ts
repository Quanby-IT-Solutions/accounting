import { BadRequestException } from "@nestjs/common"
import { sql } from "drizzle-orm"

import { creditMoney } from "./invoice-credit-policy"

/** Resolve VAT from the immutable source journal, never today's tax-directory mapping. */
export async function originalVatAccount(
	tx: { execute: (query: any) => Promise<any> },
	invoice: {
		id: number
		companyId: string
		branchId: number | null
		canonicalJournalEntryId: number | null
		outputVatAmount: string
	}
) {
	if (!invoice.canonicalJournalEntryId || creditMoney(invoice.outputVatAmount) <= 0n)
		throw new BadRequestException(
			"The original VAT journal needs evidence review before a credit can be posted."
		)
	const result = await tx.execute(sql`
		SELECT p.id AS "primaryAccountId", p.account_code AS "accountCode",
			sum(l.credit_amount - l.debit_amount)::text AS "netCredit"
		FROM gl_journal_entries j JOIN gl_journal_entry_lines l ON l.entry_id = j.id
		JOIN finance_chart_accounts f ON f.id = l.account_id
		JOIN chart_of_accounts p ON p.company_id = j.company_id AND p.account_code = f.account_code
		WHERE j.id = ${invoice.canonicalJournalEntryId} AND j.company_id = ${invoice.companyId}
		AND j.branch_id IS NOT DISTINCT FROM ${invoice.branchId}::integer AND j.status = 'Posted'
		AND j.source_module = 'sales-invoice' AND j.source_document_id = ${String(invoice.id)}
		AND p.account_type = 'liability'
		GROUP BY p.id, p.account_code
	`)
	const rows = (Array.isArray(result) ? result : result.rows || []) as {
		primaryAccountId: number
		accountCode: string
		netCredit: string
	}[]
	const matching = rows.filter(
		row => creditMoney(row.netCredit) === creditMoney(invoice.outputVatAmount)
	)
	if (matching.length !== 1)
		throw new BadRequestException(
			"The original invoice VAT account is ambiguous. Review the original posted journal before crediting VAT."
		)
	return { primaryAccountId: matching[0]!.primaryAccountId, accountCode: matching[0]!.accountCode }
}
