import { createFinanceModuleContract } from "../finance-core/finance-core.contract.js"

export const budgetAllocationsContract = createFinanceModuleContract({
	path: "/budget-allocations",
	label: "Budget Allocations",
	tag: "Budget Allocations",
})

export type BudgetAllocationsContract = typeof budgetAllocationsContract
