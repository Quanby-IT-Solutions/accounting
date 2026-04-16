import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

export type LguFmsRecord = V1Outputs["lguFms"]["list"][number]
export type LguFmsLineItem = LguFmsRecord["lineItems"][number]
export type LguFmsRecordType = LguFmsRecord["recordType"]
export type LguFmsStatus = LguFmsRecord["status"]
export type LguFmsQuarter = LguFmsLineItem["quarter"]
export type LguFmsListInput = V1Inputs["lguFms"]["list"]

export const FMS_RECORD_TYPES: LguFmsRecordType[] = [
	"Budget Proposal",
	"Budget Allocation",
	"Fund Release",
	"Revenue Collection",
	"Expenditure Report",
	"Audit Report",
]

export const FMS_STATUSES: Array<"All" | LguFmsStatus> = [
	"All",
	"Draft",
	"For Review",
	"Approved",
	"Released",
	"Audited",
]

export const FMS_FUND_SOURCES = [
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

export const FMS_QUARTERS: LguFmsQuarter[] = ["Q1", "Q2", "Q3", "Q4", "Full Year"]

const CURRENT_YEAR = new Date().getFullYear()
export const FMS_FISCAL_YEARS = [
	String(CURRENT_YEAR - 1),
	String(CURRENT_YEAR),
	String(CURRENT_YEAR + 1),
]

export const FMS_MODULES = [
	{
		slug: "budget-proposals",
		recordType: "Budget Proposal" as const,
		title: "Budget Proposals",
		description: "Prepare and manage annual and supplemental budget proposals.",
	},
	{
		slug: "budget-allocations",
		recordType: "Budget Allocation" as const,
		title: "Budget Allocations",
		description: "Monitor approved budget distribution by office, program, or project.",
	},
	{
		slug: "fund-releases",
		recordType: "Fund Release" as const,
		title: "Fund Releases",
		description: "Track requests, approvals, and actual release of funds.",
	},
	{
		slug: "revenue-collections",
		recordType: "Revenue Collection" as const,
		title: "Revenue Collections",
		description: "Monitor collections by period, source, and accountable office.",
	},
	{
		slug: "expenditure-reports",
		recordType: "Expenditure Report" as const,
		title: "Expenditure Reports",
		description: "Review spending, utilization, and budget performance.",
	},
	{
		slug: "audit-reports",
		recordType: "Audit Report" as const,
		title: "Audit Reports",
		description: "Maintain audit-related summaries and review-ready records.",
	},
]

export function getFmsModuleBySlug(slug: string) {
	return FMS_MODULES.find(module => module.slug === slug)
}
