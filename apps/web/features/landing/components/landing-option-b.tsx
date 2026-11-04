"use client"

import { useId, useState } from "react"
import Link from "next/link"
import {
	BookOpen,
	ChartLineData01Icon,
	File01Icon,
	Invoice01Icon,
	NoteIcon,
	Shield01Icon,
	UserGroupIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

import { ACCOUNTING_MODULES } from "@/features/accounting-fmis/accounting-modules"

import { dashboardPreviewData } from "../lib/dashboard-preview-data"
import { landingInvoiceReceipt } from "../lib/invoice-preview-data"
import styles from "./landing-option-b.module.css"

const pipeline: { title: string; detail: string; icon: IconSvgElement }[] = [
	{ title: "Source documents", detail: "Invoices and receipts", icon: Invoice01Icon },
	{ title: "Journals", detail: "Books of accounts", icon: BookOpen },
	{ title: "General ledger", detail: "Posted activity", icon: NoteIcon },
	{ title: "Financial statements", detail: "Review and export", icon: ChartLineData01Icon },
	{ title: "BIR forms", detail: "Drafts for review", icon: File01Icon },
]

const moduleSlugs = [
	"sales-invoice",
	"payments",
	"general-journal",
	"general-ledger",
	"financial-statements",
	"bir-reports",
	"x-reading",
	"audit-trail",
] as const

const faqs = [
	{
		question: "What can I do with Quanby Computerized Accounting System?",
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

function money(value: number) {
	return `PHP ${value.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function Pipeline() {
	return (
		<section id="overview" className={styles.band} aria-labelledby="pipeline-title">
			<div className={styles.bandInner}>
				<h2 id="pipeline-title">One system, from receipt to BIR filing</h2>
				<ol className={styles.pipeline}>
					{pipeline.map(step => (
						<li key={step.title}>
							<span className={styles.stepIcon} aria-hidden="true">
								<HugeiconsIcon icon={step.icon} />
							</span>
							<strong>{step.title}</strong>
							<span>{step.detail}</span>
						</li>
					))}
				</ol>
			</div>
		</section>
	)
}

function FeatureRows() {
	const invoice = landingInvoiceReceipt
	const sales = dashboardPreviewData.totalSales
	return (
		<section id="invoice" className={styles.features} aria-labelledby="features-title">
			<div className={styles.featureInner}>
				<h2 id="features-title" className={styles.srOnly}>
					Invoicing, books, and BIR form preparation
				</h2>
				<article className={styles.feature}>
					<div>
						<p className={styles.kicker}>Invoicing</p>
						<h3>Create professional sales invoices.</h3>
						<p>
							Record line items, tax, and customer details, then follow the invoice through posting
							and collection. Figures below are sample data.
						</p>
					</div>
					<div className={styles.visual} aria-label="Sample sales invoice">
						<p className={styles.sample}>Sample</p>
						<div className={styles.invoiceHead}>
							<strong>Sales invoice {invoice.documentNo}</strong>
							<span>{money(invoice.netAmount)}</span>
						</div>
						<table>
							<tbody>
								<tr>
									<th scope="row">Customer</th>
									<td>{invoice.customerName}</td>
								</tr>
								<tr>
									<th scope="row">Vatable sales</th>
									<td>{money(invoice.vatableSales)}</td>
								</tr>
								<tr>
									<th scope="row">Output VAT</th>
									<td>{money(invoice.outputVat)}</td>
								</tr>
								<tr>
									<th scope="row">Total</th>
									<td>{money(invoice.netAmount)}</td>
								</tr>
							</tbody>
						</table>
						<p className={styles.sampleNote}>Demonstration only. Not an issued tax document.</p>
					</div>
				</article>
				<article className={`${styles.feature} ${styles.flip}`}>
					<div>
						<p className={styles.kicker}>Books</p>
						<h3>Track all your daily transactions.</h3>
						<p>
							Sales, purchases, cash receipts, and cash disbursements stay connected to the general
							ledger. The journal below uses sample rows.
						</p>
					</div>
					<div className={styles.visual} aria-label="Sample cash receipts journal">
						<p className={styles.sample}>Sample</p>
						<strong>Cash receipts journal</strong>
						<table>
							<thead>
								<tr>
									<th scope="col">Date</th>
									<th scope="col">Customer</th>
									<th scope="col">Amount</th>
								</tr>
							</thead>
							<tbody>
								{dashboardPreviewData.recentSales.map(row => (
									<tr key={row.id}>
										<td>Sample</td>
										<td>{row.customer}</td>
										<td>{money(row.amount)}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</article>
				<article className={styles.feature}>
					<div>
						<p className={styles.kicker}>Compliance</p>
						<h3>Stay ahead of tax deadlines.</h3>
						<p>
							Prepare supported BIR form drafts from company and accounting records. Gold rows below
							are marked as sample values filled for review, not a filed return.
						</p>
					</div>
					<div className={styles.visual} aria-label="Sample BIR form draft">
						<p className={styles.sample}>Sample</p>
						<div className={styles.invoiceHead}>
							<strong>BIR Form 2550Q draft</strong>
							<span>{money(sales)}</span>
						</div>
						<table>
							<tbody>
								<tr className={styles.filled}>
									<th scope="row">Sample output VAT</th>
									<td>{money(invoice.outputVat)}</td>
								</tr>
								<tr className={styles.filled}>
									<th scope="row">Sample vatable sales</th>
									<td>{money(invoice.vatableSales)}</td>
								</tr>
								<tr>
									<th scope="row">Status</th>
									<td>Draft for review</td>
								</tr>
							</tbody>
						</table>
						<p className={styles.sampleNote}>
							Auto-filled highlights are sample values. Filing with BIR is a separate step.
						</p>
					</div>
				</article>
			</div>
		</section>
	)
}

function Modules() {
	const modules = moduleSlugs.flatMap(slug => {
		const entry = ACCOUNTING_MODULES.find(item => item.slug === slug)
		return entry ? [entry] : []
	})
	return (
		<section id="features" className={styles.band} aria-labelledby="modules-title">
			<div className={styles.bandInner}>
				<h2 id="modules-title">Explore all modules</h2>
				<ul className={styles.tiles}>
					{modules.map(module => (
						<li key={module.slug}>
							<strong>{module.shortTitle}</strong>
							<span>{module.description}</span>
						</li>
					))}
				</ul>
			</div>
		</section>
	)
}

function Security() {
	const cards = [
		{
			title: "Role-based access",
			detail:
				"Each person uses their own account. Assigned company permissions decide which pages and actions are available.",
			icon: UserGroupIcon,
		},
		{
			title: "Audit trail",
			detail:
				"Recorded activity can include the actor, time, and source that were available when the action was saved.",
			icon: Shield01Icon,
		},
		{
			title: "Cloud or on-premise",
			detail:
				"The product can run as a cloud installation or an on-premise installation. Hybrid storage can keep local and S3 copies.",
			icon: File01Icon,
		},
	]
	return (
		<section id="how-it-works" className={styles.security} aria-labelledby="security-title">
			<div className={styles.featureInner}>
				<h2 id="security-title">Security and deployment</h2>
				<ul className={styles.securityGrid}>
					{cards.map(card => (
						<li key={card.title}>
							<span aria-hidden="true">
								<HugeiconsIcon icon={card.icon} />
							</span>
							<strong>{card.title}</strong>
							<p>{card.detail}</p>
						</li>
					))}
				</ul>
			</div>
		</section>
	)
}

function Faq() {
	const baseId = useId()
	const [open, setOpen] = useState(0)
	return (
		<section id="faqs" className={styles.faq} aria-labelledby="faq-title">
			<div className={styles.featureInner}>
				<h2 id="faq-title">Questions</h2>
				<div className={styles.accordion}>
					{faqs.map((item, index) => {
						const expanded = open === index
						const panelId = `${baseId}-panel-${index}`
						const buttonId = `${baseId}-button-${index}`
						return (
							<div key={item.question} className={styles.faqItem}>
								<h3>
									<button
										id={buttonId}
										type="button"
										aria-expanded={expanded}
										aria-controls={panelId}
										onClick={() => setOpen(expanded ? -1 : index)}
									>
										{item.question}
										<span aria-hidden="true">{expanded ? "–" : "+"}</span>
									</button>
								</h3>
								<div id={panelId} role="region" aria-labelledby={buttonId} hidden={!expanded}>
									<p>{item.answer}</p>
								</div>
							</div>
						)
					})}
				</div>
			</div>
		</section>
	)
}

function Closing() {
	return (
		<section id="get-started" className={styles.closing} aria-labelledby="closing-title">
			<div className={styles.closingInner}>
				<h2 id="closing-title">Get your books BIR-ready</h2>
				<p>Set up your company workspace and prepare supported BIR form drafts for review.</p>
				<div className={styles.closingActions}>
					<Link href="/register">Get started</Link>
					<a href="mailto:inquiries@quanbyit.com?subject=Quanby%20Computerized%20Accounting%20System%20inquiry">
						Talk to our team
					</a>
				</div>
			</div>
		</section>
	)
}

export function LandingOptionB() {
	return (
		<>
			<Pipeline />
			<FeatureRows />
			<Modules />
			<Security />
			<Faq />
			<Closing />
		</>
	)
}
