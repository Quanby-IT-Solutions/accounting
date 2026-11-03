import Link from "next/link"

import styles from "./accounting-solutions.module.css"
import { InvoiceShowcase } from "./invoice-showcase"

type IconKind = "sales" | "purchases" | "payments" | "books" | "reports" | "check"

const recordTypes: { kind: IconKind; title: string; description: string }[] = [
	{
		kind: "sales",
		title: "Sales invoices",
		description:
			"Bring customer details, line items, tax breakdowns, and transaction references together.",
	},
	{
		kind: "purchases",
		title: "Purchase invoices",
		description: "Keep supplier invoices and purchase details ready for the next accounting step.",
	},
	{
		kind: "payments",
		title: "Collections & payments",
		description:
			"Follow customer collections, AP voucher payments, and outstanding invoice balances.",
	},
	{
		kind: "books",
		title: "Books of accounts",
		description:
			"Review sales, purchases, cash journals, and the general ledger with source references.",
	},
	{
		kind: "reports",
		title: "Reports & BIR forms",
		description:
			"Prepare financial statements and supported BIR forms, then review, print, or export.",
	},
]
const preparation = [
	{
		question: "What should I prepare before setting up my company?",
		answer:
			"Have your registered company details, tax settings, chart of accounts, and customer and supplier information ready. Configure these in your company workspace before recording transactions.",
	},
	{
		question: "Can I begin with existing account balances?",
		answer:
			"Use opening balances to establish the starting position of your accounts. Review your opening amounts and accounting period with the person responsible for your books before you continue.",
	},
	{
		question: "Does exporting a BIR form complete my filing?",
		answer:
			"Preparing or exporting a supported form creates an output for review. Filing with BIR and receiving an official acknowledgement remain separate steps handled by the responsible user.",
	},
]
const businessBenefits = [
	[
		"Connected daily records",
		"Keep invoices, collections, and supplier payments in one workspace.",
	],
	[
		"Company access",
		"Give team members access through their own accounts and assigned permissions.",
	],
	[
		"A clear paper trail",
		"Retain transaction references and review the related accounting records.",
	],
	["Reports for review", "Bring the books into financial reports when it is time to look ahead."],
]
const accountantBenefits = [
	["Your own account", "Work with the company access and permissions assigned to you."],
	[
		"Context behind entries",
		"Review journals and the ledger alongside available source references.",
	],
	["A view of the period", "Prepare trial balances and financial statements for a proper review."],
	["Recorded activity", "Follow the audit trail with available actor, time, and source details."],
]

