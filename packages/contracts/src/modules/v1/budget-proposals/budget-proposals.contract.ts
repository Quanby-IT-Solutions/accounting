import { createFinanceModuleContract } from "../finance-core/finance-core.contract.js"

export const budgetProposalsContract = createFinanceModuleContract({
	path: "/budget-proposals",
	label: "Budget Proposals",
	tag: "Budget Proposals",
})

export type BudgetProposalsContract = typeof budgetProposalsContract
