"use client"

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import Link from "next/link"

import styles from "./accounting-sections.module.css"

type IconName =
	| "document"
	| "books"
	| "people"
	| "chart"
	| "check"
	| "settings"
	| "wallet"
	| "arrow"
	| "search"

const iconPaths: Record<IconName, ReactNode> = {
	document: (
		<>
			<path d="M7 3h7l4 4v14H6V3h1Z" />
			<path d="M14 3v5h4M9 12h6M9 16h6" />
		</>
	),
	books: (
		<>
			<path d="M4 4h6v16H4zM14 4h6v16h-6zM7 8v5M17 8v5" />
			<path d="M4 17h6M14 17h6" />
		</>
	),
	people: (
		<>
			<circle cx="9" cy="8" r="3" />
			<path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6M18 15a5 5 0 0 1 3 5" />
		</>
	),
	chart: (
		<>
			<path d="M4 3v17h17M8 15v-4M13 15V7M18 15v-7" />
		</>
	),
	check: (
		<>
			<path d="m5 12 4 4L19 6" />
		</>
	),
	settings: (
		<>
			<path d="M4 7h16M4 17h16" />
			<circle cx="9" cy="7" r="3" />
			<circle cx="15" cy="17" r="3" />
		</>
	),
	wallet: (
		<>
			<rect x="3" y="5" width="18" height="15" rx="3" />
			<path d="M3 8h18M16 12h5v5h-5a2.5 2.5 0 0 1 0-5Z" />
			<path d="M6 5V3h12" />
		</>
	),
	arrow: (
		<>
			<path d="M4 12h16m-6-6 6 6-6 6" />
		</>
	),
	search: (
		<>
			<circle cx="10.5" cy="10.5" r="6.5" />
			<path d="m16 16 5 5" />
		</>
	),
}

function Icon({ name, className }: { name: IconName; className?: string }) {
	return (
		<svg
			className={className}
			width="24"
			height="24"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.6"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			{iconPaths[name]}
		</svg>
	)
}

const workflows = [
	{
		label: "Sales & collections",
		shortLabel: "Sales",
		title: "From invoice to collection.",
		intro: "Keep the customer, the invoice and the payment in the same accounting story.",
		stages: [
			{
				label: "SOURCE",
				title: "Sales invoice",
				detail: "Customer details, invoice lines and tax treatment.",
			},
			{
				label: "POSTING",
				title: "Accounting entry",
				detail: "Review the transaction and its journal and sales-book references.",
			},
			{
				label: "SETTLEMENT",
				title: "Customer collection",
				detail: "Record the payment and follow the remaining invoice balance.",
			},
			{
				label: "OUTPUT",
				title: "Books & reports",
				detail: "Return to the source details while reviewing the accounting result.",
			},
		],
		note: "Invoice posting and collection have separate statuses. Keep both in view.",
	},
	{
		label: "Purchases & payments",
		shortLabel: "Purchases",
		title: "Know what is due. Follow what is paid.",
		intro: "Bring supplier documents, payables and disbursements into a connected workflow.",
		stages: [
			{
				label: "SOURCE",
				title: "Supplier invoice",
				detail: "Supplier information, line details and attachment references.",
			},
			{
				label: "POSTING",
				title: "Purchase record",
				detail: "Review the saved invoice, posting status and purchase-book entry.",
			},
			{
				label: "SETTLEMENT",
				title: "AP voucher payment",
				detail: "Follow the voucher, payment record and updated invoice balance.",
			},
			{
				label: "OUTPUT",
				title: "Disbursement record",
				detail: "Review the payment alongside its available accounting references.",
			},
		],
		note: "A saved invoice and a completed posting or payment are distinct workflow steps.",
	},
	{
		label: "Books & reporting",
		shortLabel: "Books",
		title: "Keep the evidence behind the numbers.",
		intro:
			"Move through journals, ledgers and report preparation with the supporting records close by.",
		stages: [
			{
				label: "SOURCE",
				title: "Transaction details",
				detail: "Review the document, payment and available source references.",
			},
			{
				label: "REVIEW",
				title: "Journals & ledger",
				detail: "Work through book records and posted accounting entries.",
			},
			{
				label: "PREPARE",
				title: "Report run",
				detail: "Select the company, period and filters for the result you need.",
			},
			{
				label: "OUTPUT",
				title: "Reviewed report",
				detail: "Review saved results and use the supported print or download options.",
			},
		],
		note: "Saved report runs retain their generated result. Generate a new run when sources change.",
	},
	{
		label: "Company & team",
		shortLabel: "Team",
		title: "Give the work a shared context.",
		intro: "Set up the company workspace and keep team access and recorded activity in context.",
		stages: [
			{
				label: "SETUP",
				title: "Company records",
				detail: "Maintain accounts, tax settings, parties and document series.",
			},
			{
				label: "ACCESS",
				title: "Assigned workspace",
				detail: "Sign in with the company access and permissions assigned to your account.",
			},
			{
				label: "ACTIVITY",
				title: "Daily accounting",
				detail: "Record and review transactions through their supported workflows.",
			},
			{
				label: "REVIEW",
				title: "Audit context",
				detail: "Inspect recorded events with available actor, time and source details.",
			},
		],
		note: "The pages and actions a team member can use depend on their assigned access.",
	},
]

