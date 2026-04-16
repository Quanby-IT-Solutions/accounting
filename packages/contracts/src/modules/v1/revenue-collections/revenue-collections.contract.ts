import { createFinanceModuleContract } from "../finance-core/finance-core.contract.js"

export const revenueCollectionsContract = createFinanceModuleContract({
	path: "/revenue-collections",
	label: "Revenue Collections",
	tag: "Revenue Collections",
})

export type RevenueCollectionsContract = typeof revenueCollectionsContract
