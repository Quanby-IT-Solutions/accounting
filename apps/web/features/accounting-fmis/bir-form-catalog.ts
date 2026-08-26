export const BIR_FORM_CATALOG = [
	{
		slug: "0605",
		formNo: "0605",
		shortTitle: "Payment Form",
		title: "BIR Form No. 0605 - Payment Form",
		description:
			"Prepare payments made with a BIR payment form and export the completed fixed PDF.",
		revision: "July 1999",
	},
	{
		slug: "0619-e",
		formNo: "0619-E",
		shortTitle: "Monthly Remittance Form",
		title: "BIR Form No. 0619-E - Monthly Remittance Form",
		description: "Prepare the monthly remittance of creditable income taxes withheld (expanded).",
		revision: "January 2018",
	},
	{
		slug: "0619-f",
		formNo: "0619-F",
		shortTitle: "Monthly Remittance Form",
		title: "BIR Form No. 0619-F - Monthly Remittance Form",
		description: "Prepare the monthly remittance of final income taxes withheld.",
		revision: "January 2018",
	},
	{
		slug: "1601-c",
		formNo: "1601-C",
		shortTitle: "Monthly Remittance Return",
		title: "BIR Form No. 1601-C - Monthly Remittance Return",
		description: "Prepare the monthly remittance return of income taxes withheld on compensation.",
		revision: "January 2018",
	},
	{
		slug: "1601-eq",
		formNo: "1601-EQ",
		shortTitle: "Quarterly Remittance Return",
		title: "BIR Form No. 1601-EQ - Quarterly Remittance Return",
		description:
			"Prepare the quarterly remittance return of creditable income taxes withheld (expanded).",
		revision: "January 2019",
	},
	{
		slug: "1601-fq",
		formNo: "1601-FQ",
		shortTitle: "Quarterly Remittance Return",
		title: "BIR Form No. 1601-FQ - Quarterly Remittance Return",
		description: "Prepare the quarterly remittance return of final income taxes withheld.",
		revision: "September 2020",
	},
	{
		slug: "1604-c",
		formNo: "1604-C",
		shortTitle: "Annual Information Return",
		title: "BIR Form No. 1604-C - Annual Information Return",
		description: "Prepare the annual information return of income taxes withheld on compensation.",
		revision: "January 2018",
	},
	{
		slug: "1604-e",
		formNo: "1604-E",
		shortTitle: "Annual Information Return",
		title: "BIR Form No. 1604-E - Annual Information Return",
		description:
			"Prepare the annual information return of creditable income taxes withheld (expanded).",
		revision: "January 2018",
	},
	{
		slug: "1604-f",
		formNo: "1604-F",
		shortTitle: "Annual Information Return",
		title: "BIR Form No. 1604-F - Annual Information Return",
		description: "Prepare the annual information return of final income taxes withheld.",
		revision: "January 2018",
	},
	{
		slug: "1700",
		formNo: "1700",
		shortTitle: "Annual Income Tax Return",
		title: "BIR Form No. 1700 - Annual Income Tax Return",
		description:
			"Prepare an annual income tax return for an individual earning compensation income.",
		revision: "January 2018",
	},
	{
		slug: "1701",
		formNo: "1701",
		shortTitle: "Annual Income Tax Return",
		title: "BIR Form No. 1701 - Annual Income Tax Return",
		description: "Prepare an annual income tax return for individuals, estates, and trusts.",
		revision: "January 2018",
	},
	{
		slug: "1701-ms",
		formNo: "1701-MS",
		shortTitle: "Annual Income Tax Return",
		title: "BIR Form No. 1701-MS - Annual Income Tax Return",
		description:
			"Prepare the main and supplemental annual income tax return for individuals, estates, and trusts.",
		revision: "August 2024",
	},
	{
		slug: "1701a",
		formNo: "1701A",
		shortTitle: "Annual Income Tax Return",
		title: "BIR Form No. 1701A - Annual Income Tax Return",
		description:
			"Prepare an annual income tax return for an individual earning income from business or profession.",
		revision: "January 2018",
	},
	{
		slug: "1701q",
		formNo: "1701Q",
		shortTitle: "Quarterly Income Tax Return",
		title: "BIR Form No. 1701Q - Quarterly Income Tax Return",
		description: "Prepare a quarterly income tax return for individuals, estates, and trusts.",
		revision: "January 2018",
	},
	{
		slug: "1702q",
		formNo: "1702Q",
		shortTitle: "Quarterly Income Tax Return",
		title: "BIR Form No. 1702Q - Quarterly Income Tax Return",
		description:
			"Prepare a quarterly income tax return for corporations, partnerships, and other non-individual taxpayers.",
		revision: "January 2018",
	},
	{
		slug: "1702-ex",
		formNo: "1702-EX",
		shortTitle: "Annual Income Tax Return",
		title: "BIR Form No. 1702-EX - Annual Income Tax Return",
		description:
			"Prepare an annual income tax return for corporations, partnerships, and other exempt non-individual taxpayers.",
		revision: "January 2018",
	},
	{
		slug: "1702-rt",
		formNo: "1702-RT",
		shortTitle: "Annual Income Tax Return",
		title: "BIR Form No. 1702-RT - Annual Income Tax Return",
		description:
			"Prepare an annual income tax return for corporations, partnerships, and other non-individual taxpayers subject only to the regular income tax rate.",
		revision: "January 2018",
	},
	{
		slug: "1702-mx",
		formNo: "1702-MX",
		shortTitle: "Annual Mixed Income Tax Return",
		title: "BIR Form No. 1702-MX - Annual Income Tax Return",
		description:
			"Prepare an annual income tax return for corporations, partnerships, and other non-individual taxpayers with mixed income subject to multiple, special, or preferential tax rates.",
		revision: "January 2018",
	},
	{
		slug: "2000-dst",
		formNo: "2000-DST",
		shortTitle: "Monthly Documentary Stamp Tax Return",
		title: "BIR Form No. 2000 - Monthly Documentary Stamp Tax Declaration/Return",
		description:
			"Prepare the monthly declaration and remittance schedules for documentary stamp tax.",
		revision: "January 2018",
	},
	{
		slug: "2550q",
		formNo: "2550Q",
		shortTitle: "Quarterly Value-Added Tax Return",
		title: "BIR Form No. 2550Q - Quarterly Value-Added Tax Return",
		description:
			"Prepare the quarterly VAT return, tax payable computation, and supporting VAT schedules.",
		revision: "April 2024",
	},
	{
		slug: "2551q",
		formNo: "2551Q",
		shortTitle: "Quarterly Percentage Tax Return",
		title: "BIR Form No. 2551Q - Quarterly Percentage Tax Return",
		description:
			"Prepare the quarterly percentage tax return, tax payable computation, and Schedule 1 tax details.",
		revision: "January 2018",
	},
] as const

