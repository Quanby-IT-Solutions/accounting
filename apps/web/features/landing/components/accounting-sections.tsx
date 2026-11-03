import Link from "next/link"

import styles from "./accounting-sections.module.css"
import { InvoiceShowcase } from "./invoice-showcase"

const stages = [
	{
		kind: "sales" as const,
		label: "Start with the transaction",
		title: "Record the work behind every peso.",
		description:
			"Keep customer invoices, supplier invoices and payment details together, with the references your team needs.",
		details: ["Sales & purchases", "Customer collections", "Supplier payments"],
	},
	{
		kind: "books" as const,
		label: "Keep your books connected",
		title: "Follow the record through the books.",
		description:
			"Review journals and the general ledger alongside source references, so the next step starts with context.",
		details: ["Journals", "General ledger", "Source references"],
	},
	{
		kind: "reports" as const,
		label: "Make room for a proper review",
		title: "Turn records into reports you can review.",
		description:
			"Prepare financial statements and supported BIR forms with company details and accounting records in one workspace.",
		details: ["Financial statements", "BIR form preparation", "Print & export"],
	},
]

const capabilities = [
	{
		kind: "sales" as const,
		title: "Sales & purchases",
		description:
			"Customer and supplier invoices, line items, tax details and supporting references.",
	},
	{
		kind: "payments" as const,
		title: "Collections & payables",
		description:
			"Customer payments, AP vouchers and remaining invoice balances, with the details kept together.",
	},
	{
		kind: "books" as const,
		title: "Books of accounts",
		description:
			"Sales, purchases, cash receipts and cash disbursement journals, plus the general ledger.",
	},
	{
		kind: "reports" as const,
		title: "Financial reporting",
		description:
			"Trial balance, income statements, balance sheets and cash flow statements for review.",
	},
	{
		kind: "setup" as const,
		title: "Company & tax setup",
		description:
			"Chart of accounts, opening balances, tax settings, and customer and supplier records.",
	},
	{
		kind: "team" as const,
		title: "Team & audit trail",
		description:
			"Assigned company access and recorded activity with available actor, time and source details.",
	},
]

const steps = [
	{
		label: "Make it yours",
		title: "Set up your company.",
		description:
			"Add your company details, configure accounts and taxes, and assign access to your team.",
	},
	{
		label: "Build the record",
		title: "Record your transactions.",
		description:
			"Create sales and supplier invoices, record payments and review each record’s posting status.",
	},
	{
		label: "See the whole picture",
		title: "Review, report, move forward.",
		description:
			"Review the books, prepare financial and supported BIR reports, and export the outputs you need.",
	},
]

const faqs = [
	{
		question: "What can I do with the platform?",
		answer:
			"Quanby Computerized Accounting System brings sales records, payment records, books of accounts, financial reporting and supported BIR form preparation into one web workspace for Philippine businesses.",
	},
	{
		question: "How do I get started?",
		answer:
			"Create an account or sign in to your existing workspace, then set up your company and accounting details. Contact inquiries@quanbyit.com to discuss setup and onboarding with the Quanby team.",
	},
	{
		question: "Can I manage both sales and purchases?",
		answer:
			"Yes. Record sales invoices and supplier invoices, then follow customer collections and AP voucher payments. Review each invoice’s posting status and related payment records.",
	},
	{
		question: "Which books and reports are available?",
		answer:
			"The workspace includes journals, the general ledger, trial balance and financial statements. Supported reports offer print or export options. Saved report runs retain their generated result; generate a new run when source records change.",
	},
	{
		question: "Does exporting a BIR form submit it to BIR?",
		answer:
			"No. Preparing or exporting a supported BIR form creates an output for review. Filing with BIR and receiving an official acknowledgement are separate steps handled by the responsible user.",
	},
	{
		question: "Can my team share a company workspace?",
		answer:
			"Team members use their own accounts with assigned company access and permissions. Those permissions determine the available pages and actions. The audit trail provides recorded activity with available actor, time and source details.",
	},
]

type ModuleKind = "sales" | "payments" | "books" | "reports" | "setup" | "team"

