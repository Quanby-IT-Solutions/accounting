const MODULE_ROUTES: Record<string, string> = {
	"sales-invoice": "/accounting/sales-invoice",
	"sales_invoice": "/accounting/sales-invoice",
	"payments": "/accounting/payments",
	"accounts_payable": "/accounting/accounts-payable",
	"accounts-payable": "/accounting/accounts-payable",
	"general_ledger": "/accounting/general-journal",
	"general-ledger": "/accounting/general-journal",
	"trial_balance": "/accounting/trial-balance",
	"financial_statements": "/accounting/financial-statements",
	"bir_reports": "/accounting/bir-reports",
	"x-readings": "/accounting/x-reading",
	"x_readings": "/accounting/x-reading",
	"z-readings": "/accounting/z-reading",
	"z_readings": "/accounting/z-reading",
	"e_journal": "/accounting/general-journal",
	"accounting_audit": "/accounting/audit-trail",
	"adjustment_documents": "/accounting/void-transactions",
	"void-transactions": "/accounting/void-transactions",
	"refund-transactions": "/accounting/refund-transactions",
	"sales-returns": "/accounting/sales-return",
}

export function accountingSourceHref(module: string, entityId: string | null) {
	if (module === "bir_forms") {
		const slug = entityId?.match(/\d{4}(?:-[a-z]+|[a-z]+)?/i)?.[0]?.toLowerCase()
		return slug ? `/accounting/bir-forms/${slug}` : "/accounting/bir-forms"
	}
	return MODULE_ROUTES[module] ?? null
}