export type BirFormSlug = (typeof BIR_FORM_CATALOG)[number]["slug"]
export type BirFormCatalogEntry = (typeof BIR_FORM_CATALOG)[number]
export type BirFormAutomation =
	| "automated"
	| "available_when_configured"
	| "report_linked"
	| "manual_source_required"

export function birFormAutomation(formNo: string): BirFormAutomation {
	if (formNo === "2550Q") return "automated"
	if (formNo === "2551Q") return "available_when_configured"
	if (formNo === "0605") return "report_linked"
	return "manual_source_required"
}

export function birFormAutomationLabel(formNo: string) {
	const labels: Record<BirFormAutomation, string> = {
		automated: "Automated",
		available_when_configured: "Available when configured",
		report_linked: "Report-linked",
		manual_source_required: "Manual source required",
	}
	return labels[birFormAutomation(formNo)]
}

export function isBirFormSlug(value: string): value is BirFormSlug {
	return BIR_FORM_CATALOG.some(form => form.slug === value)
}

export function getBirFormCatalogEntry(slug: BirFormSlug) {
	return BIR_FORM_CATALOG.find(form => form.slug === slug) as BirFormCatalogEntry
}

export function birFormPath(slug: BirFormSlug) {
	return `/accounting/bir-forms/${slug}` as const
}
