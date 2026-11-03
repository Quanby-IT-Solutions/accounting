"use client"

import { useId, useRef, useState } from "react"
import Link from "next/link"

import styles from "./accounting-sections.module.css"
import { AccountingSolutions } from "./accounting-solutions"
import { HeroWorkspace } from "./hero-workspace"

const capabilities = [
	{
		kind: "invoice",
		title: "Invoices & payments",
		description: "Keep sales, purchases, collections, and supplier payments together.",
	},
	{
		kind: "books",
		title: "Connected books",
		description: "Follow transactions through journals and the general ledger.",
	},
	{
		kind: "reports",
		title: "Reports for review",
		description: "Prepare financial statements and supported BIR forms.",
	},
	{
		kind: "team",
		title: "A shared workspace",
		description: "Give your team access to the company records they need.",
	},
] as const

const resourceTabs = [
	{ id: "overview", label: "Overview" },
	{ id: "invoicing", label: "Invoicing" },
	{ id: "getting-started", label: "Getting started" },
	{ id: "reports", label: "Reports" },
] as const

type ResourceTab = (typeof resourceTabs)[number]["id"]

const categories = ["General", "Invoicing", "Books & reports", "Team access"] as const
type Category = (typeof categories)[number]

const faqs: Array<{ category: Category; question: string; answer: string }> = [
	{
		category: "General",
		question: "What is Quanby Computerized Accounting System?",
		answer:
			"A web workspace for Philippine businesses to manage sales and purchase records, payments, books of accounts, financial reporting, and supported BIR form preparation.",
	},
	{
		category: "General",
		question: "Who is the platform for?",
		answer:
			"Business owners, accountants, bookkeepers, and finance teams who want company accounting records and reporting in one connected workspace.",
	},
	{
		category: "General",
		question: "How do I get started?",
		answer:
			"Create an account, then set up your company details, chart of accounts, opening balances, and tax settings. The Quanby team can help you discuss the setup your business needs.",
	},
	{
		category: "General",
		question: "Can I see how the workspace works first?",
		answer:
			"Explore the interactive preview above to see the layout of an overview, books, and reports. Its figures are illustrative. Contact inquiries@quanbyit.com for a conversation about your own workflow.",
	},
	{
		category: "Invoicing",
		question: "Can I manage sales and supplier invoices?",
		answer:
			"Yes. The workspace includes sales invoices and purchase invoices with line items, tax details, and supporting references. Review each record’s posting status as you work.",
	},
	{
		category: "Invoicing",
		question: "Can I track customer collections and supplier payments?",
		answer:
			"Record customer payments and AP voucher payments, then review the related invoice balances and payment records in the company workspace.",
	},
	{
		category: "Invoicing",
		question: "Can I prepare an invoice for printing?",
		answer:
			"Use the invoice document output and supported print options. The example on this page demonstrates the shared invoice document renderer using sample company details.",
	},
	{
		category: "Books & reports",
		question: "Which books of accounts are available?",
		answer:
			"Review the sales, purchases, cash receipts, and cash disbursement journals, along with the general journal and general ledger.",
	},
	{
		category: "Books & reports",
		question: "Which financial reports can I prepare?",
		answer:
			"The workspace includes a trial balance and financial statements, including income statements, balance sheets, and cash flow statements. Supported reports provide print or export options.",
	},
	{
		category: "Books & reports",
		question: "Does exporting a BIR form submit it to BIR?",
		answer:
			"Preparing or exporting a supported form creates an output for review. Filing and receiving an official acknowledgement are separate steps handled by the responsible user.",
	},
	{
		category: "Books & reports",
		question: "Do saved report runs change when source records change?",
		answer:
			"Saved report runs retain their generated result. Generate a new run when you need a report that reflects updated source records.",
	},
	{
		category: "Team access",
		question: "Can my team work in the same company?",
		answer:
			"Team members use their own accounts with assigned company access and permissions. Their permissions determine the pages and actions available to them.",
	},
	{
		category: "Team access",
		question: "Can I review recorded activity?",
		answer:
			"The audit trail provides recorded activity with available actor, time, and source details, giving your team context for the changes made in the workspace.",
	},
	{
		category: "Team access",
		question: "Who can help with onboarding?",
		answer:
			"Email inquiries@quanbyit.com to discuss company setup, team access, and the accounting workflow you would like to bring into the platform.",
	},
]

