// Content from the invoices.ph Industry Compliance Executive Guide (Vincent, Dec 2026).

export const resourceGuideCopy = {
	eyebrow: "Resource guide",
	title: "Electronic invoicing by industry",
	description:
		"A straightforward guide to the Philippine BIR e-invoicing requirements for business leaders and decision-makers.",
}

export const resourceGuideDeadline = {
	date: "April 30, 2027",
	lines: [
		"Deadline to prepare and comply. Newly covered businesses must start issuing electronic invoices on May 1, 2027. Existing pilot taxpayers must continue complying (RMC No. 123-2026).",
		"Key issuances: RR No. 11-2025, RR No. 26-2025, RMC No. 123-2026 and RMC No. 98-2026.",
	],
}

export const resourceGuideQuestions = [
	{ title: "Am I covered?", description: "Check your BIR taxpayer category and activities." },
	{ title: "What must I invoice?", description: "Your own sales of goods and services." },
	{ title: "What must I do?", description: "Prepare an approved invoicing process." },
]

export const coverageConditions = [
	"Sell goods or services through e-commerce or internet transactions.",
	"Are classified as Large or fall under the BIR Large Taxpayers Service (LTS).",
	"Use a computerized accounting system, computerized books with electronic invoicing, or other covered invoicing software.",
	"Are specifically required by the BIR Commissioner.",
]

export const salesClassifications = [
	{ size: "Micro", sales: "Below ₱3 million", status: "Generally exempt from current mandate" },
	{
		size: "Small",
		sales: "₱3 million to below ₱20 million",
		status: "Covered if a condition above applies",
	},
	{
		size: "Medium",
		sales: "₱20 million to below ₱1 billion",
		status: "Covered if a condition above applies",
	},
	{ size: "Large", sales: "₱1 billion and above", status: "Covered" },
]

export const coreRequirements = [
	{
		title: "Choose a compliant invoicing system",
		description:
			"Use your own approved system or engage a properly accredited electronic invoicing service provider (ESP).",
	},
	{
		title: "Secure a Permit to Issue (PTI)",
		description:
			"Obtain your own BIR permit for the relevant system and branches before issuing electronic invoices.",
	},
	{
		title: "Issue and keep compliant electronic invoices",
		description:
			"Use a system that creates digital invoices with the required sale and tax information in a format that can be processed electronically by the BIR. Send or make invoices available to buyers, and provide a printed copy on request. Retain records, generally for five years.",
	},
	{
		title: "Complete BIR system certification",
		description:
			"Obtain Electronic Invoicing System (EIS) certification within six months after receiving the PTI.",
	},
	{
		title: "Prepare for electronic sales reporting",
		description:
			"Obtain the Permit to Transmit (PTT) and start reporting sales data when the BIR directs applicable taxpayers. This is separate from issuing e-invoices.",
	},
]

export type IndustryEntry = {
	name: string
	examples?: string
	covered: string
	invoice: string
	actions: readonly string[]
}

export type IndustryGroup = {
	id: string
	title: string
	intro?: string
	entries: readonly IndustryEntry[]
	notes?: readonly string[]
}

export const marketplaceInvoiceTable = [
	{ sale: "Products sold by an independent seller", issuer: "Seller to buyer" },
	{ sale: "Marketplace commissions, ads or subscriptions", issuer: "Marketplace to seller" },
	{ sale: "Delivery or logistics", issuer: "Actual service provider to customer" },
	{ sale: "Goods sold directly by the marketplace", issuer: "Marketplace to buyer" },
]

