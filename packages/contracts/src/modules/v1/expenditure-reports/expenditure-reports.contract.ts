import { createFinanceModuleContract } from "../finance-core/finance-core.contract.js"

export const expenditureReportsContract = createFinanceModuleContract({
	path: "/expenditure-reports",
	label: "Expenditure Reports",
	tag: "Expenditure Reports",
})

export type ExpenditureReportsContract = typeof expenditureReportsContract
