import { createFinanceModuleContract } from "../finance-core/finance-core.contract.js"

export const fundReleasesContract = createFinanceModuleContract({
	path: "/fund-releases",
	label: "Fund Releases",
	tag: "Fund Releases",
})

export type FundReleasesContract = typeof fundReleasesContract