const steps = [
	{
		title: "Set up your company.",
		description: "Add company details, configure accounts and taxes, and assign team access.",
	},
	{
		title: "Build your records.",
		description:
			"Create invoices, record payments, and review the posting status of your transactions.",
	},
	{
		title: "Review the whole picture.",
		description:
			"Work through your books, prepare reports, and export supported outputs for review.",
	},
]

const paths = [
	{
		kind: "company",
		title: "I run a business",
		description:
			"Bring your invoices, payments, and company records into one accounting workspace.",
		label: "Explore for businesses",
		href: "#for-business",
	},
	{
		kind: "books",
		title: "I’m an accountant or bookkeeper",
		description: "Follow the source behind each entry and keep period-end review in context.",
		label: "Explore for accountants",
		href: "#for-accountants",
	},
	{
		kind: "team",
		title: "I work with a finance team",
		description: "Connect day-to-day record keeping with the people responsible for review.",
		label: "Find your way to work",
		href: "#ways-to-work",
	},
] as const

function Arrow() {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.6"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<path d="M6 18 18 6M6 6h12v12" />
		</svg>
	)
}

function ModuleIcon({ kind }: { kind: "invoice" | "books" | "reports" | "team" | "company" }) {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			{kind === "invoice" ? <path d="M6 3h8l4 4v14H6V3Zm8 0v5h4M9 12h6M9 16h4" /> : null}
			{kind === "books" ? (
				<path d="M12 5c-3-2-7-2-10 0v15c3-2 7-2 10 0 3-2 7-2 10 0V5c-3-2-7-2-10 0Zm0 0v15M5 9h3M16 9h3" />
			) : null}
			{kind === "reports" ? <path d="M4 3v18h17M8 16v-5M13 16V7M18 16v-8" /> : null}
			{kind === "team" ? (
				<>
					<circle cx="9" cy="7" r="3" />
					<path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6M17 13a5 5 0 0 1 4 5v3" />
				</>
			) : null}
			{kind === "company" ? (
				<path d="M4 21V3h16v18M2 21h20M8 7h2M14 7h2M8 11h2M14 11h2M10 21v-6h4v6" />
			) : null}
		</svg>
	)
}

function ResourceContent({ active }: { active: ResourceTab }) {
	if (active === "overview") return <HeroWorkspace />
	if (active === "invoicing")
		return (
			<div className={styles.resourceContent}>
				<div className={styles.resourceCopy}>
					<p className={styles.eyebrow}>From the first transaction</p>
					<h3>
						Every invoice.
						<br />
						<span>In the picture.</span>
					</h3>
					<p>
						Keep line items, tax details, and payment references with the record. Follow what has
						been paid and what still needs attention.
					</p>
					<a href="#invoice" className={styles.button}>
						Explore invoice documents <Arrow />
					</a>
				</div>
				<div className={styles.invoiceDemo} aria-label="Illustrative invoice workflow">
					<div className={styles.demoTop}>
						<span>Sample company</span>
						<span>Illustrative workflow</span>
					</div>
					<div className={styles.demoDocument}>
						<ModuleIcon kind="invoice" />
						<p>Sales invoice</p>
						<strong>DEMO-2026-003</strong>
						<div>
							<span>Invoice total</span>
							<b>₱35,840.00</b>
						</div>
					</div>
					<ol>
						<li>
							<span>01</span> Create the invoice
						</li>
						<li>
							<span>02</span> Record the collection
						</li>
						<li>
							<span>03</span> Review the source reference
						</li>
					</ol>
				</div>
			</div>
		)
	if (active === "getting-started")
		return (
			<div className={styles.resourceContent}>
				<div className={styles.resourceCopy}>
					<p className={styles.eyebrow}>Make room for better records</p>
					<h3>
						Your company.
						<br />
						<span>Your workspace.</span>
					</h3>
					<p>
						Start with the details that make your accounting yours. Then bring your transactions and
						team into the same flow.
					</p>
					<Link href="/register" className={styles.button}>
						Create an account <Arrow />
					</Link>
				</div>
				<div className={styles.setupList}>
					{steps.map((step, index) => (
						<div key={step.title}>
							<span>0{index + 1}</span>
							<div>
								<h4>{step.title}</h4>
								<p>{step.description}</p>
							</div>
						</div>
					))}
					<a href="mailto:inquiries@quanbyit.com" className={styles.textLink}>
						Talk to Quanby about onboarding <Arrow />
					</a>
				</div>
			</div>
		)
	return (
		<div className={styles.resourceContent}>
			<div className={styles.resourceCopy}>
				<p className={styles.eyebrow}>Bring your work into focus</p>
				<h3>
					From records.
					<br />
					<span>To review.</span>
				</h3>
				<p>
					Work through your books and prepare financial reports with the context of your company
					records. Print or export supported outputs.
				</p>
				<a href="#features" className={styles.button}>
					See supported records <Arrow />
				</a>
			</div>
			<div className={styles.reportList}>
				<p>YOUR REPORTING WORKSPACE</p>
				{[
					"Trial balance",
					"Income statement",
					"Balance sheet",
					"Cash flow statement",
					"Supported BIR forms",
				].map((report, index) => (
					<div key={report}>
						<span>0{index + 1}</span>
						<strong>{report}</strong>
						<ModuleIcon kind="reports" />
					</div>
				))}
				<small>Prepare outputs for review. Filing is a separate step.</small>
			</div>
		</div>
	)
}