function Icon({ kind }: { kind: IconKind }) {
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
			{kind === "sales" ? <path d="M6 3h9l4 4v14H5V3h1Zm8 0v5h5M8 12h7M8 16h5" /> : null}
			{kind === "purchases" ? (
				<>
					<path d="M5 3h14v18l-3-2-4 2-4-2-3 2V3ZM8 7h8M8 11h5" />
					<path d="m10 15 2 2 4-4" />
				</>
			) : null}
			{kind === "payments" ? (
				<>
					<rect x="3" y="5" width="18" height="15" rx="2" />
					<path d="M3 9h18M16 14h2M7 15h4M6 5V3h11" />
				</>
			) : null}
			{kind === "books" ? (
				<path d="M3 4h7v16H3zM14 4h7v16h-7zM6.5 8v4M17.5 8v4M3 17h7M14 17h7" />
			) : null}
			{kind === "reports" ? <path d="M4 3v18h17M8 16v-5M13 16V6M18 16V9" /> : null}
			{kind === "check" ? <path d="m5 12 4 4L19 6" /> : null}
		</svg>
	)
}
function Arrow() {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
			<path d="M4 12h16m-6-6 6 6-6 6" />
		</svg>
	)
}
function BusinessIllustration() {
	const records = [
		{
			reference: "SI-DEMO-003",
			title: "Customer invoice",
			kind: "sales" as const,
			state: "Posted",
		},
		{
			reference: "PAY-DEMO-008",
			title: "Customer collection",
			kind: "payments" as const,
			state: "Recorded",
		},
		{
			reference: "PI-DEMO-006",
			title: "Supplier invoice",
			kind: "purchases" as const,
			state: "For review",
		},
	]
	return (
		<figure
			className={styles.businessVisual}
			aria-label="Illustrative company workspace with sample records"
		>
			<div className={styles.visualHeader}>
				<span className={styles.visualBrand}>Q</span>
				<div>
					<strong>Your company workspace</strong>
					<span>From daily work to the bigger picture</span>
				</div>
				<span className={styles.sampleLabel}>Sample</span>
			</div>
			<div className={styles.visualBody}>
				<div className={styles.workspaceToolbar}>
					<div>
						<span className={styles.statusDot} />
						Connected records
					</div>
					<span>ILLUSTRATIVE DATA</span>
				</div>
				<div className={styles.queueHeading}>
					<h3>One place to keep work moving.</h3>
					<p>A shared record of the transaction.</p>
				</div>
				<div className={styles.recordQueue}>
					{records.map(record => (
						<div className={styles.queueRow} key={record.reference}>
							<span className={styles.queueIcon}>
								<Icon kind={record.kind} />
							</span>
							<div>
								<strong>{record.title}</strong>
								<span>{record.reference}</span>
							</div>
							<span className={styles.queueStatus} data-state={record.state}>
								{record.state}
							</span>
						</div>
					))}
				</div>
				<div className={styles.visualConnection}>
					<span>Source documents</span>
					<Arrow />
					<span>Books</span>
					<Arrow />
					<span>Reports</span>
				</div>
			</div>
			<figcaption>Illustrative workflow · Company access is assigned per user.</figcaption>
		</figure>
	)
}
function AccountantIllustration() {
	return (
		<figure
			className={styles.accountantVisual}
			aria-label="Illustrative accounting review with a sample balanced entry"
		>
			<div className={styles.ledgerMasthead}>
				<Icon kind="books" />
				<div>
					<strong>Every entry has a story.</strong>
					<span>Bring the details into view.</span>
				</div>
				<span className={styles.sampleLabel}>Sample</span>
			</div>
			<div className={styles.ledgerSheet}>
				<div className={styles.ledgerTitle}>
					<span>GENERAL JOURNAL</span>
					<span>DEMO-2026-003</span>
				</div>
				<div className={styles.ledgerTable} role="table" aria-label="Sample journal entry">
					<div className={styles.ledgerTableHead} role="row">
						<span role="columnheader">Account</span>
						<span role="columnheader">Debit</span>
						<span role="columnheader">Credit</span>
					</div>
					<div role="row">
						<span role="cell">Accounts receivable</span>
						<span role="cell">₱35,840.00</span>
						<span role="cell">—</span>
					</div>
					<div role="row">
						<span role="cell">Sales</span>
						<span role="cell">—</span>
						<span role="cell">₱32,000.00</span>
					</div>
					<div role="row">
						<span role="cell">Output VAT</span>
						<span role="cell">—</span>
						<span role="cell">₱3,840.00</span>
					</div>
					<div className={styles.ledgerTotal} role="row">
						<span role="cell">Total</span>
						<span role="cell">₱35,840.00</span>
						<span role="cell">₱35,840.00</span>
					</div>
				</div>
				<div className={styles.ledgerReference}>
					<Icon kind="sales" />
					<div>
						<span>SOURCE REFERENCE</span>
						<strong>Sample sales invoice</strong>
					</div>
					<Arrow />
				</div>
			</div>
			<figcaption>
				<span className={styles.statusDot} />
				Illustrative accounting entry · Not company data
			</figcaption>
		</figure>
	)
}
export function AccountingSolutions() {
	return (
		<>
			<section id="features" className={styles.section} aria-labelledby="supported-records-title">
				<div className={styles.container}>
					<div className={styles.centerHeading} data-landing-reveal="">
						<p className={styles.eyebrow}>Your work. Connected.</p>
						<h2 id="supported-records-title">
							What can you manage
							<br />
							<span>with Quanby?</span>
						</h2>
						<p>
							From everyday transactions to the books behind them, give your accounting records a
							place to belong.
						</p>
					</div>
					<div className={styles.recordTypes}>
						{recordTypes.map((record, index) => (
							<article key={record.kind} className={styles.recordType} data-landing-reveal="">
								<div className={styles.recordTypeTop}>
									<span className={styles.recordIcon}>
										<Icon kind={record.kind} />
									</span>
									<span>0{index + 1}</span>
								</div>
								<h3>{record.title}</h3>
								<p>{record.description}</p>
							</article>
						))}
					</div>
				</div>
			</section>
			<InvoiceShowcase />
			<section
				id="prepare"
				className={`${styles.section} ${styles.preparationSection}`}
				aria-labelledby="preparation-title"
			>
				<div className={`${styles.container} ${styles.preparationLayout}`}>
					<div data-landing-reveal="">
						<p className={styles.eyebrow}>A good place to start</p>
						<h2 id="preparation-title">
							Before your
							<br />
							<span>first entry.</span>
						</h2>
						<p className={styles.sectionDescription}>
							A little preparation helps your records begin with the right context.
						</p>
					</div>
					<div className={styles.preparationList}>
						{preparation.map(item => (
							<details key={item.question} data-landing-reveal="">
								<summary>
									{item.question}
									<span className={styles.plus} aria-hidden="true" />
								</summary>
								<p>{item.answer}</p>
							</details>
						))}
					</div>
				</div>
			</section>
			<section
				id="for-business"
				className={`${styles.section} ${styles.spotlight}`}
				aria-labelledby="business-title"
			>
				<div className={`${styles.container} ${styles.splitLayout}`}>
					<div className={styles.spotlightCopy} data-landing-reveal="">
						<p className={styles.eyebrow}>For business owners & finance teams</p>
						<h2 id="business-title">
							Keep your business
							<br />
							<span>moving forward.</span>
						</h2>
						<p className={styles.sectionDescription}>
							As your business grows, keep the details close. Bring your team, daily records, and
							accounting review into one connected workflow.
						</p>
						<ul className={styles.benefits}>
							{businessBenefits.map(([title, description]) => (
								<li key={title}>
									<Icon kind="check" />
									<div>
										<strong>{title}</strong>
										<p>{description}</p>
									</div>
								</li>
							))}
						</ul>
						<div className={styles.actions}>
							<Link className={styles.button} href="/register">
								Create your workspace
								<Arrow />
							</Link>
							<a className={styles.textLink} href="mailto:inquiries@quanbyit.com">
								Talk to our team
								<Arrow />
							</a>
						</div>
					</div>
					<div className={styles.visualColumn} data-landing-reveal="">
						<BusinessIllustration />
						<p className={styles.visualStatement}>
							Less scattered work.
							<br />
							<span>More room to grow.</span>
						</p>
					</div>
				</div>
			</section>
			<section id="ways-to-work" className={styles.section} aria-labelledby="ways-to-work-title">
				<div className={styles.container}>
					<div className={styles.centerHeading} data-landing-reveal="">
						<p className={styles.eyebrow}>One platform. Two perspectives.</p>
						<h2 id="ways-to-work-title">
							Choose how
							<br />
							<span>you work.</span>
						</h2>
						<p>
							Run the day-to-day work and review the accounting behind it, in the same Quanby
							workspace.
						</p>
					</div>
					<div className={styles.choices}>
						<article className={styles.choice} data-landing-reveal="">
							<span className={styles.choiceIcon}>
								<Icon kind="sales" />
							</span>
							<p className={styles.choiceLabel}>For everyday business</p>
							<h3>
								Make the next
								<br />
								transaction simpler.
							</h3>
							<p>Keep the details of sales, purchases, and payments together as work happens.</p>
							<ul>
								<li>Record customer and supplier invoices</li>
								<li>Follow collections and payable balances</li>
								<li>Retain transaction and payment references</li>
							</ul>
							<a className={styles.button} href="#invoice">
								Explore invoicing
								<Arrow />
							</a>
						</article>
						<article className={`${styles.choice} ${styles.reviewChoice}`} data-landing-reveal="">
							<span className={styles.choiceIcon}>
								<Icon kind="reports" />
							</span>
							<p className={styles.choiceLabel}>For accounting & review</p>
							<h3>
								See what the
								<br />
								records add up to.
							</h3>
							<p>
								Move from source documents to the books, then prepare the reports your team needs.
							</p>
							<ul>
								<li>Review journals and the general ledger</li>
								<li>Prepare trial balances and financial statements</li>
								<li>Review and export supported BIR forms</li>
							</ul>
							<a className={styles.button} href="#for-accountants">
								Explore accounting
								<Arrow />
							</a>
						</article>
					</div>
				</div>
			</section>
			<section
				id="for-accountants"
				className={`${styles.section} ${styles.accountantSection}`}
				aria-labelledby="accountant-title"
			>
				<div className={`${styles.container} ${styles.splitLayout}`}>
					<div className={styles.visualColumn} data-landing-reveal="">
						<AccountantIllustration />
						<p className={styles.visualStatement}>
							Every entry.
							<br />
							<span>A clearer picture.</span>
						</p>
					</div>
					<div className={styles.spotlightCopy} data-landing-reveal="">
						<p className={styles.eyebrow}>For accountants & bookkeepers</p>
						<h2 id="accountant-title">
							Bring your expertise.
							<br />
							<span>We’ll connect the records.</span>
						</h2>
						<p className={styles.sectionDescription}>
							Keep your attention on the accounting. Review company records with the source context,
							reports, and activity details available in your workspace.
						</p>
						<ul className={styles.benefits}>
							{accountantBenefits.map(([title, description]) => (
								<li key={title}>
									<Icon kind="check" />
									<div>
										<strong>{title}</strong>
										<p>{description}</p>
									</div>
								</li>
							))}
						</ul>
						<div className={styles.actions}>
							<Link className={styles.button} href="/register">
								Get started with Quanby
								<Arrow />
							</Link>
							<a className={styles.textLink} href="mailto:inquiries@quanbyit.com">
								Discuss your workflow
								<Arrow />
							</a>
						</div>
					</div>
				</div>
			</section>
		</>
	)
}