const modules = [
	{
		name: "Source documents",
		icon: "document" as const,
		category: "RECORD",
		detail: "Sales, supplier invoices and transaction adjustments.",
	},
	{
		name: "Payments",
		icon: "wallet" as const,
		category: "SETTLE",
		detail: "Collections, AP vouchers and disbursements.",
	},
	{
		name: "Dashboard",
		icon: "chart" as const,
		category: "OVERVIEW",
		detail: "Company activity, with a place to begin the day.",
	},
	{
		name: "Accounting setup",
		icon: "settings" as const,
		category: "CONFIGURE",
		detail: "Accounts, taxes, parties and document series.",
	},
	{
		name: "Financial reports",
		icon: "chart" as const,
		category: "REPORT",
		detail: "Trial balance, financial statements and saved report runs.",
		wide: true,
	},
	{
		name: "BIR reports",
		icon: "check" as const,
		category: "PREPARE",
		detail: "Supported tax, beneficiary and transaction reports.",
	},
	{
		name: "BIR forms",
		icon: "document" as const,
		category: "REVIEW",
		detail: "Taxpayer details and supported form preparation.",
	},
]

const process = [
	{
		title: "Set the context",
		label: "COMPANY & PERIOD",
		detail: "Select the workspace and review the accounting setup your records will use.",
	},
	{
		title: "Capture the source",
		label: "DOCUMENT & DETAILS",
		detail: "Enter the customer or supplier, line items, tax treatment and references.",
	},
	{
		title: "Complete the workflow",
		label: "REVIEW & POST",
		detail: "Review the saved status, posting result and any related payment records.",
	},
	{
		title: "Read the result",
		label: "BOOKS & REPORTS",
		detail: "Review the accounting records, prepare reports and export supported outputs.",
	},
]

