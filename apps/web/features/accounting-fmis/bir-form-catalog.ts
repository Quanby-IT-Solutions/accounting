export const BIR_FORM_CATEGORIES = [
	{
		id: "compensation",
		title: "Withholding Tax on Compensation",
		shortTitle: "Compensation",
		description:
			"Monthly remittances and the annual information return for taxes withheld from employees.",
	},
	{
		id: "expanded-withholding",
		title: "Expanded Withholding Tax (EWT)",
		shortTitle: "Expanded Withholding (EWT)",
		description:
			"Monthly remittances, quarterly returns, and the annual information return for expanded withholding tax.",
	},
	{
		id: "final-withholding",
		title: "Final Withholding Tax (FWT)",
		shortTitle: "Final Withholding (FWT)",
		description:
			"Monthly remittances, quarterly returns, and the annual information return for final withholding tax.",
	},
	{
		id: "vat",
		title: "Value-Added Tax (VAT)",
		shortTitle: "Value-Added Tax (VAT)",
		description:
			"Quarterly output VAT, input VAT, and the resulting VAT payable or excess input VAT.",
	},
	{
		id: "percentage-tax",
		title: "Percentage Tax (Non-VAT)",
		shortTitle: "Percentage Tax (Non-VAT)",
		description:
			"Quarterly taxable transactions and percentage tax due for taxpayers subject to percentage tax.",
	},
	{
		id: "income-tax",
		title: "Income Tax Returns",
		shortTitle: "Income Tax",
		description:
			"Annual and quarterly income tax returns for individuals and non-individual taxpayers.",
	},
	{
		id: "documentary-stamp",
		title: "Documentary Stamp Tax",
		shortTitle: "Documentary Stamp Tax",
		description: "Monthly documentary stamp tax declarations and remittances.",
	},
	{
		id: "payment",
		title: "Payment Forms",
		shortTitle: "Payment Forms",
		description: "Payments for applicable tax liabilities using BIR Form 0605.",
	},
] as const

export type BirFormCategory = (typeof BIR_FORM_CATEGORIES)[number]["id"]

