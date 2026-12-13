import Link from "next/link"
import {
	Add01Icon,
	ArrowRight01Icon,
	Building04Icon,
	Calendar03Icon,
	FileValidationIcon,
	Invoice01Icon,
	SecurityCheckIcon,
	SentIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import styles from "./marketing-home.module.css"
import { documentChecklist } from "./marketing-information-content"

const accreditation = "One of the first 10 BIR-accredited e-invoicing providers in the Philippines"

const requirements = [
	{
		icon: Building04Icon,
		title: "Who must comply",
		description:
			"Online sellers, Large Taxpayers (LTS or EOPT) and businesses using a CAS, CBA or other invoicing software. POS users come in a later rollout unless they also fall into a covered group. Micro taxpayers (below ₱3 million in gross sales) may join voluntarily.",
	},
	{
		icon: Calendar03Icon,
		title: "December 31, 2026 deadline",
		description: "Covered taxpayers must issue electronic invoices on or before December 31, 2026.",
	},
	{
		icon: SecurityCheckIcon,
		title: "Two BIR approvals",
		description:
			"Obtain a Permit to Issue (PTI) Electronic Invoice before your first e-invoice, then EIS Certification within six months of the PTI.",
	},
]

const services = [
	{
		icon: Invoice01Icon,
		title: "Issue e-invoices",
		description: "Generate and send structured electronic invoices to your customers.",
	},
	{
		icon: SentIcon,
		title: "Prepare sales reports",
		description: "Prepare sales data in the format the BIR prescribes for electronic reporting.",
	},
	{
		icon: FileValidationIcon,
		title: "Get certification support",
		description: "Get help with EIS Certification for your e-invoicing setup.",
	},
]

const steps = [
	{
		title: "Create an account",
		description: "Verify your email, then sign in to open your application.",
	},
	{
		title: "Submit your documents",
		description:
			"Save your business details and upload your BIR Form 2303 and representative’s ID.",
	},
	{
		title: "Track the review",
		description: "Check your application status and respond to any requested corrections.",
	},
	{
		title: "Open your workspace",
		description: "Once approved, sign in to set up e-invoicing in your accounting workspace.",
	},
]

const questions = [
	["Is onboarding free?", "Yes. Onboarding with invoices.ph is free."],
	[
		"Who has to issue e-invoices by December 31, 2026?",
		"Covered taxpayers, except Micro taxpayers: online sellers, Large Taxpayers, and businesses using a CAS, CBA or other invoicing software. POS users come in a later rollout unless they also belong to a covered group (RR No. 26-2025).",
	],
	[
		"Which documents do I need?",
		"Your BIR Certificate of Registration (Form 2303) and your authorized representative’s valid government ID are required. The other items on the checklist are optional for now.",
	],
	[
		"What happens after I submit?",
		"Sign in to track your review and see any requested corrections. When your application is approved, you can open your accounting workspace.",
	],
] as const

function AccountActions() {
	return (
		<div className={styles.actions}>
			<Link className="marketing-button" href="/register">
				Create an account
				<HugeiconsIcon icon={ArrowRight01Icon} className="size-4" aria-hidden />
			</Link>
			<Link className="marketing-button marketing-button-outline" href="/login">
				Sign in
			</Link>
		</div>
	)
}

function InvoicePreview() {
	return (
		<figure className={styles.preview} aria-label="Sample sales invoice">
			<div className={styles.previewHeader}>
				<span>
					<HugeiconsIcon icon={Invoice01Icon} className="size-4" aria-hidden />
					Invoice preview
				</span>
				<span className={styles.sampleLabel}>Sample</span>
			</div>
			<div className={styles.invoice}>
				<div className={styles.invoiceHeader}>
					<strong>Sales invoice</strong>
					<span>INV-0001</span>
				</div>
				<dl className={styles.invoiceDetails}>
					<div>
						<dt>Billed to</dt>
						<dd>Example Studio</dd>
					</div>
					<div>
						<dt>Date issued</dt>
						<dd>Dec 12, 2026</dd>
					</div>
				</dl>
				<table className={styles.invoiceItems}>
					<thead>
						<tr>
							<th scope="col">Description</th>
							<th scope="col">Amount</th>
						</tr>
					</thead>
					<tbody>
						<tr>
							<td>Consulting services</td>
							<td>₱12,000.00</td>
						</tr>
						<tr>
							<td>Project support</td>
							<td>₱3,500.00</td>
						</tr>
					</tbody>
					<tfoot>
						<tr>
							<th scope="row">Total due</th>
							<td>₱15,500.00</td>
						</tr>
					</tfoot>
				</table>
			</div>
		</figure>
	)
}

export function MarketingHome() {
	return (
		<div className={styles.home}>
			<section className={styles.hero} aria-labelledby="homepage-title">
				<div className={`marketing-container ${styles.heroGrid}`}>
					<div className={styles.heroCopy}>
						<p className={styles.eyebrow}>Free onboarding</p>
						<h1 id="homepage-title" className={styles.heroTitle}>
							E-invoicing for <span>Philippine businesses.</span>
						</h1>
						<p className={styles.heroIntro}>
							Issue electronic invoices, prepare sales data for BIR reporting, and track your
							onboarding application in one place.
						</p>
						<AccountActions />
						<p className={styles.accreditation}>
							<HugeiconsIcon icon={SecurityCheckIcon} className="size-5" aria-hidden />
							<span>{accreditation}</span>
						</p>
					</div>
					<InvoicePreview />
				</div>
			</section>

			<section className={styles.section} aria-labelledby="bir-at-a-glance">
				<div className="marketing-container">
					<h2 id="bir-at-a-glance" className={styles.sectionTitle}>
						BIR e-invoicing at a glance
					</h2>
					<ul className={styles.requirementsGrid}>
						{requirements.map(({ icon, title, description }) => (
							<li key={title}>
								<HugeiconsIcon icon={icon} className={styles.sectionIcon} aria-hidden />
								<h3>{title}</h3>
								<p>{description}</p>
							</li>
						))}
					</ul>
					<p className={styles.references}>
						BIR references{" "}
						<a
							href="https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2098-2026%20Digest.pdf"
							target="_blank"
							rel="noreferrer"
						>
							RMC No. 98-2026
						</a>
						{" · "}
						<a
							href="https://bir-cdn.bir.gov.ph/BIR/pdf/RR%20No.%2026-2025.pdf"
							target="_blank"
							rel="noreferrer"
						>
							RR No. 26-2025
						</a>
					</p>
				</div>
			</section>

			<section className={`${styles.section} ${styles.tint}`} aria-labelledby="invoicing-features">
				<div className="marketing-container">
					<h2 id="invoicing-features" className={styles.sectionTitle}>
						What you can do with invoices.ph
					</h2>
					<ul className={styles.featureGrid}>
						{services.map(({ icon, title, description }) => (
							<li key={title}>
								<HugeiconsIcon icon={icon} className={styles.sectionIcon} aria-hidden />
								<h3>{title}</h3>
								<p>{description}</p>
							</li>
						))}
					</ul>
				</div>
			</section>

			<section id="how-it-works" className={styles.section} aria-labelledby="onboarding-steps">
				<div className="marketing-container">
					<h2 id="onboarding-steps" className={styles.sectionTitle}>
						How onboarding works
					</h2>
					<ol className={styles.steps}>
						{steps.map(({ title, description }, index) => (
							<li key={title}>
								<span className={styles.stepNumber} aria-hidden>
									{index + 1}
								</span>
								<h3>{title}</h3>
								<p>{description}</p>
							</li>
						))}
					</ol>
				</div>
			</section>

			<section
				id="requirements"
				className={`${styles.section} ${styles.tint}`}
				aria-labelledby="document-checklist"
			>
				<div className={`marketing-container ${styles.sectionSplit}`}>
					<div>
						<h2 id="document-checklist" className={styles.sectionTitle}>
							Documents checklist
						</h2>
						<p className={styles.sectionIntro}>
							You need your BIR Certificate of Registration and your authorized representative’s
							valid government ID to submit an application. The BIR has yet to publish its final PTI
							checklist, so optional items may change.
						</p>
					</div>
					<ul className={styles.checklist}>
						{documentChecklist.map(({ kind, title }, index) => (
							<li key={kind} data-required={index < 2}>
								<span>{title}</span>
								<span>{index < 2 ? "Required" : "Optional"}</span>
							</li>
						))}
					</ul>
				</div>
			</section>

			<section id="faq" className={styles.section} aria-labelledby="homepage-faq">
				<div className={`marketing-container ${styles.sectionSplit}`}>
					<div>
						<h2 id="homepage-faq" className={styles.sectionTitle}>
							Frequently asked questions
						</h2>
						<div className={styles.helpLinks}>
							<Link href="/faq" className="marketing-link">
								See all FAQs
							</Link>
							<Link href="/help" className="marketing-link">
								Visit the Help Center
							</Link>
						</div>
					</div>
					<div className={styles.questions}>
						{questions.map(([question, answer]) => (
							<details key={question}>
								<summary>
									{question}
									<HugeiconsIcon icon={Add01Icon} className="size-5" aria-hidden />
								</summary>
								<p>{answer}</p>
							</details>
						))}
					</div>
				</div>
			</section>

			<section className={styles.closing} aria-labelledby="start-application">
				<div className="marketing-container">
					<div className={styles.cta}>
						<h2 id="start-application" className={styles.sectionTitle}>
							Start your e-invoicing application
						</h2>
						<AccountActions />
					</div>
				</div>
			</section>
		</div>
	)
}