const faqCategories = ["General", "Transactions", "Reports", "Access"] as const
type FaqCategory = (typeof faqCategories)[number]
const faqs: { category: FaqCategory; question: string; answer: string }[] = [
	{
		category: "General",
		question: "What is QAccounting?",
		answer:
			"QAccounting powered by Quanby Solutions Inc brings accounting source documents, payments, books of accounts, financial reports and supported BIR report and form preparation into one web workspace.",
	},
	{
		category: "General",
		question: "Who is it designed for?",
		answer:
			"Business owners, accountants, bookkeepers and finance teams who want their daily transaction records and accounting review in the same place.",
	},
	{
		category: "General",
		question: "How do I get started?",
		answer:
			"Create an account or sign in to your existing account. Contact inquiries@quanbyit.com to discuss company setup and onboarding with the Quanby team.",
	},
	{
		category: "General",
		question: "Can I use it in a browser?",
		answer:
			"Yes. QAccounting is a web application. A desktop browser gives you more room to work with detailed records, accounting tables and reports.",
	},
	{
		category: "Transactions",
		question: "Which transactions can I record?",
		answer:
			"The workspace includes sales invoices, supplier invoices, customer collections and AP voucher payments, along with supported discounts, voids, refunds and adjustment workflows.",
	},
	{
		category: "Transactions",
		question: "Does saving a draft post it to the ledger?",
		answer:
			"No. Saving a draft and posting an accounting entry have separate states. Complete the applicable workflow and confirm the saved transaction and available journal references.",
	},
	{
		category: "Transactions",
		question: "What happens if my connection is interrupted?",
		answer:
			"The supported offline workflow can retain permitted read snapshots and queue new sales drafts in the browser. Synchronization, final posting and payments require an online session. Check the saved record and online status before continuing.",
	},
	{
		category: "Transactions",
		question: "Can I go back to the source record?",
		answer:
			"Source documents, payments and book records retain available document and journal references so you can review the related records in context.",
	},
	{
		category: "Reports",
		question: "What reports are available?",
		answer:
			"QAccounting includes journals, the general ledger, trial balance, financial statements and supported BIR reports. Output options depend on the selected report and its status.",
	},
	{
		category: "Reports",
		question: "Can I export or print a report?",
		answer:
			"Supported report screens provide download or print options. Review the company, period, filters and result, then use the output options available for that report.",
	},
	{
		category: "Reports",
		question: "Does preparing a BIR form submit it to BIR?",
		answer:
			"No. Preparing or exporting a supported form does not itself submit it to BIR. Filing and the official acknowledgement are handled separately by the responsible user.",
	},
	{
		category: "Reports",
		question: "Does a saved report update when the source changes?",
		answer:
			"Saved report runs retain the result generated at that time. Generate a new run when source records change, and check the company, period and filters on the result you select.",
	},
	{
		category: "Access",
		question: "How does my team sign in?",
		answer:
			"Team members sign in with their own accounts. Available pages and actions depend on their assigned company access and permissions.",
	},
	{
		category: "Access",
		question: "Can I review recorded activity?",
		answer:
			"The accounting audit trail provides recorded events with available actor, time and source context. Use its filters to review the activity relevant to your work.",
	},
	{
		category: "Access",
		question: "Who can help with onboarding?",
		answer:
			"Contact inquiries@quanbyit.com to discuss your accounting workflow, company setup and onboarding needs with Quanby Solutions Inc.",
	},
]

function Chapter({ number, title }: { number: string; title: string }) {
	return (
		<div className={styles.chapter}>
			<span>{number}</span>
			<strong>{title}</strong>
			<i aria-hidden="true" />
		</div>
	)
}

