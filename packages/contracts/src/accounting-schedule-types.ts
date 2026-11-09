/**
 * Supporting schedule types that map to real Quanby accounting modules/reports.
 * Creating a Schedules row tracks ownership and due dates; it does not itself
 * generate the underlying report.
 */
export const accountingScheduleTypes = [
	"Accounts Receivable Aging",
	"Accounts Payable Aging",
	"Bank Reconciliation",
	"Trial Balance",
	"Inventory Listing",
	"Income Statement",
	"Balance Sheet",
	"Cash Flow Statement",
	"Retained Earnings Statement",
	"Tax Computation Schedule",
] as const

export type AccountingScheduleType = (typeof accountingScheduleTypes)[number]

export const accountingScheduleTypeSet = new Set<string>(accountingScheduleTypes)

export function isAccountingScheduleType(value: string): value is AccountingScheduleType {
	return accountingScheduleTypeSet.has(value)
}

/** Related workspace routes for each supported schedule type (documentation / linking). */
export const accountingScheduleTypeRoutes = {
	"Accounts Receivable Aging": "/accounting/accounts-receivable",
	"Accounts Payable Aging": "/accounting/accounts-payable",
	"Bank Reconciliation": "/accounting/reconciliation",
	"Trial Balance": "/accounting/trial-balance",
	"Inventory Listing": "/accounting/inventory-listing",
	"Income Statement": "/accounting/financial-statements",
	"Balance Sheet": "/accounting/financial-statements",
	"Cash Flow Statement": "/accounting/financial-statements",
	"Retained Earnings Statement": "/accounting/financial-statements",
	"Tax Computation Schedule": "/accounting/tax-management",
} as const satisfies Record<AccountingScheduleType, string>