export const industryGroups: readonly IndustryGroup[] = [
	{
		id: "payment-platforms",
		title: "Payment platforms",
		entries: [
			{
				name: "Payment platforms",
				examples: "GCash, Maya, payment gateways and acquirers",
				covered:
					"Non-micro companies selling financial services online; Large or LTS taxpayers or other covered taxpayers. Assess each registered entity separately.",
				invoice:
					"Their own service income: payment processing fees, merchant fees, subscriptions, commissions and any chargeable transfer or cash-in/cash-out fees. Money passing through the platform is not automatically its sale.",
				actions: [
					"Example: a ₱1,000 purchase with a ₱20 processing fee. The customer pays ₱1,000 for goods, the merchant invoices the customer for ₱1,000, and the platform processes the payment and charges ₱20. The platform separately invoices its ₱20 fee to the service customer, where required. A transfer of money alone does not create a sale.",
					"Verify merchant BIR registration and the registered trade-name account.",
					"Withhold, remit and document applicable withholding tax on merchant payments, and provide BIR Form 2307. The applicable rate is 0.5% of qualifying remittances, subject to the ₱500,000 threshold, exemptions and required declarations.",
					"If the wallet provider and the merchant's payment acquirer are different, the merchant's acquirer handles the applicable withholding.",
					"For merchant invoicing: providing invoicing services to independent merchant taxpayers requires service-provider accreditation unless exempted. An accredited provider can support each merchant's own invoices while keeping their individual taxpayer obligations distinct.",
				],
			},
		],
	},
	{
		id: "online-marketplaces",
		title: "Online marketplaces",
		entries: [
			{
				name: "Online marketplaces",
				examples: "Shopee, Lazada, TikTok Shop and online sellers",
				covered:
					"Non-micro online sellers and marketplace operators selling goods or services online; the other coverage rules above also apply. Micro sellers must still follow ordinary registration and invoicing rules.",
				invoice:
					"Each party invoices its own sale or service. The actual supplier and contractual arrangement determine who invoices.",
				actions: [
					"The marketplace must invoice its own fees and direct sales.",
					"The marketplace must verify merchant registration and, where required, withhold and remit tax, report deductions in settlement records, and provide Form 2307.",
					"The seller must invoice the full sale to the buyer at the appropriate time, and document discounts and returns correctly. Do not issue a second sales invoice for the same sale just because the platform transfers the net proceeds.",
					"Different rules for foreign digital providers: nonresident digital-service providers may be subject to separate VAT and invoicing rules (RR No. 3-2025). Do not assume the same domestic approval process.",
				],
			},
		],
	},
	{
		id: "retail-food",
		title: "Retail and food service",
		intro: "Every sale must be handled under the correct business identity.",
		entries: [
			{
				name: "Supermarkets and retail chains",
				covered:
					"Large or LTS taxpayers, non-micro online sellers, or covered accounting and invoicing systems.",
				invoice: "Goods and chargeable services at checkout.",
				actions: [
					"Issue invoices for applicable sales from the correct store or branch. Show VAT/exempt items and qualified discounts, and document returns. A till slip alone is not an e-invoice.",
				],
			},
			{
				name: "Restaurants, delivery and franchises",
				covered:
					"Large or LTS taxpayers, non-micro online sales, or covered invoicing systems. Separate franchisees assess their own coverage.",
				invoice: "Meals, delivery charges and service or royalty fees, as applicable.",
				actions: [
					"The restaurant invoices its food sale; the platform invoices its own fee; the delivery supplier invoices its own services. Apply the right tax and discounts. Each separate franchisee invoices its own sales.",
				],
			},
		],
		notes: [
			"Invoice rules still apply at checkout: VAT-registered sellers invoice every sale. Non-VAT sellers generally invoice sales of ₱500 or more, on buyer request, and when uninvoiced sales below ₱500 total at least ₱500 at day-end. POS-only use does not by itself establish the April e-invoice deadline.",
		],
	},
	{
		id: "finance-utilities",
		title: "Finance and utilities",
		intro: "Apply the general coverage rules above and invoice your own supplies.",
		entries: [
			{
				name: "Banks and lending institutions",
				covered:
					"Large or LTS taxpayers, non-micro online financial services or covered invoicing systems.",
				invoice: "Applicable fees, commissions and chargeable financial services.",
				actions: [
					"Distinguish fees and service income from deposits, loan principal, withdrawals and transfers. Apply the tax treatment of each financial service.",
				],
			},
			{
				name: "Telecommunications",
				covered:
					"Large or LTS taxpayers, online sales or covered invoicing systems, subject to taxpayer classification.",
				invoice: "Subscriptions, usage, equipment and installation charges.",
				actions: [
					"Issue the invoice when the service or product is billed as required, showing the correct taxes and discounts.",
				],
			},
			{
				name: "Utilities",
				covered: "Large or LTS taxpayers, covered online activity or covered invoicing systems.",
				invoice: "Electricity, water and other chargeable utility services.",
				actions: [
					"Issue invoices for supplied services; distinguish charges collected on behalf of others (pass-through charges) and apply the proper tax treatment, including eligible regulated electricity charges such as the system-loss charge (RMC No. 97-2026).",
				],
			},
		],
	},
	{
		id: "healthcare-travel",
		title: "Healthcare and travel",
		intro: "The invoice must come from the business actually supplying the service.",
		entries: [
			{
				name: "Hospitals and clinics",
				covered: "Large or LTS taxpayers, non-micro online sales or covered billing systems.",
				invoice: "Hospital services, diagnostics, medicines and professional fees.",
				actions: [
					"Identify the relevant hospital, clinic or professional; distinguish applicable VAT-exempt healthcare services from taxable supplies and separate professional charges.",
				],
			},
			{
				name: "Hotels and resorts",
				covered: "Large or LTS taxpayers, non-micro online bookings or covered invoicing systems.",
				invoice: "Room charges, food, venues and other services.",
				actions: [
					"Invoice the accommodation and other supplies under the actual seller. Booking platforms invoice their own fees and handle applicable withholding on remittances.",
				],
			},
			{
				name: "Airlines",
				covered: "Large or LTS taxpayers, non-micro internet sales or covered invoicing systems.",
				invoice: "Tickets, baggage fees, upgrades and other services.",
				actions: [
					"Issue invoices under the proper carrier or agent, using applicable domestic/international tax treatment. A booking confirmation alone is not an invoice.",
				],
			},
		],
	},
	{
		id: "goods-property",
		title: "Goods and property",
		intro: "Confirm the responsible seller and the applicable timing of the sale.",
		entries: [
			{
				name: "Logistics and transportation",
				covered: "Large or LTS taxpayers, non-micro online services, or covered invoicing systems.",
				invoice: "Freight, delivery, handling and storage charges.",
				actions: [
					"Invoice your own services, not the cash-on-delivery money collected on behalf of a merchant. Apply applicable tax and withholding rules.",
				],
			},
			{
				name: "Manufacturing",
				covered:
					"Large or LTS taxpayers or other coverage conditions above; exporters and certain incentive-availing businesses not otherwise covered follow a later phase.",
				invoice: "Domestic product sales, distribution and eligible export supplies.",
				actions: [
					"Invoice goods sold, with the correct quantities, discounts and taxes. Verify export or incentive treatment before claiming zero-rating.",
				],
			},
			{
				name: "Real estate",
				covered:
					"Large or LTS taxpayers, non-micro online transactions or covered invoicing systems.",
				invoice: "Applicable property sales, rentals, management and brokerage fees.",
				actions: [
					"Determine the correct property tax treatment and billing event. Identify applicable withholding separately; not every deposit or transfer is a sale.",
				],
			},
		],
	},
	{
		id: "services-education",
		title: "Services and education",
		intro: "Coverage and tax treatment are separate questions.",
		entries: [
			{
				name: "Professional services",
				covered: "Non-micro online services, Large or LTS taxpayers or covered invoicing systems.",
				invoice: "Professional fees, retainers and consulting charges.",
				actions: [
					"Issue VAT or non-VAT invoices as appropriate and separately show applicable withholding tax.",
				],
			},
			{
				name: "BPO and IT companies",
				covered:
					"Large or LTS taxpayers, non-micro digital sales or covered systems; certain exporters and incentive businesses not otherwise covered follow a later phase.",
				invoice: "Contracted services, subscriptions, software and licenses.",
				actions: [
					"Invoice the appropriate service billing; confirm any export zero-rating or other special tax treatment.",
				],
			},
			{
				name: "Schools and universities",
				covered:
					"Non-micro online sales, Large or LTS taxpayers or covered invoicing systems; assess actual institution status.",
				invoice: "Applicable tuition, school fees and ancillary goods or services.",
				actions: [
					"Distinguish qualifying VAT-exempt accredited education from other supplies. VAT exemption alone does not exempt a covered taxpayer from e-invoicing.",
				],
			},
		],
	},
]

