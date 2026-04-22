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

export type FinanceModuleExtraFieldKey =
	| "sourceProposalRef"
	| "sourceAllocationRef"
	| "linkedPrNo"
	| "collectionSource"
	| "accountableOffice"
	| "linkedFundReleaseRef"
	| "linkedPoNo"
	| "observationType"
	| "linkedExpenditureRef"
	| "resolutionStatus"

export type FinanceModuleExtraFieldConfig = {
	key: FinanceModuleExtraFieldKey
	label: string
	placeholder?: string
	description?: string
	options?: string[]
}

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
	extraFields: FinanceModuleExtraFieldConfig[]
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

export const FINANCE_STATUSES = [
	"All",
	"Draft",
	"For Review",
	"Approved",
	"Released",
	"Audited",
] as const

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
		extraFields: [],
	},
	{
		slug: "budget-allocations",
		contractKey: "budgetAllocations",
		title: "Budget Allocations",
		description: "Track approved budget distribution by office, program, and fiscal year.",
		prefix: "BA",
		sourceDocumentTypes: [
			"APP",
			"Budget Proposal",
			"Appropriation Ordinance",
			"Department Allocation Memo",
		],
		defaultPreparedDesignation: "Accounting Officer",
		defaultReviewedDesignation: "Budget Officer",
		defaultApprovedDesignation: "Local Chief Executive",
		extraFields: [
			{
				key: "sourceProposalRef",
				label: "Source Budget Proposal Ref.",
				placeholder: "e.g. BP-2026-0003",
				description: "Optional link back to the proposal or approved annual budget that funded this allocation.",
			},
		],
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
		extraFields: [
			{
				key: "sourceAllocationRef",
				label: "Source Budget Allocation Ref.",
				placeholder: "e.g. BA-2026-0002",
			},
			{
				key: "linkedPrNo",
				label: "Linked PR No.",
				placeholder: "e.g. GAM-PR-2026-0004",
			},
		],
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
		extraFields: [
			{
				key: "collectionSource",
				label: "Collection Source",
				options: [
					"Business Permits",
					"Service Fees",
					"Market Collections",
					"Treasury Summary",
					"Other Local Receipts",
				],
			},
			{
				key: "accountableOffice",
				label: "Accountable Office",
				placeholder: "e.g. Treasury Operations Division",
			},
		],
	},
	{
		slug: "expenditure-reports",
		contractKey: "expenditureReports",
		title: "Expenditure Reports",
		description: "Review utilization, disbursements, and spending performance.",
		prefix: "ER",
		sourceDocumentTypes: [
			"Fund Release",
			"Purchase Order",
			"Delivery Receipt",
			"Disbursement Reference",
		],
		defaultPreparedDesignation: "Accounting Officer",
		defaultReviewedDesignation: "Budget Officer",
		defaultApprovedDesignation: "Finance Head",
		extraFields: [
			{
				key: "linkedFundReleaseRef",
				label: "Linked Fund Release Ref.",
				placeholder: "e.g. FR-2026-0002",
			},
			{
				key: "linkedPoNo",
				label: "Linked PO No.",
				placeholder: "e.g. GAM-PO-2026-0003",
			},
		],
	},
	{
		slug: "audit-reports",
		contractKey: "auditReports",
		title: "Audit Reports",
		description: "Maintain audit observations, review notes, and exception tracking.",
		prefix: "AR",
		sourceDocumentTypes: [
			"Expenditure Report",
			"Revenue Collection",
			"Inventory Observation",
			"Audit Finding",
		],
		defaultPreparedDesignation: "Internal Auditor",
		defaultReviewedDesignation: "Finance Head",
		defaultApprovedDesignation: "Local Chief Executive",
		extraFields: [
			{
				key: "observationType",
				label: "Observation Type",
				options: ["Compliance", "Financial", "Operational", "Inventory", "Cash Handling"],
			},
			{
				key: "linkedExpenditureRef",
				label: "Linked Expenditure Ref.",
				placeholder: "e.g. ER-2026-0003",
			},
			{
				key: "resolutionStatus",
				label: "Resolution Status",
				options: ["Open", "In Progress", "Resolved", "Accepted Risk"],
			},
		],
	},
]

export function getFinanceModuleBySlug(slug: string) {
	return FINANCE_MODULES.find(module => module.slug === slug)
}
