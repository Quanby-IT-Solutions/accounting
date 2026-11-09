export const FINANCIAL_STATEMENT_TYPES = [
	"income_statement",
	"balance_sheet",
	"cash_flow",
	"retained_earnings",
] as const

export type FinancialStatementTypeValue = (typeof FINANCIAL_STATEMENT_TYPES)[number]

export const FINANCIAL_STATEMENT_TYPE_OPTIONS: {
	value: FinancialStatementTypeValue
	label: string
}[] = [
	{ value: "income_statement", label: "Income Statement" },
	{ value: "balance_sheet", label: "Balance Sheet" },
	{ value: "cash_flow", label: "Cash Flow Statement" },
	{ value: "retained_earnings", label: "Statement of Retained Earnings" },
]

export const FINANCIAL_STATEMENT_TYPE_LABEL: Record<FinancialStatementTypeValue, string> = {
	income_statement: "Income Statement",
	balance_sheet: "Balance Sheet",
	cash_flow: "Cash Flow Statement",
	retained_earnings: "Statement of Retained Earnings",
}

export type GenerateStatementFormValues = {
	statementType: FinancialStatementTypeValue | ""
	periodId: number | null
	comparativePeriodId: number | null
}

export type GenerateStatementPayload = {
	statementType: FinancialStatementTypeValue
	periodId: number
	comparativePeriodId?: number
}

/** Client-side checks before calling financialStatements.generate. */
export function validateGenerateStatementForm(values: GenerateStatementFormValues): string | null {
	if (!values.statementType) {
		return "Select a statement type."
	}
	if (!FINANCIAL_STATEMENT_TYPES.includes(values.statementType)) {
		return "Select a valid statement type."
	}
	if (values.periodId === null || !Number.isInteger(values.periodId) || values.periodId <= 0) {
		return "Select a reporting period."
	}
	if (
		values.comparativePeriodId !== null &&
		(!Number.isInteger(values.comparativePeriodId) || values.comparativePeriodId <= 0)
	) {
		return "Select a valid comparative period, or choose No comparison."
	}
	if (values.comparativePeriodId !== null && values.comparativePeriodId === values.periodId) {
		return "Comparative period must be different from the reporting period."
	}
	return null
}

export function toGenerateStatementPayload(
	values: GenerateStatementFormValues
): GenerateStatementPayload | null {
	if (validateGenerateStatementForm(values)) return null
	const statementType = values.statementType as FinancialStatementTypeValue
	const periodId = values.periodId as number
	return {
		statementType,
		periodId,
		...(values.comparativePeriodId ? { comparativePeriodId: values.comparativePeriodId } : {}),
	}
}