export function AccountingSections() {
	const [activeResource, setActiveResource] = useState<ResourceTab>("overview")
	const [category, setCategory] = useState<Category>("General")
	const [query, setQuery] = useState("")
	const resourceId = useId()
	const searchId = useId()
	const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
	const normalizedQuery = query.trim().toLowerCase()
	const filteredFaqs = faqs.filter(
		faq =>
			faq.category === category &&
			`${faq.question} ${faq.answer}`.toLowerCase().includes(normalizedQuery)
	)

	return (
		<>
			<section
				id="overview"
				className={`${styles.section} ${styles.overviewSection}`}
				aria-labelledby="accounting-overview-title"
			>
				<div className={styles.container}>
					<div className={styles.overviewHeading} data-landing-reveal="">
						<div>
							<p className={styles.eyebrow}>
								<span className={styles.statusDot} /> Connected by design
							</p>
							<h2 id="accounting-overview-title">
								Your accounting,
								<br />
								<span>in one place.</span>
							</h2>
						</div>
						<p>
							From an invoice to a financial statement, keep the work moving through one connected
							company workspace.
						</p>
					</div>
					<div className={styles.capabilityStrip}>
						{capabilities.map((capability, index) => (
							<article key={capability.title}>
								<div>
									<ModuleIcon kind={capability.kind} />
									<span>0{index + 1}</span>
								</div>
								<h3>{capability.title}</h3>
								<p>{capability.description}</p>
							</article>
						))}
					</div>
				</div>
			</section>

			<section
				id="resources"
				className={`${styles.section} ${styles.resourceSection}`}
				aria-labelledby="accounting-resources-title"
			>
				<div className={styles.container}>
					<div className={styles.centerHeading} data-landing-reveal="">
						<p className={styles.eyebrow}>Meet your accounting workspace</p>
						<h2 id="accounting-resources-title">
							A clearer way
							<br />
							<span>to work.</span>
						</h2>
						<p>Take a look around. See how your records, books, and reporting can come together.</p>
					</div>
					<div
						className={styles.resourceTabs}
						role="tablist"
						aria-label="Explore the accounting platform"
					>
						{resourceTabs.map((tab, index) => (
							<button
								key={tab.id}
								type="button"
								role="tab"
								id={`${resourceId}-${tab.id}-tab`}
								aria-controls={`${resourceId}-panel`}
								aria-selected={activeResource === tab.id}
								tabIndex={activeResource === tab.id ? 0 : -1}
								ref={element => {
									tabRefs.current[index] = element
								}}
								onClick={() => setActiveResource(tab.id)}
								onKeyDown={event => {
									let next: number | undefined
									if (event.key === "ArrowRight") next = (index + 1) % resourceTabs.length
									if (event.key === "ArrowLeft")
										next = (index - 1 + resourceTabs.length) % resourceTabs.length
									if (event.key === "Home") next = 0
									if (event.key === "End") next = resourceTabs.length - 1
									if (next !== undefined) {
										event.preventDefault()
										setActiveResource(resourceTabs[next]!.id)
										tabRefs.current[next]?.focus()
									}
								}}
							>
								{tab.label}
							</button>
						))}
					</div>
					<div
						id={`${resourceId}-panel`}
						role="tabpanel"
						aria-labelledby={`${resourceId}-${activeResource}-tab`}
						tabIndex={0}
						className={styles.resourcePanel}
					>
						<ResourceContent active={activeResource} />
					</div>
				</div>
			</section>

			<section
				id="how-it-works"
				className={`${styles.section} ${styles.stepsSection}`}
				aria-labelledby="accounting-process-title"
			>
				<span id="workflow" className={styles.anchorAlias} aria-hidden="true" />
				<div className={styles.container}>
					<div className={styles.stepsHeading} data-landing-reveal="">
						<p className={styles.eyebrow}>A practical place to begin</p>
						<h2 id="accounting-process-title">How it works.</h2>
					</div>
					<ol className={styles.steps}>
						{steps.map((step, index) => (
							<li key={step.title}>
								<span>0{index + 1}</span>
								<h3>{step.title}</h3>
								<p>{step.description}</p>
							</li>
						))}
					</ol>
				</div>
			</section>

			<section
				id="faqs"
				className={`${styles.section} ${styles.faqSection}`}
				aria-labelledby="accounting-faq-title"
			>
				<div className={styles.container}>
					<div className={styles.centerHeading} data-landing-reveal="">
						<p className={styles.eyebrow}>Questions, answered</p>
						<h2 id="accounting-faq-title">Before you begin.</h2>
						<p>A little more about the platform, your records, and getting your team started.</p>
					</div>
					<div className={styles.faqControls}>
						<label htmlFor={searchId}>Search FAQs</label>
						<div className={styles.searchField}>
							<svg
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.5"
								aria-hidden="true"
							>
								<circle cx="10.5" cy="10.5" r="6.5" />
								<path d="m16 16 5 5" />
							</svg>
							<input
								id={searchId}
								type="search"
								value={query}
								onChange={event => setQuery(event.target.value)}
								placeholder="Search questions…"
							/>
						</div>
						<div
							className={styles.categories}
							role="group"
							aria-label="Filter frequently asked questions"
						>
							{categories.map(item => (
								<button
									key={item}
									type="button"
									aria-pressed={category === item}
									onClick={() => setCategory(item)}
								>
									{item}
								</button>
							))}
						</div>
					</div>
					<div className={styles.faqStatus}>
						<p role="status">
							{filteredFaqs.length} {filteredFaqs.length === 1 ? "answer" : "answers"} in {category}
						</p>
						{query ? (
							<button type="button" onClick={() => setQuery("")}>
								Clear search
							</button>
						) : null}
					</div>
					<div className={styles.faqList}>
						{filteredFaqs.length ? (
							filteredFaqs.map(faq => (
								<details key={faq.question} className={styles.faqItem}>
									<summary>
										<span>{faq.question}</span>
										<span className={styles.faqPlus} aria-hidden="true" />
									</summary>
									<p>{faq.answer}</p>
								</details>
							))
						) : (
							<div className={styles.emptySearch}>
								<h3>No matching questions.</h3>
								<p>Try a shorter search or choose another category.</p>
							</div>
						)}
					</div>
					<div className={styles.faqContact}>
						<p>Still have questions? Let’s talk about your accounting workflow.</p>
						<a href="mailto:inquiries@quanbyit.com" className={styles.textLink}>
							Ask the Quanby team <Arrow />
						</a>
					</div>
				</div>
			</section>

			<section
				id="solutions"
				className={`${styles.section} ${styles.pathsSection}`}
				aria-labelledby="accounting-paths-title"
			>
				<div className={styles.container}>
					<div className={styles.centerHeading} data-landing-reveal="">
						<p className={styles.eyebrow}>Built around your work</p>
						<h2 id="accounting-paths-title">
							How can Quanby
							<br />
							<span>help you?</span>
						</h2>
						<p>Choose your path. Find a more connected way forward.</p>
					</div>
					<div className={styles.paths}>
						{paths.map((path, index) => (
							<article key={path.title}>
								<div className={styles.pathTop}>
									<span className={styles.pathIcon}>
										<ModuleIcon kind={path.kind} />
									</span>
									<span>0{index + 1}</span>
								</div>
								<h3>{path.title}</h3>
								<p>{path.description}</p>
								<a href={path.href}>
									{path.label}
									<Arrow />
								</a>
							</article>
						))}
					</div>
				</div>
			</section>
			<AccountingSolutions />
		</>
	)
}
