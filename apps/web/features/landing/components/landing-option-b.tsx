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

import { landingInvoiceReceipt } from "../lib/invoice-preview-data"
import styles from "./landing-option-b.module.css"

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

const moduleIcons: Record<(typeof moduleSlugs)[number], IconSvgElement> = {
	"sales-invoice": Invoice01Icon,
	"payments": NoteIcon,
	"general-journal": BookOpen,
	"general-ledger": NoteIcon,
	"financial-statements": ChartLineData01Icon,
	"bir-reports": File01Icon,
	"x-reading": ChartLineData01Icon,
	"audit-trail": Shield01Icon,
}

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

function oneLine(description: string) {
	const sentence = description.split(". ")[0] ?? description
	return sentence.endsWith(".") ? sentence : `${sentence}.`
}

function SampleMark() {
	return <p className={styles.sample}>Sample</p>
}

export function HeroProductCards() {
	const invoice = landingInvoiceReceipt
	return (
		<div className={styles.heroCards}>
			<article className={styles.card} aria-label="Sample sales invoice">
				<SampleMark />
				<div className={styles.cardHead}>
					<strong>Sales invoice</strong>
					<span>{invoice.documentNo}</span>
				</div>
				<p className={styles.cardMeta}>{invoice.customerName}</p>
				<table>
					<tbody>
						<tr>
							<th scope="row">Description</th>
							<td>{invoice.description}</td>
						</tr>
						<tr>
							<th scope="row">Vatable sales</th>
							<td>{money(invoice.vatableSales)}</td>
						</tr>
						<tr>
							<th scope="row">Output VAT</th>
							<td>{money(invoice.outputVat)}</td>
						</tr>
					</tbody>
				</table>
				<p className={styles.cardTotal}>
					<span>Total</span>
					<strong>{money(invoice.netAmount)}</strong>
				</p>
				<p className={styles.sampleNote}>Demonstration only. Not an issued tax document.</p>
			</article>
			<div className={styles.supportRow}>
				<article className={styles.card} aria-label="Sample payment">
					<SampleMark />
					<strong>Payment received</strong>
					<p className={styles.cardTotal}>
						<span>Posted</span>
						<strong>{money(invoice.netAmount)}</strong>
					</p>
					<p className={styles.sampleNote}>
						Sample collection against invoice {invoice.documentNo}.
					</p>
				</article>
				<article className={styles.card} aria-label="Sample BIR draft">
					<SampleMark />
					<strong>BIR 2550Q</strong>
					<p className={styles.cardMeta}>Draft ready for review</p>
					<p className={styles.sampleNote}>Sample draft. Filing with BIR is a separate step.</p>
				</article>
			</div>
		</div>
	)
}

function Pipeline() {
	const invoice = landingInvoiceReceipt
	const steps: { title: string; line: string; amount: string; icon: IconSvgElement }[] = [
		{
			title: "Source document",
			line: `Invoice ${invoice.documentNo}`,
			amount: money(invoice.netAmount),
			icon: Invoice01Icon,
		},
		{
			title: "Journal entry",
			line: "Debit Cash",
			amount: money(invoice.netAmount),
			icon: BookOpen,
		},
		{
			title: "Ledger line",
			line: "Credit Sales",
			amount: money(invoice.vatableSales),
			icon: NoteIcon,
		},
		{
			title: "Statement line",
			line: "Revenue",
			amount: money(invoice.vatableSales),
			icon: ChartLineData01Icon,
		},
		{
			title: "BIR form",
			line: "2550Q draft",
			amount: money(invoice.outputVat),
			icon: File01Icon,
		},
	]
	return (
		<section id="overview" className={styles.band} aria-labelledby="pipeline-title">
			<div className={styles.bandInner}>
				<h2 id="pipeline-title">One system, from receipt to BIR filing</h2>
				<p className={styles.bandLead}>
					Each step below is a sample card for the same demonstration invoice. It is not a live
					company record.
				</p>
				<ol className={styles.pipeline}>
					{steps.map(step => (
						<li key={step.title} className={styles.stepCard}>
							<SampleMark />
							<span className={styles.stepIcon} aria-hidden="true">
								<HugeiconsIcon icon={step.icon} />
							</span>
							<strong>{step.title}</strong>
							<span>{step.line}</span>
							<span className={styles.stepAmount}>{step.amount}</span>
						</li>
					))}
				</ol>
			</div>
		</section>
	)
}

function FeatureRows() {
	const invoice = landingInvoiceReceipt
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
					<div className={styles.visual} aria-label="Sample journal entry">
						<SampleMark />
						<div className={styles.cardHead}>
							<strong>Journal entry</strong>
							<span>Invoice {invoice.documentNo}</span>
						</div>
						<table>
							<thead>
								<tr>
									<th scope="col">Account</th>
									<th scope="col">Debit</th>
									<th scope="col">Credit</th>
								</tr>
							</thead>
							<tbody>
								<tr>
									<td>Cash</td>
									<td>{money(invoice.netAmount)}</td>
									<td>—</td>
								</tr>
								<tr>
									<td>Sales</td>
									<td>—</td>
									<td>{money(invoice.vatableSales)}</td>
								</tr>
								<tr>
									<td>Output VAT</td>
									<td>—</td>
									<td>{money(invoice.outputVat)}</td>
								</tr>
							</tbody>
						</table>
						<p className={styles.sampleNote}>Sample entry. Not a posted company journal.</p>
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
							<span>{money(invoice.outputVat)}</span>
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
							<span className={styles.tileIcon} aria-hidden="true">
								<HugeiconsIcon icon={moduleIcons[module.slug as keyof typeof moduleIcons]} />
							</span>
							<strong>{module.shortTitle}</strong>
							<span>{oneLine(module.description)}</span>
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
							<span className={styles.tileIcon} aria-hidden="true">
								<HugeiconsIcon icon={card.icon} />
							</span>
							<strong>{card.title}</strong>
							<p>{card.detail}</p>
							{card.title === "Role-based access" ? (
								<ul className={styles.miniList} aria-label="Sample roles">
									<li>Sample · Accountant</li>
									<li>Sample · Company administrator</li>
								</ul>
							) : null}
							{card.title === "Audit trail" ? (
								<ul className={styles.miniList} aria-label="Sample audit rows">
									<li>Sample actor saved an invoice</li>
									<li>Sample source · recorded time</li>
								</ul>
							) : null}
							{card.title === "Cloud or on-premise" ? (
								<ul className={styles.miniList} aria-label="Documented deployment options">
									<li>Cloud installation</li>
									<li>On-premise installation</li>
									<li>Hybrid storage copies</li>
								</ul>
							) : null}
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
				<div>
					<h2 id="closing-title">Get your books BIR-ready</h2>
					<p>Set up your company workspace and prepare supported BIR form drafts for review.</p>
					<div className={styles.closingActions}>
						<Link href="/register">Get started</Link>
						<a href="mailto:inquiries@quanbyit.com?subject=Quanby%20Computerized%20Accounting%20System%20inquiry">
							Talk to our team
						</a>
					</div>
				</div>
				<article className={styles.card} aria-label="Sample receipt accent">
					<SampleMark />
					<div className={styles.cardHead}>
						<strong>Receipt</strong>
						<span>{landingInvoiceReceipt.documentNo}</span>
					</div>
					<p className={styles.cardMeta}>{landingInvoiceReceipt.customerName}</p>
					<p className={styles.cardTotal}>
						<span>Amount</span>
						<strong>{money(landingInvoiceReceipt.netAmount)}</strong>
					</p>
					<p className={styles.sampleNote}>Sample receipt. Not an issued tax document.</p>
				</article>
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