function ModuleIcon({ kind }: { kind: ModuleKind }) {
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
			{kind === "sales" ? (
				<>
					<path d="M7 3h9l4 4v14H4V3h3Zm8 0v5h5M8 12h8M8 16h5" />
					<path d="M8 7h3" />
				</>
			) : null}
			{kind === "payments" ? (
				<>
					<rect x="3" y="5" width="18" height="15" rx="3" />
					<path d="M3 9h18M15 14h3M7 15h3M6 5V3h11" />
				</>
			) : null}
			{kind === "books" ? (
				<>
					<path d="M12 5c-3-2-7-2-10 0v15c3-2 7-2 10 0 3-2 7-2 10 0V5c-3-2-7-2-10 0Zm0 0v15M5 8h3M5 12h3M16 8h3M16 12h3" />
				</>
			) : null}
			{kind === "reports" ? (
				<>
					<path d="M4 3v18h17M8 16v-5M13 16V7M18 16v-8" />
					<path d="m7 7 6-4 6 1" />
				</>
			) : null}
			{kind === "setup" ? (
				<>
					<path d="M4 21V3h16v18M2 21h20M8 7h2M14 7h2M8 11h2M14 11h2M10 21v-6h4v6" />
				</>
			) : null}
			{kind === "team" ? (
				<>
					<circle cx="9" cy="7" r="3" />
					<path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6M17 13a5 5 0 0 1 4 5v3" />
				</>
			) : null}
		</svg>
	)
}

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
			<path d="M4 12h16m-6-6 6 6-6 6" />
		</svg>
	)
}

function RecordFlowStage() {
	return (
		<figure className={styles.recordStage} data-landing-reveal="">
			<div className={styles.recordStageHeader}>
				<span>
					<span className={styles.stageBrand}>Q</span> Connected accounting
				</span>
				<span>Illustrative workflow</span>
			</div>
			<div className={styles.recordStageBody}>
				<div className={styles.sourcePanel}>
					<p className={styles.demoEyebrow}>01 / SOURCE DOCUMENT</p>
					<div className={styles.invoicePaper}>
						<div className={styles.paperTop}>
							<span>QUANBY</span>
							<ModuleIcon kind="sales" />
						</div>
						<strong>Sales invoice</strong>
						<span className={styles.paperReference}>DEMO-2026-003 · Sample document</span>
						<div className={styles.paperRule} />
						<div className={styles.paperLine}>
							<span>Description</span>
							<span>Amount</span>
						</div>
						<div className={styles.paperLine}>
							<span>Office supplies</span>
							<span>₱32,000.00</span>
						</div>
						<div className={styles.paperLine}>
							<span>VAT</span>
							<span>₱3,840.00</span>
						</div>
						<div className={styles.paperTotal}>
							<span>Total</span>
							<strong>₱35,840.00</strong>
						</div>
					</div>
				</div>
				<div className={styles.ledgerPanel}>
					<p className={styles.demoEyebrow}>02 / BOOKS OF ACCOUNTS</p>
					<div className={styles.panelHeading}>
						<ModuleIcon kind="books" />
						<span>General ledger</span>
					</div>
					<div className={styles.ledgerColumns}>
						<span>Account</span>
						<span>Debit / Credit</span>
					</div>
					<div className={styles.ledgerLine}>
						<span>Accounts receivable</span>
						<strong>₱35,840.00</strong>
					</div>
					<div className={styles.ledgerLine}>
						<span>Sales</span>
						<strong>₱32,000.00</strong>
					</div>
					<div className={styles.ledgerLine}>
						<span>Output VAT</span>
						<strong>₱3,840.00</strong>
					</div>
					<div className={styles.sourceReference}>
						<span className={styles.referenceDot} />
						<span>Source reference</span>
						<strong>DEMO-2026-003</strong>
					</div>
				</div>
				<div className={styles.reportPanel}>
					<p className={styles.demoEyebrow}>03 / A BIGGER PICTURE</p>
					<div className={styles.panelHeading}>
						<ModuleIcon kind="reports" />
						<span>Review & report</span>
					</div>
					<div className={styles.reportBars} aria-hidden="true">
						<i />
						<i />
						<i />
						<i />
						<i />
						<i />
						<i />
						<i />
						<i />
						<i />
					</div>
					<ul className={styles.reportList}>
						<li>
							Trial balance<span>↗</span>
						</li>
						<li>
							Financial statements<span>↗</span>
						</li>
						<li>
							BIR form preparation<span>↗</span>
						</li>
					</ul>
				</div>
			</div>
			<figcaption>
				<span className={styles.referenceDot} />
				Sample data shows how a source record connects to books and reporting.
			</figcaption>
		</figure>
	)
}

