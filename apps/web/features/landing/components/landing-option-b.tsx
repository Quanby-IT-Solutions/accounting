"use client"

import { useId, useState } from "react"
import Link from "next/link"
import {
	BookOpen,
	Building,
	ChartLineData01Icon,
	File01Icon,
	Invoice01Icon,
	NoteIcon,
	Shield01Icon,
	UserGroupIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

import { APP_ROLE_LABELS, QUANBY_APP_ROLES } from "@repo/contracts"
import { BIR_FORM_CODES } from "@repo/contracts/bir-filing"

import { ACCOUNTING_MODULES } from "@/features/accounting-fmis/accounting-modules"
import { findBirForm } from "@/features/accounting-fmis/bir-form-catalog"
import { upcomingBaseDeadlines } from "@/features/dashboard/lib/upcoming-bir-deadlines"

import { landingInvoiceReceipt } from "../lib/invoice-preview-data"
import styles from "./landing-option-b.module.css"

const formCount = BIR_FORM_CODES.length
const sampleDate = new Date(2026, 10, 4, 9)
const invoice = landingInvoiceReceipt

function money(value: number) {
	return `PHP ${value.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function SampleMark() {
	return <p className={styles.sample}>Sample</p>
}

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

const tabs = [
	{ id: "invoicing", label: "Invoicing" },
	{ id: "books", label: "Books" },
	{ id: "compliance", label: "Compliance" },
	{ id: "reports", label: "Reports" },
] as const

type TabId = (typeof tabs)[number]["id"]

export function HeroScene() {
	return (
		<div className={styles.sceneWrap}>
			<div
				id="scene"
				className={styles.canvas}
				aria-label="Sample path from a receipt to a BIR draft"
			>
				<article className={styles.flowCard}>
					<SampleMark />
					<h2>Capture source document</h2>
					<p className={styles.muted}>Sample official receipt</p>
					<dl>
						<div>
							<dt>Vendor</dt>
							<dd>Sample company</dd>
						</div>
						<div>
							<dt>TIN</dt>
							<dd>Sample TIN</dd>
						</div>
						<div>
							<dt>VATable sales</dt>
							<dd>{money(invoice.vatableSales)}</dd>
						</div>
						<div>
							<dt>VAT 12%</dt>
							<dd>{money(invoice.outputVat)}</dd>
						</div>
					</dl>
				</article>
				<span className={styles.arrow} aria-hidden="true">
					→
				</span>
				<article className={styles.flowCard}>
					<SampleMark />
					<h2>Journal entry</h2>
					<table>
						<tbody>
							<tr>
								<th scope="row">Debit Cash</th>
								<td>{money(invoice.netAmount)}</td>
							</tr>
							<tr>
								<th scope="row">Credit Sales</th>
								<td>{money(invoice.vatableSales)}</td>
							</tr>
							<tr>
								<th scope="row">Credit Output VAT</th>
								<td>{money(invoice.outputVat)}</td>
							</tr>
						</tbody>
					</table>
				</article>
				<span className={styles.arrow} aria-hidden="true">
					→
				</span>
				<article className={styles.flowCard}>
					<SampleMark />
					<p className={styles.goldBadge}>Auto-filled</p>
					<h2>BIR 2550Q</h2>
					<p className={styles.ok}>Balanced</p>
					<p className={styles.muted}>Sample draft for review. Not filed with BIR.</p>
				</article>
				<ul className={styles.floaters} aria-hidden="true">
					<li>OR extracted</li>
					<li>Posted to ledger</li>
					<li>Ready for review</li>
				</ul>
			</div>
			<ul className={styles.moduleStrip} aria-label="Workspace modules">
				{moduleSlugs.flatMap(slug => {
					const entry = ACCOUNTING_MODULES.find(item => item.slug === slug)
					return entry ? [<li key={entry.slug}>{entry.shortTitle}</li>] : []
				})}
			</ul>
		</div>
	)
}

function InvoicePanel() {
	return (
		<div className={styles.panelGrid}>
			<article className={styles.panel} aria-label="Sample invoice editor">
				<SampleMark />
				<div className={styles.panelHead}>
					<strong>Sales invoice {invoice.documentNo}</strong>
					<span className={styles.post}>Post</span>
				</div>
				<table>
					<thead>
						<tr>
							<th scope="col">Description</th>
							<th scope="col">Qty</th>
							<th scope="col">Amount</th>
						</tr>
					</thead>
					<tbody>
						<tr>
							<td>{invoice.description}</td>
							<td>{invoice.quantity}</td>
							<td>{money(invoice.grossAmount)}</td>
						</tr>
					</tbody>
				</table>
				<dl className={styles.split}>
					<div>
						<dt>VATable sales</dt>
						<dd>{money(invoice.vatableSales)}</dd>
					</div>
					<div>
						<dt>Output VAT</dt>
						<dd>{money(invoice.outputVat)}</dd>
					</div>
					<div>
						<dt>Total</dt>
						<dd>{money(invoice.netAmount)}</dd>
					</div>
				</dl>
				<p className={styles.note}>Sample editor. Posting is not available from this page.</p>
			</article>
			<article className={styles.panel} aria-label="Sample activity">
				<SampleMark />
				<h3>Activity</h3>
				<ol>
					<li>Sample receipt fields captured</li>
					<li>Sample journal lines prepared</li>
					<li>Ready for review</li>
				</ol>
			</article>
		</div>
	)
}

function BooksPanel() {
	return (
		<article className={styles.panel} aria-label="Sample journal and ledger">
			<SampleMark />
			<h3>Cash and sales</h3>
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
			<p className={styles.note}>Sample journal. Not a posted company book.</p>
		</article>
	)
}

function CompliancePanel() {
	return (
		<article className={styles.panel} aria-label="Sample BIR form draft">
			<SampleMark />
			<h3>BIR Form 2550Q draft</h3>
			<table>
				<tbody>
					<tr className={styles.filled}>
						<th scope="row">VATable sales</th>
						<td>{money(invoice.vatableSales)}</td>
					</tr>
					<tr className={styles.filled}>
						<th scope="row">Output VAT</th>
						<td>{money(invoice.outputVat)}</td>
					</tr>
					<tr>
						<th scope="row">Status</th>
						<td>Draft for review</td>
					</tr>
				</tbody>
			</table>
			<p className={styles.note}>
				Gold rows are sample values. Filing with BIR is a separate step.
			</p>
		</article>
	)
}

function ReportsPanel() {
	return (
		<article className={styles.panel} aria-label="Sample income statement lines">
			<SampleMark />
			<h3>Income statement lines</h3>
			<table>
				<tbody>
					<tr>
						<th scope="row">Sales</th>
						<td>{money(invoice.vatableSales)}</td>
					</tr>
					<tr>
						<th scope="row">Output VAT payable</th>
						<td>{money(invoice.outputVat)}</td>
					</tr>
				</tbody>
			</table>
			<p className={styles.note}>Sample statement lines from the demonstration invoice.</p>
		</article>
	)
}

function SystemTabs() {
	const baseId = useId()
	const [tab, setTab] = useState<TabId>("invoicing")
	return (
		<section id="overview" className={styles.section} aria-labelledby="system-title">
			<div className={styles.inner}>
				<h2 id="system-title">One system for your books.</h2>
				<p className={styles.lede}>From receipt to BIR filing, without the spreadsheets.</p>
				<div
					id="invoice"
					className={styles.tabList}
					role="tablist"
					aria-label="Product areas"
					onKeyDown={event => {
						if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return
						event.preventDefault()
						const index = tabs.findIndex(item => item.id === tab)
						const delta = event.key === "ArrowRight" ? 1 : -1
						const next = tabs[(index + delta + tabs.length) % tabs.length]
						if (!next) return
						setTab(next.id)
						document.getElementById(`${baseId}-${next.id}`)?.focus()
					}}
				>
					{tabs.map(item => (
						<button
							key={item.id}
							id={`${baseId}-${item.id}`}
							type="button"
							role="tab"
							aria-selected={tab === item.id}
							aria-controls={`${baseId}-panel-${item.id}`}
							tabIndex={tab === item.id ? 0 : -1}
							onClick={() => setTab(item.id)}
						>
							{item.label}
						</button>
					))}
				</div>
				<div
					role="tabpanel"
					id={`${baseId}-panel-${tab}`}
					aria-labelledby={`${baseId}-${tab}`}
					className={styles.tabPanel}
				>
					{tab === "invoicing" ? <InvoicePanel /> : null}
					{tab === "books" ? <BooksPanel /> : null}
					{tab === "compliance" ? <CompliancePanel /> : null}
					{tab === "reports" ? <ReportsPanel /> : null}
				</div>
			</div>
		</section>
	)
}

function Bento() {
	const deadlines = upcomingBaseDeadlines(["2550Q", "1601-C", "0619-E"], sampleDate)
	const forms = ["2550Q", "1601-C", "0619-E"].flatMap(code => {
		const entry = findBirForm(code)
		return entry ? [entry] : []
	})
	const bars = [42, 55, 48, 70, 64, 88]
	return (
		<section id="features" className={styles.section} aria-labelledby="bento-title">
			<div className={styles.inner}>
				<h2 id="bento-title" className={styles.srOnly}>
					Books, BIR drafts, numbers, deadlines, and the audit trail
				</h2>
				<div className={styles.bento}>
					<article className={styles.bentoCard}>
						<SampleMark />
						<h3>Books that stay balanced</h3>
						<p>Sample ledger lines for the demonstration invoice.</p>
						<table>
							<tbody>
								<tr>
									<th scope="row">Cash</th>
									<td>{money(invoice.netAmount)}</td>
								</tr>
								<tr>
									<th scope="row">Sales</th>
									<td>{money(invoice.vatableSales)}</td>
								</tr>
							</tbody>
						</table>
						<p className={styles.ok}>Balanced</p>
					</article>
					<article className={styles.bentoCard}>
						<SampleMark />
						<h3>BIR forms, drafted for you</h3>
						<ul className={styles.formStack}>
							{forms.map(form => (
								<li key={form.formNo}>
									<strong>{form.formNo}</strong>
									<span>{form.shortTitle}</span>
								</li>
							))}
						</ul>
					</article>
					<article className={styles.bentoCard}>
						<SampleMark />
						<h3>Know your numbers</h3>
						<p>Sample bars and collections line. Not company results.</p>
						<div className={styles.chart} aria-hidden="true">
							{bars.map(height => (
								<span key={height} style={{ height: `${height}%` }} />
							))}
							<i />
						</div>
					</article>
					<article className={styles.bentoCard}>
						<SampleMark />
						<h3>Never miss a deadline</h3>
						<p>Base statutory dates for a sample calendar-year, non-eFPS filer.</p>
						<ul className={styles.chips}>
							{deadlines.map(item => (
								<li key={item.formNo}>
									{item.dueLabel} · {item.formNo}
								</li>
							))}
						</ul>
					</article>
					<article className={styles.bentoCard}>
						<SampleMark />
						<h3>Every change on record</h3>
						<p>The audit trail can store the actor, time, and source that were available.</p>
						<ul className={styles.audit}>
							<li>Sample actor saved an invoice</li>
							<li>Sample source · recorded time</li>
						</ul>
					</article>
				</div>
			</div>
		</section>
	)
}

function Industries() {
	const tiles: { label: string; icon: IconSvgElement }[] = [
		{ label: "Retail", icon: Invoice01Icon },
		{ label: "Restaurants", icon: NoteIcon },
		{ label: "Services", icon: UserGroupIcon },
		{ label: "Distribution", icon: File01Icon },
		{ label: "Professionals", icon: BookOpen },
		{ label: "Multi-branch", icon: Building },
	]
	return (
		<section className={styles.navy} aria-labelledby="industries-title">
			<div className={styles.innerNavy}>
				<div>
					<h2 id="industries-title">Built for how Philippine businesses work.</h2>
					<p>
						Use one workspace for sales documents, the books, and supported BIR form drafts. Branch
						records are available when you maintain more than one location.
					</p>
				</div>
				<ul className={styles.industries}>
					{tiles.map(tile => (
						<li key={tile.label}>
							<HugeiconsIcon icon={tile.icon} aria-hidden="true" />
							{tile.label}
						</li>
					))}
					<li className={styles.formCount}>{formCount} BIR forms supported</li>
				</ul>
			</div>
		</section>
	)
}

function HowItWorks() {
	const steps = [
		{ title: "Capture the document", detail: `Sample invoice ${invoice.documentNo}` },
		{ title: "Review the journal", detail: "Debit cash, credit sales and VAT" },
		{ title: "Prepare the BIR draft", detail: "2550Q sample fields" },
		{ title: "Export for review", detail: "Filing stays a separate step" },
	]
	return (
		<section id="how-it-works" className={styles.section} aria-labelledby="steps-title">
			<div className={styles.inner}>
				<h2 id="steps-title">How it works</h2>
				<ol className={styles.steps}>
					{steps.map((step, index) => (
						<li key={step.title}>
							<span>{index + 1}</span>
							<strong>{step.title}</strong>
							<small>{step.detail}</small>
							<p className={styles.thumb}>Sample</p>
						</li>
					))}
				</ol>
			</div>
		</section>
	)
}

function Deployment() {
	return (
		<section className={styles.section} aria-labelledby="deploy-title">
			<div className={styles.inner}>
				<h2 id="deploy-title" className={styles.srOnly}>
					Deployment and access
				</h2>
				<ul className={styles.deploy}>
					<li>
						<strong>Cloud</strong>
						<p>Documented cloud installation.</p>
					</li>
					<li>
						<strong>On-premise</strong>
						<p>Documented on-premise installation.</p>
					</li>
					<li>
						<strong>Hybrid</strong>
						<p>Hybrid storage can keep local and S3 copies.</p>
					</li>
					<li>
						<strong>Role-based access</strong>
						<p>Assigned permissions decide which pages and actions are available.</p>
						<ul className={styles.roles}>
							{QUANBY_APP_ROLES.map(role => (
								<li key={role}>{APP_ROLE_LABELS[role]}</li>
							))}
						</ul>
					</li>
				</ul>
			</div>
		</section>
	)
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

function Faq() {
	const baseId = useId()
	const [open, setOpen] = useState(0)
	return (
		<section id="faqs" className={styles.section} aria-labelledby="faq-title">
			<div className={styles.faqGrid}>
				<div>
					<h2 id="faq-title">FAQ</h2>
					<p>Answers about the workspace, books, and BIR form drafts.</p>
				</div>
				<div className={styles.accordion}>
					{faqs.map((item, index) => {
						const expanded = open === index
						const panelId = `${baseId}-panel-${index}`
						const buttonId = `${baseId}-button-${index}`
						return (
							<div key={item.question}>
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
		<section id="get-started" className={styles.close} aria-labelledby="close-title">
			<div className={styles.closeInner}>
				<div>
					<h2 id="close-title">Get your books BIR-ready.</h2>
					<p>Create your company workspace and prepare supported BIR form drafts for review.</p>
					<div className={styles.closeActions}>
						<Link href="/register">Get started</Link>
						<a href="#scene">See the platform</a>
					</div>
				</div>
				<article aria-label="Sample receipt">
					<SampleMark />
					<strong>Receipt {invoice.documentNo}</strong>
					<p>{invoice.customerName}</p>
					<p>{money(invoice.netAmount)}</p>
					<small>Sample. Not an issued tax document.</small>
				</article>
			</div>
		</section>
	)
}

export function LandingOptionB() {
	return (
		<>
			<SystemTabs />
			<Bento />
			<Industries />
			<HowItWorks />
			<Deployment />
			<Faq />
			<Closing />
		</>
	)
}