export const regulatoryReferences = [
	"RR No. 11-2025: coverage, e-commerce/internet transactions, reporting and branches.",
	"RR No. 26-2025: transitory phases; covered groups and later rollout.",
	"RMC No. 123-2026: extension to April 30, 2027; mandatory issuance from May 1, 2027; pilots remain covered.",
	"RMC No. 98-2026: electronic invoices, PTI, EIS certification, PTT, branches, adjustments, fallback.",
	"RR No. 8-2024: taxpayer gross sales classifications.",
	"RR No. 7-2024: invoicing information, mixed sales, discounts, records and registration.",
	"RA 11976 (EOPT Act), Sec. 35: Tax Code Sec. 237 invoice issuance thresholds and rules.",
	"RMC No. 77-2024: VAT vs non-VAT invoices; official receipts supplementary.",
	"RMC No. 112-2026: CWT invoice field, net due, platform settlement and credit memos; RR No. 6-2026.",
	"RR No. 16-2023: marketplace/DFSP withholding, remittance exclusions, account names and acquirer rule.",
	"RR No. 5-2025: amended 0.5% withholding on prescribed gross remittance base.",
	"RMC No. 8-2024: merchant COR, threshold declarations, monitoring, BIR Form 2307.",
	"RMC No. 110-2026: provider accreditation; separate taxpayer permits.",
	"RR No. 3-2024: accrual/billing basis for VAT and percentage tax under EOPT; invoice for services.",
	"RA 12023, Sec. 5: Tax Code Sec. 109(H), (V): education and financial intermediaries including digital channels.",
	"RR No. 3-2025: digital services VAT; resident and nonresident digital service invoice rules.",
	"RA 10963, Sec. 34 (Tax Code Sec. 109): medical/hospital VAT exemption and other exempt categories.",
	"RMC No. 97-2026: electricity system-loss charge as separately identified VAT pass-through.",
	"RR No. 10-2025: CREATE MORE VAT zero-rating conditions, including eligible air/sea operations and exporters.",
	"BIR eSales System: existing monthly CRM/POS sales reporting; separate from EIS sales reporting.",
	"RMC No. 113-2026: suspension of mandatory online BIR Registration Seal Badge posting until further notice.",
	"RR No. 15-2024: registration and definitions of online businesses, including digital finance, travel and education.",
	"RA 11534, Sec. 12: real property VAT exemption framework.",
	"RR No. 6-2026: separate CWT invoice information; read with RMC No. 112-2026 and RMC No. 123-2026.",
]

export const resourceGuideDisclaimer =
	"This is an executive orientation, not a taxpayer-specific ruling or BIR endorsement. Confirm entity-specific coverage with your tax team."

export const downloadableGuides = [
	{
		title: "Industry Compliance Executive Guide",
		description:
			"BIR e-invoicing requirements by industry: coverage, the core taxpayer steps, and what each sector must invoice.",
		meta: "12 pages · PDF · 5.3 MB",
		href: "/resources/invoices-ph-industry-compliance-guide.pdf",
		filename: "invoices-ph-industry-compliance-guide.pdf",
	},
	{
		title: "Executive Onboarding & Product Overview",
		description:
			"How invoices.ph works, from onboarding and taxpayer approvals to invoicing, and how to start your onboarding.",
		meta: "12 pages · PDF · 1.6 MB",
		href: "/resources/invoices-ph-executive-onboarding-guide.pdf",
		filename: "invoices-ph-executive-onboarding-guide.pdf",
	},
] as const