export function AccountingSections() {
	return (
		<>
			<section id="overview" className={styles.section} aria-labelledby="accounting-overview-title">
				<div className={styles.container}>
					<div className={styles.overviewIntro} data-landing-reveal="">
						<p className={styles.eyebrow}>One connected workspace</p>
						<h2 id="accounting-overview-title">
							Bring every record
							<br />
							<span>into focus.</span>
						</h2>
						<p className={styles.introDescription}>
							Your records should tell one story. Bring invoicing, books of accounts and tax
							preparation into the same place.
						</p>
						<div className={styles.headingActions}>
							<Link href="/register" className={styles.processButton}>
								Get started <Arrow />
							</Link>
							<a href="#features" className={styles.textLink}>
								Explore the platform <Arrow />
							</a>
						</div>
					</div>
					<RecordFlowStage />
					<div className={styles.journey}>
						{stages.map((stage, index) => (
							<article key={stage.kind} className={styles.stage} data-landing-reveal="">
								<span className={styles.stageNumber}>0{index + 1}</span>
								<h3>{stage.title}</h3>
								<p>{stage.description}</p>
								<ul>
									{stage.details.map(detail => (
										<li key={detail}>{detail}</li>
									))}
								</ul>
							</article>
						))}
					</div>
				</div>
			</section>

			<InvoiceShowcase />

			<section
				id="features"
				className={`${styles.section} ${styles.featuresSection}`}
				aria-labelledby="accounting-features-title"
			>
				<div className={styles.container}>
					<div className={styles.sectionHeading} data-landing-reveal="">
						<div>
							<p className={styles.eyebrow}>Built around your work</p>
							<h2 id="accounting-features-title">
								Details that
								<br />
								<span>add up.</span>
							</h2>
						</div>
						<p>
							From the first transaction to period-end review, give every part of your accounting
							workflow a connected home.
						</p>
					</div>
					<div className={styles.capabilities}>
						{capabilities.map((capability, index) => (
							<article key={capability.kind} className={styles.capability} data-landing-reveal="">
								<div className={styles.capabilityTop}>
									<span className={styles.capabilityIcon}>
										<ModuleIcon kind={capability.kind} />
									</span>
									<span className={styles.capabilityIndex}>0{index + 1}</span>
								</div>
								<h3>{capability.title}</h3>
								<p>{capability.description}</p>
							</article>
						))}
					</div>
				</div>
			</section>

			<section
				id="how-it-works"
				className={`${styles.section} ${styles.processSection}`}
				aria-labelledby="accounting-process-title"
			>
				<span id="workflow" className={styles.anchorAlias} aria-hidden="true" />
				<div className={styles.container}>
					<div className={styles.sectionHeading} data-landing-reveal="">
						<div>
							<p className={styles.eyebrow}>A practical way forward</p>
							<h2 id="accounting-process-title">
								From the first
								<br />
								<span>entry, forward.</span>
							</h2>
						</div>
						<p>
							Set up your company, build the record, then review with the context you need. A
							straightforward flow for the work that matters.
						</p>
					</div>
					<ol className={styles.processList}>
						{steps.map((step, index) => (
							<li key={step.title} data-landing-reveal="">
								<div className={styles.processTop}>
									<span>0{index + 1}</span>
									<Arrow />
								</div>
								<p className={styles.processLabel}>{step.label}</p>
								<h3>{step.title}</h3>
								<p>{step.description}</p>
							</li>
						))}
					</ol>
					<div className={styles.processFoot} data-landing-reveal="">
						<p>Give your accounting work a more connected home.</p>
						<div>
							<Link href="/register" className={styles.processButton}>
								Create your workspace <Arrow />
							</Link>
							<a href="mailto:inquiries@quanbyit.com" className={styles.textLink}>
								Talk to our team <Arrow />
							</a>
						</div>
					</div>
				</div>
			</section>

			<section
				id="faqs"
				className={`${styles.section} ${styles.faqSection}`}
				aria-labelledby="accounting-faq-title"
			>
				<div className={`${styles.container} ${styles.faqLayout}`}>
					<div className={styles.faqIntro} data-landing-reveal="">
						<p className={styles.eyebrow}>Good questions. Clear answers.</p>
						<h2 id="accounting-faq-title">
							Before
							<br />
							<span>you begin.</span>
						</h2>
						<p>A little more about the platform, reporting, and getting started.</p>
						<a href="mailto:inquiries@quanbyit.com" className={styles.textLink}>
							Ask the Quanby team <Arrow />
						</a>
					</div>
					<div className={styles.faqList}>
						{faqs.map((faq, index) => (
							<details key={faq.question} className={styles.faqItem} data-landing-reveal="">
								<summary>
									<span className={styles.faqIndex}>0{index + 1}</span>
									<span>{faq.question}</span>
									<span className={styles.faqPlus} aria-hidden="true" />
								</summary>
								<p>{faq.answer}</p>
							</details>
						))}
					</div>
				</div>
			</section>
		</>
	)
}