export function AccountingSections() {
	const [activeWorkflow, setActiveWorkflow] = useState(0)
	const [category, setCategory] = useState<FaqCategory>("General")
	const [query, setQuery] = useState("")
	const workflowRefs = useRef<(HTMLButtonElement | null)[]>([])
	const selectedWorkflow = workflows[activeWorkflow]!
	const normalizedQuery = query.trim().toLowerCase()
	const matchingFaqs = faqs.filter(
		faq =>
			faq.category === category &&
			(!normalizedQuery || `${faq.question} ${faq.answer}`.toLowerCase().includes(normalizedQuery))
	)

	function navigateWorkflows(event: KeyboardEvent<HTMLButtonElement>, index: number) {
		let nextIndex = index
		if (event.key === "ArrowDown" || event.key === "ArrowRight")
			nextIndex = (index + 1) % workflows.length
		else if (event.key === "ArrowUp" || event.key === "ArrowLeft")
			nextIndex = (index - 1 + workflows.length) % workflows.length
		else if (event.key === "Home") nextIndex = 0
		else if (event.key === "End") nextIndex = workflows.length - 1
		else return
		event.preventDefault()
		setActiveWorkflow(nextIndex)
		workflowRefs.current[nextIndex]?.focus()
	}

	return (
		<>
			<section
				id="overview"
				className={`${styles.section} ${styles.overview}`}
				aria-labelledby="accounting-overview-title"
			>
				<div className={styles.container}>
					<Chapter number="01" title="THE CONNECTED WORKSPACE" />
					<div className={styles.overviewGrid}>
						<div className={styles.overviewIntro}>
							<h2 id="accounting-overview-title">
								Follow the record.
								<br />
								<em>Know the next step.</em>
							</h2>
							<p>
								Accounting makes more sense when the details stay connected. Choose a workflow and
								see where the record goes.
							</p>
							<div
								className={styles.workflowSelector}
								role="tablist"
								aria-orientation="vertical"
								aria-label="Accounting workflows"
							>
								{workflows.map((workflow, index) => (
									<button
										key={workflow.shortLabel}
										ref={element => {
											workflowRefs.current[index] = element
										}}
										id={`accounting-workflow-${index}`}
										type="button"
										role="tab"
										aria-selected={activeWorkflow === index}
										aria-controls="accounting-workflow-panel"
										tabIndex={activeWorkflow === index ? 0 : -1}
										onClick={() => setActiveWorkflow(index)}
										onKeyDown={event => navigateWorkflows(event, index)}
									>
										<span className={styles.selectorIndex}>
											{String(index + 1).padStart(2, "0")}
										</span>
										<span>{workflow.label}</span>
										<Icon name="arrow" />
									</button>
								))}
							</div>
						</div>
						<div
							id="accounting-workflow-panel"
							className={styles.workflowPanel}
							role="tabpanel"
							aria-labelledby={`accounting-workflow-${activeWorkflow}`}
							tabIndex={0}
						>
							<div className={styles.panelMeta}>
								<span>WORKFLOW / {String(activeWorkflow + 1).padStart(2, "0")}</span>
								<span>QACCOUNTING</span>
							</div>
							<h3>{selectedWorkflow.title}</h3>
							<p className={styles.panelIntro}>{selectedWorkflow.intro}</p>
							<ol className={styles.sourceFlow}>
								{selectedWorkflow.stages.map((stage, index) => (
									<li key={stage.title}>
										<span className={styles.flowNumber}>{String(index + 1).padStart(2, "0")}</span>
										<div>
											<span className={styles.flowLabel}>{stage.label}</span>
											<h4>{stage.title}</h4>
											<p>{stage.detail}</p>
										</div>
										<Icon name={index === selectedWorkflow.stages.length - 1 ? "check" : "arrow"} />
									</li>
								))}
							</ol>
							<div className={styles.panelFoot}>
								<p>{selectedWorkflow.note}</p>
								<Link href="/login">
									Open workspace <Icon name="arrow" />
								</Link>
							</div>
						</div>
					</div>
				</div>
			</section>

			<section
				id="features"
				className={`${styles.section} ${styles.features}`}
				aria-labelledby="accounting-features-title"
			>
				<div className={styles.container}>
					<Chapter number="02" title="THE ACCOUNTING DESK" />
					<div className={styles.sectionHeading}>
						<h2 id="accounting-features-title">
							Everything has
							<br />
							<em>its place.</em>
						</h2>
						<p>Work from the source documents. Keep the books close. Find the report you need.</p>
					</div>
					<div className={styles.moduleMatrix}>
						<Link href="/login" className={styles.booksModule} aria-label="Open Books of accounts">
							<div className={styles.bookMeta}>
								<span>CORE WORKSPACE / 01</span>
								<Icon name="books" />
							</div>
							<h3>
								Books that hold
								<br />
								the whole story.
							</h3>
							<p>
								Review the journals and general ledger with the source context behind your
								accounting records.
							</p>
							<ul>
								<li>
									<span>01</span>Sales Book Journal
								</li>
								<li>
									<span>02</span>Cash Receipts Journal
								</li>
								<li>
									<span>03</span>Purchases Book Journal
								</li>
								<li>
									<span>04</span>Cash Disbursements Journal
								</li>
							</ul>
							<span className={styles.booksAction}>
								Explore books of accounts <Icon name="arrow" />
							</span>
						</Link>
						{modules.map((module, index) => (
							<Link
								href="/login"
								key={module.name}
								className={`${styles.moduleCell} ${module.wide ? styles.wideModule : ""}`}
							>
								<div className={styles.cellMeta}>
									<span>
										{String(index + 2).padStart(2, "0")} / {module.category}
									</span>
									<Icon name={module.icon} />
								</div>
								<div>
									<h3>{module.name}</h3>
									<p>{module.detail}</p>
								</div>
								<span className={styles.cellAction}>
									Open workspace <Icon name="arrow" />
								</span>
							</Link>
						))}
					</div>
				</div>
			</section>

			<section
				id="how-it-works"
				className={`${styles.section} ${styles.processSection}`}
				aria-labelledby="accounting-process-title"
			>
				<div className={styles.container}>
					<Chapter number="03" title="FROM SOURCE TO OUTPUT" />
					<div className={styles.sectionHeading}>
						<h2 id="accounting-process-title">
							A clear path through
							<br />
							<em>the accounting day.</em>
						</h2>
						<p>One record leads to the next. Give each step the context it needs.</p>
					</div>
					<ol className={styles.processLedger}>
						{process.map((step, index) => (
							<li key={step.title}>
								<div className={styles.processTop}>
									<span>{String(index + 1).padStart(2, "0")}</span>
									<Icon name={index === process.length - 1 ? "check" : "arrow"} />
								</div>
								<span className={styles.processLabel}>{step.label}</span>
								<h3>{step.title}</h3>
								<p>{step.detail}</p>
							</li>
						))}
					</ol>
					<div className={styles.processFoot}>
						<div>
							<span className={styles.processIndicator} />
							<p>
								Keep the source. Review the result.
								<br />
								<strong>Carry the context forward.</strong>
							</p>
						</div>
						<Link href="/register">
							Start your accounting workspace <Icon name="arrow" />
						</Link>
					</div>
				</div>
			</section>

			<section
				id="faqs"
				className={`${styles.section} ${styles.faqSection}`}
				aria-labelledby="accounting-faq-title"
			>
				<div className={styles.container}>
					<Chapter number="04" title="BEFORE YOU START" />
					<div className={styles.faqLayout}>
						<div className={styles.faqIntro}>
							<h2 id="accounting-faq-title">
								A few answers.
								<br />
								<em>A clearer start.</em>
							</h2>
							<p>Questions about the workspace, transactions or reports? Start here.</p>
							<div className={styles.contactBlock}>
								<span>NEED A WALKTHROUGH?</span>
								<a href="mailto:inquiries@quanbyit.com">
									inquiries@quanbyit.com
									<Icon name="arrow" />
								</a>
								<p>Talk to Quanby Solutions Inc. about your accounting workflow and onboarding.</p>
							</div>
							<Link className={styles.faqSignIn} href="/login">
								Already have an account? Sign in <Icon name="arrow" />
							</Link>
						</div>
						<div className={styles.faqBody}>
							<div className={styles.searchField}>
								<label htmlFor="accounting-faq-search">SEARCH THE QUESTIONS</label>
								<div>
									<Icon name="search" />
									<input
										id="accounting-faq-search"
										type="search"
										value={query}
										onChange={event => setQuery(event.target.value)}
										placeholder="Search questions…"
									/>
								</div>
							</div>
							<div className={styles.faqFilters} role="group" aria-label="FAQ categories">
								{faqCategories.map(item => (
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
							<p className={styles.resultCount} role="status" aria-live="polite">
								{category} / {matchingFaqs.length}{" "}
								{matchingFaqs.length === 1 ? "question" : "questions"}
							</p>
							<div className={styles.faqResults}>
								{matchingFaqs.length > 0 ? (
									matchingFaqs.map(faq => (
										<details key={faq.question} className={styles.faqItem}>
											<summary>
												{faq.question}
												<span className={styles.faqPlus} aria-hidden="true" />
											</summary>
											<p>{faq.answer}</p>
										</details>
									))
								) : (
									<div className={styles.noResults}>
										<h3>No matching questions.</h3>
										<p>Try another search or choose a different category.</p>
										<button
											type="button"
											onClick={() => {
												setQuery("")
												setCategory("General")
											}}
										>
											Clear search <Icon name="arrow" />
										</button>
									</div>
								)}
							</div>
						</div>
					</div>
				</div>
			</section>
		</>
	)
}
