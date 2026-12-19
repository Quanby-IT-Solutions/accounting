type ArticleBlock = string | { heading: string } | { items: string[]; ordered?: boolean }
type ArticleSource = { label: string; url: string; host: string }

export type MarketingArticle = {
	slug: string
	title: string
	category: "BIR e-invoicing" | "Onboarding"
	description: string
	body: ArticleBlock[]
	sources?: ArticleSource[]
	related: string[]
}

function source(label: string, url: string): ArticleSource {
	return { label, url, host: new URL(url).hostname.replace(/^www\./u, "") }
}

const documents = "documents-needed-e-invoicing-onboarding"
const onboarding = "how-invoices-ph-onboarding-works"
const penalties = "e-invoicing-penalties-start-early"
const certification = "pti-vs-eis-certification"
const validInvoice = "what-counts-as-a-valid-e-invoice"
const verified = "after-your-onboarding-is-verified"
const introduction = "what-is-bir-e-invoicing"
const deadline = "who-must-comply-e-invoicing-deadline"
const circular98 = source(
	"RMC No. 98-2026 (full text)",
	"https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2098-2026%20redacted.pdf"
)
const circular110 = source(
	"RMC No. 110-2026 (BDB Law copy)",
	"https://bdblaw.com.ph/images/advisory/226%20-%20BIR%20RMC%20No.%20110-2026.pdf"
)
const regulation26 = source(
	"RR No. 26-2025 digest",
	"https://bir-cdn.bir.gov.ph/BIR/pdf/RR%20No.%2026-2025%20Digest.pdf"
)
const regulation11 = source(
	"RR No. 11-2025",
	"https://bir-cdn.bir.gov.ph/BIR/pdf/RR%20No.%2011-2025.pdf"
)
const regulation8 = source("RR No. 8-2024", "https://bir-cdn.bir.gov.ph/BIR/pdf/RR%208-2024.pdf")
const certificationPortal = source("EIS Certification Portal", "https://eis-cert.bir.gov.ph")
const onboardingLink = "[your application](/onboarding)"
const createAccountLink = "[create an account](/register)"
const certificationLink = "[eis-cert.bir.gov.ph](https://eis-cert.bir.gov.ph)"

