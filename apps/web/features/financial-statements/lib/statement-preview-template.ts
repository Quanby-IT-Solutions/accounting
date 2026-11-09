import type { FinancialStatementTypeValue } from "./generate-statement-form"

export type StatementPreviewTemplateLine = {
	key: string
	section: string
	label: string
	isSubtotal?: boolean
	isTotal?: boolean
	placeholder?: boolean
}

const TEMPLATES: Record<FinancialStatementTypeValue, StatementPreviewTemplateLine[]> = {
	income_statement: [
		{ key: "rev-h", section: "Revenue", label: "Revenue accounts", placeholder: true },
		{ key: "rev-t", section: "Revenue", label: "Total Revenue", isSubtotal: true },
		{ key: "exp-h", section: "Expenses", label: "Expense accounts", placeholder: true },
		{ key: "exp-t", section: "Expenses", label: "Total Expenses", isSubtotal: true },
		{ key: "ni", section: "Net Income", label: "Net Income", isTotal: true },
	],
	balance_sheet: [
		{ key: "a-h", section: "Assets", label: "Asset accounts", placeholder: true },
		{ key: "a-t", section: "Assets", label: "Total Assets", isTotal: true },
		{ key: "l-h", section: "Liabilities", label: "Liability accounts", placeholder: true },
		{ key: "l-t", section: "Liabilities", label: "Total Liabilities", isSubtotal: true },
		{ key: "e-h", section: "Equity", label: "Equity accounts", placeholder: true },
		{ key: "e-t", section: "Equity", label: "Total Equity", isSubtotal: true },
		{
			key: "le",
			section: "Liabilities & Equity",
			label: "Total Liabilities and Equity",
			isTotal: true,
		},
	],
	cash_flow: [
		{ key: "o", section: "Operating", label: "Cash from operations", placeholder: true },
		{
			key: "o-t",
			section: "Operating",
			label: "Net cash from operating activities",
			isSubtotal: true,
		},
		{ key: "i", section: "Investing", label: "Cash from investing", placeholder: true },
		{
			key: "i-t",
			section: "Investing",
			label: "Net cash from investing activities",
			isSubtotal: true,
		},
		{ key: "f", section: "Financing", label: "Cash from financing", placeholder: true },
		{
			key: "f-t",
			section: "Financing",
			label: "Net cash from financing activities",
			isSubtotal: true,
		},
		{ key: "n", section: "Net Change", label: "Net change in cash", isTotal: true },
	],
	retained_earnings: [
		{
			key: "beg",
			section: "Retained Earnings",
			label: "Beginning retained earnings",
			placeholder: true,
		},
		{ key: "ni", section: "Retained Earnings", label: "Net income / (loss)", placeholder: true },
		{ key: "end", section: "Retained Earnings", label: "Ending retained earnings", isTotal: true },
	],
}

export function statementPreviewTemplate(
	statementType: FinancialStatementTypeValue
): StatementPreviewTemplateLine[] {
	return TEMPLATES[statementType]
}