export const BIR_FORM_CATALOG = [
	{
		slug: "0605",
		category: "payment",
		frequency: "As needed",
		formNo: "0605",
		shortTitle: "Payment Form",
		title: "BIR Form No. 0605 - Payment Form",
		description:
			"Prepare payments made with a BIR payment form and export the completed fixed PDF.",
		revision: "July 1999",
	},
	{
		slug: "0619-e",
		category: "expanded-withholding",
		frequency: "Monthly",
		formNo: "0619-E",
		shortTitle: "Monthly Remittance Form",
		title: "BIR Form No. 0619-E - Monthly Remittance Form",
		description: "Remit expanded withholding tax deducted during the month, when applicable.",
		revision: "January 2018",
	},
	{
		slug: "0619-f",
		category: "final-withholding",
		frequency: "Monthly",
		formNo: "0619-F",
		shortTitle: "Monthly Remittance Form",
		title: "BIR Form No. 0619-F - Monthly Remittance Form",
		description: "Remit final withholding tax deducted during the month, when applicable.",
		revision: "January 2018",
	},
	{
		slug: "1601-c",
		category: "compensation",
		frequency: "Monthly",
		formNo: "1601-C",
		shortTitle: "Monthly Remittance Return",
		title: "BIR Form No. 1601-C - Monthly Remittance Return",
		description:
			"Remit withholding taxes deducted from employees’ compensation during the month, when applicable.",
		revision: "January 2018",
	},
	{
		slug: "1601-eq",
		category: "expanded-withholding",
		frequency: "Quarterly",
		formNo: "1601-EQ",
		shortTitle: "Quarterly Remittance Return",
		title: "BIR Form No. 1601-EQ - Quarterly Remittance Return",
		description:
			"Report and remit expanded withholding tax for the quarter, including applicable adjustments.",
		revision: "January 2019",
	},
	{
		slug: "1601-fq",
		category: "final-withholding",
		frequency: "Quarterly",
		formNo: "1601-FQ",
		shortTitle: "Quarterly Remittance Return",
		title: "BIR Form No. 1601-FQ - Quarterly Remittance Return",
		description:
			"Report and remit final withholding tax for the quarter, including applicable adjustments.",
		revision: "September 2020",
	},
	{
		slug: "1604-c",
		category: "compensation",
		frequency: "Annual",
		formNo: "1604-C",
		shortTitle: "Annual Information Return",
		title: "BIR Form No. 1604-C - Annual Information Return",
		description: "Summarize annual employee compensation and the taxes withheld from employees.",
		revision: "January 2018",
	},
	{
		slug: "1604-e",
		category: "expanded-withholding",
		frequency: "Annual",
		formNo: "1604-E",
		shortTitle: "Annual Information Return",
		title: "BIR Form No. 1604-E - Annual Information Return",
		description: "Summarize expanded withholding tax transactions for the year.",
		revision: "January 2018",
	},
	{
		slug: "1604-f",
		category: "final-withholding",
		frequency: "Annual",
		formNo: "1604-F",
		shortTitle: "Annual Information Return",
		title: "BIR Form No. 1604-F - Annual Information Return",
		description: "Summarize final withholding tax transactions for the year.",
		revision: "January 2018",
	},
	{
		slug: "1700",
		category: "income-tax",
		frequency: "Annual",
		formNo: "1700",
		shortTitle: "Annual Income Tax Return",
		title: "BIR Form No. 1700 - Annual Income Tax Return",
		description:
			"Prepare an annual income tax return for an individual earning compensation income.",
		revision: "January 2018",
	},
	{
		slug: "1701",
		category: "income-tax",
		frequency: "Annual",
		formNo: "1701",
		shortTitle: "Annual Income Tax Return",
		title: "BIR Form No. 1701 - Annual Income Tax Return",
		description: "Prepare an annual income tax return for individuals, estates, and trusts.",
		revision: "January 2018",
	},
	{
		slug: "1701-ms",
		category: "income-tax",
		frequency: "Annual",
		formNo: "1701-MS",
		shortTitle: "Annual Income Tax Return",
		title: "BIR Form No. 1701-MS - Annual Income Tax Return",
		description:
			"Prepare the main and supplemental annual income tax return for individuals, estates, and trusts.",
		revision: "August 2024",
	},
	{
		slug: "1701a",
		category: "income-tax",
		frequency: "Annual",
		formNo: "1701A",
		shortTitle: "Annual Income Tax Return",
		title: "BIR Form No. 1701A - Annual Income Tax Return",
		description:
			"Prepare an annual income tax return for an individual earning income from business or profession.",
		revision: "January 2018",
	},
	{
		slug: "1701q",
		category: "income-tax",
		frequency: "Quarterly",
		formNo: "1701Q",
		shortTitle: "Quarterly Income Tax Return",
		title: "BIR Form No. 1701Q - Quarterly Income Tax Return",
		description: "Prepare a quarterly income tax return for individuals, estates, and trusts.",
		revision: "January 2018",
	},
	{
		slug: "1702q",
		category: "income-tax",
		frequency: "Quarterly",
		formNo: "1702Q",
		shortTitle: "Quarterly Income Tax Return",
		title: "BIR Form No. 1702Q - Quarterly Income Tax Return",
		description:
			"Prepare a quarterly income tax return for corporations, partnerships, and other non-individual taxpayers.",
		revision: "January 2018",
	},
	{
		slug: "1702-ex",
		category: "income-tax",
		frequency: "Annual",
		formNo: "1702-EX",
		shortTitle: "Annual Income Tax Return",
		title: "BIR Form No. 1702-EX - Annual Income Tax Return",
		description:
			"Prepare an annual income tax return for corporations, partnerships, and other exempt non-individual taxpayers.",
		revision: "January 2018",
	},
	{
		slug: "1702-rt",
		category: "income-tax",
		frequency: "Annual",
		formNo: "1702-RT",
		shortTitle: "Annual Income Tax Return",
		title: "BIR Form No. 1702-RT - Annual Income Tax Return",
		description:
			"Prepare an annual income tax return for corporations, partnerships, and other non-individual taxpayers subject only to the regular income tax rate.",
		revision: "January 2018",
	},
	{
		slug: "1702-mx",
		category: "income-tax",
		frequency: "Annual",
		formNo: "1702-MX",
		shortTitle: "Annual Mixed Income Tax Return",
		title: "BIR Form No. 1702-MX - Annual Income Tax Return",
		description:
			"Prepare an annual income tax return for corporations, partnerships, and other non-individual taxpayers with mixed income subject to multiple, special, or preferential tax rates.",
		revision: "January 2018",
	},
	{
		slug: "2000-dst",
		category: "documentary-stamp",
		frequency: "Monthly",
		formNo: "2000-DST",
		shortTitle: "Monthly Documentary Stamp Tax Return",
		title: "BIR Form No. 2000 - Monthly Documentary Stamp Tax Declaration/Return",
		description:
			"Prepare the monthly declaration and remittance schedules for documentary stamp tax.",
		revision: "January 2018",
	},
	{
		slug: "2550q",
		category: "vat",
		frequency: "Quarterly",
		formNo: "2550Q",
		shortTitle: "Quarterly Value-Added Tax Return",
		title: "BIR Form No. 2550Q - Quarterly Value-Added Tax Return",
		description:
			"Report quarterly output VAT, input VAT, and the resulting VAT payable or excess input VAT.",
		revision: "April 2024",
	},
	{
		slug: "2551q",
		category: "percentage-tax",
		frequency: "Quarterly",
		formNo: "2551Q",
		shortTitle: "Quarterly Percentage Tax Return",
		title: "BIR Form No. 2551Q - Quarterly Percentage Tax Return",
		description:
			"Report taxable transactions and compute the quarterly percentage tax due for taxpayers subject to percentage tax.",
		revision: "January 2018",
	},
] as const

export type BirFormSlug = (typeof BIR_FORM_CATALOG)[number]["slug"]
export type BirFormCatalogEntry = (typeof BIR_FORM_CATALOG)[number]
export type BirFormAutomation =
	"automated" | "available_when_configured" | "report_linked" | "manual_source_required"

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
		manual_source_required: "Manual entry",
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

export function getBirFormGroups() {
	return BIR_FORM_CATEGORIES.map(category => ({
		...category,
		forms: BIR_FORM_CATALOG.filter(form => form.category === category.id),
	})).filter(category => category.forms.length > 0)
}

/** Match only a complete known form code; never infer forms from tax-category text. */
export function findBirForm(value: string) {
	const key = value.trim().toUpperCase().replace(/[\s-]/g, "")
	return BIR_FORM_CATALOG.find(form => form.formNo.replace(/-/g, "") === key)
}

export function getCompanyBirFormGroups(formCodes: readonly string[] = []) {
	const registered = new Set(formCodes.map(code => findBirForm(code)?.slug).filter(Boolean))
	return getBirFormGroups()
		.map(group => ({
			...group,
			forms: group.forms.filter(form => registered.has(form.slug)),
		}))
		.filter(group => group.forms.length > 0)
}