export const marketingArticles: readonly MarketingArticle[] = [
	{
		slug: documents,
		title: "Documents you need for onboarding",
		category: "Onboarding",
		description:
			"Important: the BIR has said the rules and documentary requirements for the PTI Electronic Invoice will come in a separate issuance. Until then, invoices.ph asks only for the two documents we need to…",
		body: [
			"**Important:** the BIR has said the rules and documentary requirements for the **PTI Electronic Invoice** will come in a separate issuance. Until then, invoices.ph asks only for the two documents we need to verify your registration. Everything else is optional and helps us prepare.",
			"**Required now**",
			{
				ordered: true,
				items: [
					"**BIR Certificate of Registration (BIR Form 2303):** shows your TIN, RDO and registered tax types. Your PTI is filed with the RDO or Large Taxpayer Office where you are registered.",
					"**Valid government ID of your authorized representative:** the person who will deal with us for this onboarding.",
				],
			},
			"**Optional (commonly requested; not yet confirmed by a BIR checklist)**",
			{
				items: [
					"Invoicing system details and branch list (system name and version, who provides it, which branches use it). A PTI names the approved system and the branches allowed to use it.",
					"CAS/CBA Acknowledgement Certificate or Permit to Use, if your current system is registered",
					"Proof of authority of the representative (Special Power of Attorney, Board Resolution or Secretary's Certificate)",
					"SEC, DTI or CDA registration",
					"Current mayor's or business permit",
					"A letter from your software provider about e-invoicing capability",
					"A sample invoice from your current system (you may cover customer details)",
				],
			},
			"**Upload rules:** PDF, JPG or PNG only, up to 5 MB per file, up to 3 per category and 20 files in total.",
			"**Tip:** even optional documents can speed up review, especially your system details and branch list, because a PTI identifies the approved system and branches.",
		],
		sources: [circular98],
		related: [validInvoice, onboarding, verified],
	},
	{
		slug: onboarding,
		title: "How invoices.ph onboarding works (free)",
		category: "Onboarding",
		description:
			"Create an account before applying. You can save a draft, upload your documents, and track the review after sign-in.",
		body: [
			`Onboarding with invoices.ph is **free**. First ${createAccountLink}, then sign in to open ${onboardingLink}.`,
			{
				ordered: true,
				items: [
					"**Business details:** save your registered name, TIN, RDO, address, contact person, taxpayer size, branch details, and invoicing system.",
					"**Documents:** upload your BIR Form 2303 and your representative's valid ID (required). Add any optional documents you have.",
					"**Review and submit:** check your entries, agree to the privacy notice, and submit.",
				],
			},
			"Sign in to see the status after submitting:",
			{
				items: [
					"**Under review:** our team is checking your application.",
					"**Changes requested:** review the feedback, update your details or documents, and resubmit.",
					"**Approved:** you can open your accounting workspace.",
				],
			},
			"**Who we are:** invoices.ph is operated by Quanby Solutions, Inc. and is your e-invoicing provider. We are one of the first 10 BIR-accredited e-invoicing providers in the Philippines.",
			"**invoices.ph is not the Bureau of Internal Revenue.** The BIR decides on PTI and EIS Certification applications.",
		],
		related: [documents, verified, penalties],
	},
	{
		slug: penalties,
		title: "Penalties and why to start early",
		category: "BIR e-invoicing",
		description:
			"RR No. 11-2025 does not create new penalties. Violations are subject to the penalties in Sections 264 and 264-A of the Tax Code.",
		body: [
			"RR No. 11-2025 does not create new penalties. Violations are subject to the penalties in **Sections 264 and 264-A of the Tax Code**.",
			{
				items: [
					"**Section 264(a):** anyone required to issue invoices who fails or refuses to issue them, issues invoices missing required information, or uses multiple or double invoices can be fined **PHP 1,000 to PHP 50,000** and imprisoned for **2 to 4 years**, for each act or omission, upon conviction.",
					"**Section 264-A:** a taxpayer required to transmit sales data to the BIR's electronic sales reporting system who fails to do so pays, **for each day of violation**, **1/10 of 1% of annual net income** (from the audited financial statements of the second preceding year) or **PHP 10,000**, whichever is higher. If violations go past **180 days** in a taxable year, **permanent closure** is added. This does not apply if the failure is due to force majeure or causes beyond the taxpayer's control. It applies to electronic sales reporting, which is not yet in force.",
					"**Losing your permit:** missing EIS Certification within 6 months of the PTI is a ground for revoking the PTI.",
				],
			},
			"**Why start early**",
			{
				items: [
					"The BIR can take **up to 20 working days** to evaluate a complete PTI application, and the PTI must be issued before your first e-invoice.",
					"The BIR still has to publish the PTI documentary requirements, so expect to gather documents as the rules come out.",
					"If you use a provider, the provider needs its own BIR Electronic Invoicing Solutions Accreditation Certificate (RMC No. 110-2026).",
				],
			},
			"**Possible tax incentive:** taxpayers that issue e-invoices and report sales electronically may claim an additional deduction, once: **100%** of the cost of setting up an electronic sales reporting system for Micro and Small taxpayers, or **50%** for Medium and Large taxpayers. Ask your accountant whether this applies to you.",
			`To begin onboarding, ${createAccountLink}.`,
		],
		sources: [
			circular98,
			circular110,
			regulation11,
			source(
				"NIRC Title X (Sections 264 and 264-A), as amended by TRAIN",
				"https://philippinelawreviewers.com/uncategorized/national-internal-revenue-code-nirc-title-x/"
			),
			source(
				"RR No. 13-2021 digest",
				"https://bir-cdn.bir.gov.ph/local/pdf/RR%2013-2021%20RGA.pdf"
			),
			source(
				"BusinessWorld / P&A Grant Thornton, Dec 7, 2026 (secondary)",
				"https://bworldonline.com/opinion/2026/12/07/799368/closing-the-e-invoicing-readiness-gap-before-the-dec-31-deadline/"
			),
		],
		related: [verified],
	},
	{
		slug: certification,
		title: "Permit to Issue (PTI) vs EIS Certification",
		category: "BIR e-invoicing",
		description: "There are two BIR steps for taxpayers, in this order.",
		body: [
			"There are two BIR steps for taxpayers, in this order.",
			{ heading: "Step 1: Permit to Issue (PTI) Electronic Invoice" },
			{
				items: [
					"**What it is:** the BIR's authority for you to issue electronic invoices through a registered and compliant invoicing system.",
					"**When:** **before** you generate or issue your first e-invoice.",
					"**Where:** file it with the Revenue District Office (RDO) or Large Taxpayer Office where you are registered, with the prescribed documents.",
					"**Processing time:** the BIR evaluates the application within **20 working days** from receipt of complete documents.",
					"**Branches:** the head office and each branch get a PTI with the **same PTI number**, and each copy names its branch. If different branches use different invoicing systems, you need a **separate PTI for each system**.",
					"**Changing systems:** moving to, replacing or adopting another invoicing system needs a new or amended PTI.",
					"**Not the same as a CAS permit:** a CAS Permit to Use or Acknowledgement Certificate lets you use your accounting system, but it does not by itself authorize e-invoicing.",
				],
			},
			{ heading: "Step 2: EIS Certification" },
			{
				items: [
					"**What it is:** online testing, through the BIR's EIS Certification Portal, that checks whether your system can extract, process and transmit sales data to the BIR's technical standards. It has **five mandatory tests**, or **seven** if the system uses an API callback.",
					"**When:** within **6 months from the issuance of your PTI**. If you miss this, the PTI can be revoked.",
					`**Portal:** ${certificationLink}`,
				],
			},
			{ heading: "Not due yet: Permit to Transmit (PTT)" },
			"The PTT is for electronic sales reporting to the BIR. It applies only when the Commissioner notifies or directs taxpayers to comply.",
			"**Documents for the PTI:** RMC No. 98-2026 says the PTI guidelines and documentary requirements will come in a **separate issuance**. As of Dec 8, 2026, I found no published BIR checklist for the PTI application.",
		],
		sources: [
			circular98,
			certificationPortal,
			source(
				"Aureada Law on PTI (secondary)",
				"https://www.aureadalaw.com/post/what-is-a-permit-to-issue-electronic-invoice-pti-a-practical-bir-guide-for-philippine-businesses"
			),
		],
		related: [deadline, validInvoice, documents],
	},
	{
		slug: validInvoice,
		title: "What counts as a valid e-invoice",
		category: "BIR e-invoicing",
		description:
			"Under RMC No. 98-2026, an invoice is an electronic invoice only if it meets all three of these: 1. It is generated by a duly registered, approved or accredited accounting or invoicing system, in a…",
		body: [
			"Under RMC No. 98-2026, an invoice is an **electronic invoice** only if it meets **all three** of these:",
			{
				ordered: true,
				items: [
					"It is **generated by a duly registered, approved or accredited** accounting or invoicing system, in a **structured electronic format**.",
					"It is **sent to the buyer electronically**, for example by email, online viewing, QR code, mobile app or web platform.",
					"The invoice data **can be extracted, processed and sent to the BIR** electronically for sales reporting.",
				],
			},
			"**Not valid e-invoices:**",
			{
				items: [
					"Invoices you type up yourself in **Microsoft Word, Excel, Google Docs, Google Sheets** or similar apps",
					"A **photo or scanned copy** of a paper invoice",
					"Invoices printed from a CAS, CBA, POS or other system and handed over on paper, if the system **cannot** send the invoice to the buyer electronically and report sales data electronically to the BIR",
				],
			},
			"**A PDF or payment receipt alone is not a compliant e-invoice.** The invoice must come from a registered, approved or accredited system and meet the three tests above.",
			"**PDF by email:** RR No. 11-2025 lists a system-generated PDF sent by email as an example of an electronic invoice, as long as its data is structured and can be sent to the BIR. So the file type matters less than the three tests above.",
			"**Printed copies are still allowed.** If your buyer asks for a printed copy, you must give them one. You may also print a copy for reference, for example in walk-in sales where sending it electronically isn't practical, as long as the original was generated electronically and meets the rules.",
			"**Corrections:** an issued e-invoice **cannot be deleted, altered or modified**. To lower an amount, issue a Credit Note/Memo that refers to the original. To raise an amount, issue a new e-invoice.",
			"**System downtime:** if your system is down, issue a BIR-authorized **manual invoice**. Once the system is back, replace each manual invoice with an e-invoice that shows the manual invoice's reference number.",
			"**Format for the BIR:** the BIR's EIS uses **JSON** for sales data. Your system can use another structured format internally, as long as it can convert the data to JSON.",
		],
		sources: [
			circular98,
			regulation11,
			source(
				"Grant Thornton Tax Alert (secondary)",
				"https://www.grantthornton.com.ph/technical-alerts/tax-alert/2026/bir-issues-guidelines-on-electronic-invoicing-retains-31-dec-2026-deadline/"
			),
		],
		related: [certification, documents, onboarding],
	},
	{
		slug: verified,
		title: "What happens after your application is approved",
		category: "Onboarding",
		description:
			"Approval unlocks your accounting workspace. Sign in to check the status and continue setting up e-invoicing.",
		body: [
			`When your application is **Approved**, sign in and open the accounting workspace from ${onboardingLink}.`,
			"Here is how that fits into the BIR process:",
			{
				ordered: true,
				items: [
					"**Choose the system.** You can use an in-house system, commercial software, or an e-invoicing service provider (ESP) like invoices.ph.",
					"**PTI Electronic Invoice.** Before your first e-invoice, you need a PTI from your RDO or Large Taxpayer Office. The BIR evaluates it within 20 working days of complete documents. Under RMC No. 110-2026, an ESP's services include helping with the client's PTI application.",
					"**Issue e-invoices.** Under RMC No. 123-2026, covered taxpayers have until **April 30, 2027** to prepare and comply, and newly covered taxpayers must start issuing compliant e-invoices on **May 1, 2027**. Existing pilot taxpayers must continue complying.",
					`**EIS Certification.** Within 6 months of the PTI, your system must pass EIS Certification at ${
						certificationLink
					}.`,
					"**Electronic sales reporting.** This starts only after the BIR issues separate rules and the Commissioner directs compliance (Permit to Transmit).",
				],
			},
			"**Your responsibility stays with you.** Using a provider does not remove your duty to issue accurate invoices, keep records, file returns and pay the correct taxes. However, a taxpayer is not administratively penalized for a transmission failure caused solely by an accredited ESP, if the taxpayer was reasonably diligent, reported the incident promptly and followed the contingency steps.",
		],
		sources: [circular98, circular110],
		related: [onboarding, penalties],
	},
	{
		slug: introduction,
		title: "What is BIR e-invoicing (EIS)?",
		category: "BIR e-invoicing",
		description:
			"Electronic invoicing (e-invoicing) means issuing invoices electronically, in a structured digital format that computers can read and process without anyone typing the data in again. The BIR calls…",
		body: [
			"Electronic invoicing (e-invoicing) means issuing invoices electronically, in a structured digital format that computers can read and process without anyone typing the data in again. The BIR calls this the electronic invoicing requirement under Section 237 of the Tax Code.",
			"It comes from two laws:",
			{
				items: [
					"**TRAIN Law (RA 10963):** added electronic invoicing and electronic sales reporting to the Tax Code (Sections 237 and 237-A).",
					"**Ease of Paying Taxes (EOPT) Act (RA 11976):** kept these requirements and introduced the Micro, Small, Medium and Large taxpayer classifications.",
				],
			},
			"The BIR put this into rules through RR No. 8-2022, RR No. 11-2025 (as amended by RR No. 26-2025) and RMC No. 98-2026 (Sept 22, 2026).",
			"**Two separate duties.** RMC No. 98-2026 separates two obligations:",
			{
				ordered: true,
				items: [
					"**Issuing electronic invoices** to your customers. Under RMC No. 123-2026, covered taxpayers have until **April 30, 2027** to prepare and comply, and newly covered taxpayers must start issuing e-invoices on **May 1, 2027**.",
					"**Reporting sales electronically to the BIR** (electronic sales reporting through the BIR's Electronic Invoicing/Receipting System, or EIS). This starts only once the BIR issues separate implementing rules.",
				],
			},
			"**Why the BIR is doing it:** to modernize how businesses record transactions and how the BIR uses tax data.",
			`**invoices.ph** is operated by Quanby Solutions, Inc. and is your e-invoicing provider. Onboarding is free at ${
				onboardingLink
			}.`,
		],
		sources: [
			circular98,
			regulation26,
			regulation11,
			{ ...regulation8, label: "RR No. 8-2024 (taxpayer classification)" },
			source(
				"BIR press release, Sept 23, 2026",
				"https://bir-cdn.bir.gov.ph/BIR/pdf/PR101SEP2326.pdf"
			),
		],
		related: [deadline, certification, validInvoice],
	},
	{
		slug: deadline,
		title: "Who must comply and by when",
		category: "BIR e-invoicing",
		description:
			"Covered taxpayers, except Micro taxpayers, have until April 30, 2027 to prepare and comply, and newly covered taxpayers must start issuing electronic invoices on May 1, 2027.",
		body: [
			"Covered taxpayers, **except Micro taxpayers**, have until **April 30, 2027** to prepare and comply. Under **RMC No. 123-2026**, newly covered taxpayers must start issuing electronic invoices on **May 1, 2027**. Existing pilot taxpayers must continue complying; the extension is not a suspension.",
			"**Covered by the April 30, 2027 deadline:**",
			{
				ordered: true,
				items: [
					"Businesses in e-commerce or internet transactions that are **Small, Medium or Large** taxpayers",
					"Taxpayers under the BIR **Large Taxpayers Service (LTS)**",
					"Taxpayers classified as **Large** under the EOPT Act (RA 11976) and RR No. 8-2024",
					"Taxpayers using a **Computerized Accounting System (CAS)**, **Computerized Books of Accounts (CBA)** with accounting records (with electronic invoicing), or **other invoicing software**",
				],
			},
			"**Taxpayer size** is based on gross sales for the taxable year: Micro is below PHP 3 million, Small is PHP 3 million to below PHP 20 million, Medium is PHP 20 million to below PHP 1 billion, and Large is PHP 1 billion and above.",
			"**Micro taxpayers are exempt** from mandatory e-invoicing. They may still issue e-invoices voluntarily. If they don't, they issue registered manual invoices.",
			"**Later rollout (no date yet):** exporters of goods and services, registered business enterprises with tax incentives, and taxpayers using a POS system will be required only once the BIR has its system in place and issues separate regulations. **Exception:** if one of these businesses also falls in one of the four groups above (for example, it uses a CAS), the April 30, 2027 deadline applies to it.",
			"**Steps for covered taxpayers:**",
			{
				ordered: true,
				items: [
					"**Choose a compliant system** or an accredited e-invoicing service provider (ESP).",
					"**Secure a Permit to Issue (PTI)** Electronic Invoice for your system and branches.",
					"**Issue and keep compliant digital e-invoices.** Keep them for 5 years and give a printed copy if the buyer asks. A PDF or payment receipt alone is not a compliant e-invoice, and an issued invoice must never be overwritten.",
					"**Complete BIR EIS Certification** within 6 months after the PTI is issued.",
					"**Get a Permit to Transmit (PTT)** for electronic sales reporting when the BIR directs you to.",
				],
			},
			"**Withholding tax on invoices:** where creditable withholding tax applies, it must be shown separately from the full sale (RMC No. 112-2026 and RR No. 6-2026). Covered systems must be updated by April 30, 2027. Other cash register, POS and invoicing systems that are not subject to the mandate have a separate update deadline of March 31, 2027, subject to later BIR rules.",
			"**Branches:** if your business has registered branches, the requirement applies to the business as a whole. The head office and **all** branches must issue e-invoices.",
			"**If your size changes:** moving to a lower category does not remove the requirement. Moving to a higher category gives you at least 6 months from reclassification to comply.",
			"**Voluntary adoption:** businesses not required to comply may still switch to e-invoices, as long as they get a Permit to Issue (PTI) Electronic Invoice from their RDO.",
			"**By industry:** see the [Resource Guide: electronic invoicing by industry](/resources) for coverage, the core requirements and what each industry must invoice.",
		],
		sources: [
			circular98,
			regulation26,
			regulation11,
			regulation8,
			source(
				"V&A Law, Nov 17, 2026 (secondary)",
				"https://thefirmva.com/bir-mandates-electronic-invoicing-for-covered-taxpayers/"
			),
		],
		related: [introduction, certification, validInvoice],
	},
]

export function findMarketingArticle(slug: string) {
	return marketingArticles.find(article => article.slug === slug)
}

export const helpCenterArticles = [
	introduction,
	deadline,
	certification,
	validInvoice,
	documents,
	onboarding,
	verified,
	penalties,
].flatMap(slug => marketingArticles.filter(article => article.slug === slug))

export const articleAudiences = [
	{ label: "All audiences", value: "all" },
	{ label: "Clients", value: "clients" },
	{ label: "Partners", value: "notaries" },
	{ label: "Businesses", value: "business" },
] as const

export function searchMarketingArticles(query = "", audience = "all") {
	if (audience === "notaries" || audience === "business") return []

	const terms = query.toLowerCase().trim().split(/\s+/u).filter(Boolean)
	return marketingArticles.filter(article => {
		const body = article.body.flatMap(block => {
			if (typeof block === "string") return [block]
			if ("heading" in block) return [block.heading]
			return block.items
		})
		const index = [article.title, article.category, article.description, ...body]
			.join(" ")
			.toLowerCase()
		return terms.every(term => index.includes(term))
	})
}
