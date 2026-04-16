export type FinanceContractKey =
	| "budgetProposals"
	| "budgetAllocations"
	| "fundReleases"
	| "revenueCollections"
	| "expenditureReports"
	| "auditReports"

export type FinanceModuleSlug =
	| "budget-proposals"
	| "budget-allocations"
	| "fund-releases"
	| "revenue-collections"
	| "expenditure-reports"
	| "audit-reports"

export type FinanceModuleConfig = {
	slug: FinanceModuleSlug
	contractKey: FinanceContractKey
	title: string
	description: string
	prefix: string
	sourceDocumentTypes: string[]
	defaultPreparedDesignation: string
	defaultReviewedDesignation: string
	defaultApprovedDesignation: string
}

const CURRENT_YEAR = new Date().getFullYear()

export const FINANCE_FISCAL_YEARS = [
	String(CURRENT_YEAR - 1),
	String(CURRENT_YEAR),
	String(CURRENT_YEAR + 1),
]

export const FINANCE_FUND_SOURCES = [
	"General Fund",
	"Special Education Fund (SEF)",
	"Trust Fund",
	"Internal Revenue Allotment (IRA)",
	"Local Revenue",
	"External Grants",
	"Calamity Fund",
	"Gender and Development (GAD) Fund",
	"20% Development Fund",
]

export const FINANCE_STATUSES = ["All", "Draft", "For Review", "Approved", "Released", "Audited"] as const

export const FINANCE_QUARTERS = ["Q1", "Q2", "Q3", "Q4", "Full Year"] as const

export const FINANCE_MODULES: FinanceModuleConfig[] = [
	{
		slug: "budget-proposals",
		contractKey: "budgetProposals",
		title: "Budget Proposals",
		description: "Prepare and manage annual and supplemental budget proposals.",
		prefix: "BP",
		sourceDocumentTypes: ["PPMP", "APP", "Department Submission", "Budget Hearing"],
		defaultPreparedDesignation: "Budget Officer",
		defaultReviewedDesignation: "Finance Head",
		defaultApprovedDesignation: "Local Chief Executive",
	},
	{
		slug: "budget-allocations",
		contractKey: "budgetAllocations",
		title: "Budget Allocations",
		description: "Track approved budget distribution by office, program, and fiscal year.",
		prefix: "BA",
		sourceDocumentTypes: ["Budget Proposal", "Appropriation Ordinance", "Department Allocation Memo"],
		defaultPreparedDesignation: "Accounting Officer",
		defaultReviewedDesignation: "Budget Officer",
		defaultApprovedDesignation: "Local Chief Executive",
	},
	{
		slug: "fund-releases",
		contractKey: "fundReleases",
		title: "Fund Releases",
		description: "Control the release of funds linked to procurement and operational requirements.",
		prefix: "FR",
		sourceDocumentTypes: ["Purchase Request", "Obligation Request", "Budget Allocation", "APP"],
		defaultPreparedDesignation: "Accounting Officer",
		defaultReviewedDesignation: "Budget Officer",
		defaultApprovedDesignation: "Local Chief Executive",
	},
	{
		slug: "revenue-collections",
		contractKey: "revenueCollections",
		title: "Revenue Collections",
		description: "Monitor collections by source, period, and accountable office.",
		prefix: "RC",
		sourceDocumentTypes: ["Permit Collection", "Treasury Summary", "Collection Advice"],
		defaultPreparedDesignation: "Treasury Officer",
		defaultReviewedDesignation: "Accounting Officer",
		defaultApprovedDesignation: "Finance Head",
	},
	{
		slug: "expenditure-reports",
		contractKey: "expenditureReports",
		title: "Expenditure Reports",
		description: "Review utilization, disbursements, and spending performance.",
		prefix: "ER",
		sourceDocumentTypes: ["Fund Release", "Purchase Order", "Delivery Receipt", "Disbursement Reference"],
		defaultPreparedDesignation: "Accounting Officer",
		defaultReviewedDesignation: "Budget Officer",
		defaultApprovedDesignation: "Finance Head",
	},
	{
		slug: "audit-reports",
		contractKey: "auditReports",
		title: "Audit Reports",
		description: "Maintain audit observations, review notes, and exception tracking.",
		prefix: "AR",
		sourceDocumentTypes: ["Expenditure Report", "Revenue Collection", "Inventory Observation", "Audit Finding"],
		defaultPreparedDesignation: "Internal Auditor",
		defaultReviewedDesignation: "Finance Head",
		defaultApprovedDesignation: "Local Chief Executive",
	},
]

export function getFinanceModuleBySlug(slug: string) {
	return FINANCE_MODULES.find(module => module.slug === slug)
}
