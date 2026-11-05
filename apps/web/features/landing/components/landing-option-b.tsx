"use client"

import { useId, useState } from "react"
import Link from "next/link"
import {
	BookOpen,
	Building,
	CloudServerIcon,
	File01Icon,
	Globe02Icon,
	Invoice01Icon,
	NoteIcon,
	ServerStack01Icon,
	ShieldUserIcon,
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
const sampleLines = [
	{ description: "Consulting service", qty: 1, amount: 400 },
	{ description: "Office supplies", qty: 1, amount: 250 },
	{ description: "Delivery", qty: 1, amount: 150 },
	{ description: "Software support", qty: 1, amount: 500 },
	{ description: "Training session", qty: 1, amount: 300 },
] as const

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
				<ul className={styles.floaters} aria-hidden="true">
					<li>OR extracted</li>
					<li>Posted to ledger</li>
					<li>Ready for review</li>
				</ul>
				<article className={`${styles.flowCard} ${styles.receipt}`}>
					<SampleMark />
					<h2>Capture source document</h2>
					<p className={styles.muted}>Sample official receipt · {invoice.documentNo}</p>
					<dl>
						<div>
							<dt>Vendor</dt>
							<dd>Sample company</dd>
						</div>
						<div>
							<dt>TIN</dt>
							<dd>Sample TIN</dd>
						</div>
						{sampleLines.map(line => (
							<div key={line.description}>
								<dt>{line.description}</dt>
								<dd>{money(line.amount)}</dd>
							</div>
						))}
						<div>
							<dt>VATable sales</dt>
							<dd>{money(invoice.vatableSales)}</dd>
						</div>
						<div>
							<dt>VAT 12%</dt>
							<dd>{money(invoice.outputVat)}</dd>
						</div>
						<div>
							<dt>Total</dt>
							<dd>{money(invoice.netAmount)}</dd>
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
							<tr>
								<th scope="row">Balance</th>
								<td>0.00</td>
							</tr>
						</tbody>
					</table>
					<p className={styles.note}>Sample cash receipt entry. Not a posted company journal.</p>
				</article>
				<span className={styles.arrow} aria-hidden="true">
					→
				</span>
				<article className={`${styles.flowCard} ${styles.birCard}`}>
					<SampleMark />
					<p className={styles.goldBadge}>Auto-filled</p>
					<h2>BIR 2550Q</h2>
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
							<tr className={styles.filled}>
								<th scope="row">Total amount</th>
								<td>{money(invoice.netAmount)}</td>
							</tr>
						</tbody>
					</table>
					<p className={styles.ok}>Balanced</p>
					<p className={styles.muted}>Sample draft for review. Not filed with BIR.</p>
				</article>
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
						{sampleLines.map(line => (
							<tr key={line.description}>
								<td>{line.description}</td>
								<td>{line.qty}</td>
								<td>{money(line.amount)}</td>
							</tr>
						))}
					</tbody>
				</table>
				<dl className={styles.totals}>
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
				<ol className={styles.timeline}>
					<li>
						<strong>Sample receipt fields captured</strong>
						<span>Source document {invoice.documentNo}</span>
					</li>
					<li>
						<strong>Sample journal lines prepared</strong>
						<span>Cash, sales, and output VAT</span>
					</li>
					<li>
						<strong>BIR draft fields filled</strong>
						<span>2550Q sample rows for review</span>
					</li>
					<li>
						<strong>Ready for review</strong>
						<span>Filing with BIR stays a separate step</span>
					</li>
				</ol>
			</article>
		</div>
	)
}

function BooksPanel() {
	const books = ["general-journal", "general-ledger", "financial-statements"].flatMap(slug => {
		const entry = ACCOUNTING_MODULES.find(item => item.slug === slug)
		return entry ? [entry] : []
	})
	return (
		<div className={styles.panelGrid}>
			<article className={styles.panel} aria-label="Sample journal and ledger">
				<SampleMark />
				<h3>Cash and sales</h3>
				<table>
					<thead>
						<tr>
							<th scope="col">Account</th>
							<th scope="col">Debit</th>
							<th scope="col">Credit</th>
							<th scope="col">Balance</th>
						</tr>
					</thead>
					<tbody>
						<tr>
							<td>Cash</td>
							<td>{money(invoice.netAmount)}</td>
							<td>—</td>
							<td>{money(invoice.netAmount)}</td>
						</tr>
						<tr>
							<td>Sales</td>
							<td>—</td>
							<td>{money(invoice.vatableSales)}</td>
							<td>{money(invoice.vatableSales)}</td>
						</tr>
						<tr>
							<td>Output VAT</td>
							<td>—</td>
							<td>{money(invoice.outputVat)}</td>
							<td>{money(invoice.outputVat)}</td>
						</tr>
						<tr>
							<td>Discount</td>
							<td>{money(invoice.discountAmount)}</td>
							<td>—</td>
							<td>{money(invoice.discountAmount)}</td>
						</tr>
						<tr>
							<td>Check</td>
							<td>{money(invoice.netAmount)}</td>
							<td>{money(invoice.netAmount)}</td>
							<td>0.00</td>
						</tr>
					</tbody>
				</table>
				<p className={styles.note}>Sample journal. Not a posted company book.</p>
			</article>
			<article className={styles.panel} aria-label="Books in the workspace">
				<SampleMark />
				<h3>Books in the workspace</h3>
				<ul className={styles.moduleList}>
					{books.map(entry => (
						<li key={entry.slug}>
							<strong>{entry.shortTitle}</strong>
							<span>{entry.description}</span>
						</li>
					))}
				</ul>
			</article>
		</div>
	)
}

function CompliancePanel() {
	const forms = ["2550Q", "1601-C", "0619-E"].flatMap(code => {
		const entry = findBirForm(code)
		return entry ? [entry] : []
	})
	return (
		<div className={styles.panelGrid}>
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
						<tr className={styles.filled}>
							<th scope="row">Total amount</th>
							<td>{money(invoice.netAmount)}</td>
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
			<article className={styles.panel} aria-label="Supported form drafts">
				<SampleMark />
				<h3>{formCount} supported form drafts</h3>
				<ul className={styles.formStack}>
					{forms.map(form => (
						<li key={form.formNo}>
							<strong>{form.formNo}</strong>
							<span>{form.shortTitle}</span>
						</li>
					))}
				</ul>
				<p className={styles.note}>
					Shown forms are part of the supported catalog. Not filed with BIR.
				</p>
			</article>
		</div>
	)
}

function ReportsPanel() {
	const reports = ["financial-statements", "bir-reports", "x-reading"].flatMap(slug => {
		const entry = ACCOUNTING_MODULES.find(item => item.slug === slug)
		return entry ? [entry] : []
	})
	return (
		<div className={styles.panelGrid}>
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
						<tr>
							<th scope="row">Discount</th>
							<td>{money(invoice.discountAmount)}</td>
						</tr>
						<tr>
							<th scope="row">Net amount</th>
							<td>{money(invoice.netAmount)}</td>
						</tr>
					</tbody>
				</table>
				<p className={styles.note}>Sample statement lines from the demonstration invoice.</p>
			</article>
			<article className={styles.panel} aria-label="Reports in the workspace">
				<SampleMark />
				<h3>Reports in the workspace</h3>
				<ul className={styles.moduleList}>
					{reports.map(entry => (
						<li key={entry.slug}>
							<strong>{entry.shortTitle}</strong>
							<span>{entry.description}</span>
						</li>
					))}
				</ul>
			</article>
		</div>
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
						if (
							!(event.target instanceof HTMLElement) ||
							event.target.getAttribute("role") !== "tab"
						)
							return
						const index = tabs.findIndex(item => item.id === tab)
						let nextIndex: number
						switch (event.key) {
							case "ArrowRight":
								nextIndex = (index + 1) % tabs.length
								break
							case "ArrowLeft":
								nextIndex = (index - 1 + tabs.length) % tabs.length
								break
							case "Home":
								nextIndex = 0
								break
							case "End":
								nextIndex = tabs.length - 1
								break
							default:
								return
						}
						event.preventDefault()
						const next = tabs[nextIndex]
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
					tabIndex={0}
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
	const bars = [28, 36, 32, 44, 40, 52, 48, 60, 58, 74]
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
						<p>Sample cash-account lines for the demonstration receipt.</p>
						<table>
							<thead>
								<tr>
									<th scope="col">Account</th>
									<th scope="col">Debit</th>
									<th scope="col">Credit</th>
									<th scope="col">Balance</th>
								</tr>
							</thead>
							<tbody>
								<tr>
									<td>Cash</td>
									<td>{money(invoice.netAmount)}</td>
									<td>—</td>
									<td>{money(invoice.netAmount)}</td>
								</tr>
								<tr>
									<td>Sales</td>
									<td>—</td>
									<td>{money(invoice.vatableSales)}</td>
									<td>{money(invoice.vatableSales)}</td>
								</tr>
								<tr>
									<td>Output VAT</td>
									<td>—</td>
									<td>{money(invoice.outputVat)}</td>
									<td>{money(invoice.outputVat)}</td>
								</tr>
								<tr>
									<td>Discount</td>
									<td>{money(invoice.discountAmount)}</td>
									<td>—</td>
									<td>{money(invoice.discountAmount)}</td>
								</tr>
								<tr>
									<td>Check</td>
									<td>{money(invoice.netAmount)}</td>
									<td>{money(invoice.netAmount)}</td>
									<td>0.00</td>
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
						<p>November 2026. Base dates for a sample non-eFPS filer.</p>
						<div className={styles.calendar} aria-hidden="true">
							{["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map(day => (
								<span key={day} className={styles.weekday}>
									{day}
								</span>
							))}
							{Array.from({ length: 30 }, (_, index) => index + 1).map(day => (
								<span key={day} className={day === 10 ? styles.dueDay : undefined}>
									{day}
								</span>
							))}
						</div>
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
							<li>
								<i>SA</i>
								<span>Sample actor saved invoice {invoice.documentNo}</span>
							</li>
							<li>
								<i>AA</i>
								<span>Sample source · recorded time</span>
							</li>
							<li>
								<i>SA</i>
								<span>Sample draft marked ready for review</span>
							</li>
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

function Thumb({ rows }: { rows: { label: string; value: string; gold?: boolean }[] }) {
	return (
		<div className={styles.thumb} aria-hidden="true">
			{rows.map(row => (
				<p key={row.label} className={row.gold ? styles.thumbGold : undefined}>
					<span>{row.label}</span>
					<span>{row.value}</span>
				</p>
			))}
		</div>
	)
}

function HowItWorks() {
	return (
		<section id="how-it-works" className={styles.section} aria-labelledby="steps-title">
			<div className={styles.inner}>
				<h2 id="steps-title">How it works</h2>
				<ol className={styles.steps}>
					<li>
						<span>1</span>
						<strong>Capture the document</strong>
						<small>Sample invoice {invoice.documentNo}</small>
						<Thumb
							rows={[
								...sampleLines.map(line => ({
									label: line.description,
									value: money(line.amount),
								})),
								{ label: "Total", value: money(invoice.netAmount) },
							]}
						/>
					</li>
					<li>
						<span>2</span>
						<strong>Review the journal</strong>
						<small>Debit cash, credit sales and VAT</small>
						<Thumb
							rows={[
								{ label: "Debit Cash", value: money(invoice.netAmount) },
								{ label: "Credit Sales", value: money(invoice.vatableSales) },
								{ label: "Credit Output VAT", value: money(invoice.outputVat) },
								{ label: "Balance", value: "0.00" },
							]}
						/>
					</li>
					<li>
						<span>3</span>
						<strong>Prepare the BIR draft</strong>
						<small>2550Q sample fields</small>
						<Thumb
							rows={[
								{ label: "VATable sales", value: money(invoice.vatableSales), gold: true },
								{ label: "Output VAT", value: money(invoice.outputVat), gold: true },
								{ label: "Total amount", value: money(invoice.netAmount), gold: true },
							]}
						/>
					</li>
					<li>
						<span>4</span>
						<strong>Export for review</strong>
						<small>Filing stays a separate step</small>
						<Thumb
							rows={[
								{ label: "Document", value: invoice.documentNo },
								{ label: "Form", value: "2550Q" },
								{ label: "Status", value: "Ready for review" },
							]}
						/>
					</li>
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
						<span className={styles.deployIcon}>
							<HugeiconsIcon icon={CloudServerIcon} aria-hidden="true" />
						</span>
						<strong>Cloud</strong>
						<p>The web workspace has a documented cloud installation.</p>
					</li>
					<li>
						<span className={styles.deployIcon}>
							<HugeiconsIcon icon={ServerStack01Icon} aria-hidden="true" />
						</span>
						<strong>On-premise</strong>
						<p>An on-premise installation is documented for the same workspace.</p>
					</li>
					<li>
						<span className={styles.deployIcon}>
							<HugeiconsIcon icon={Globe02Icon} aria-hidden="true" />
						</span>
						<strong>Hybrid</strong>
						<p>Hybrid storage can keep a local copy and an S3 copy.</p>
					</li>
					<li>
						<span className={styles.deployIcon}>
							<HugeiconsIcon icon={ShieldUserIcon} aria-hidden="true" />
						</span>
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
				<article className={styles.floatReceipt} aria-label="Sample receipt">
					<SampleMark />
					<strong>Receipt {invoice.documentNo}</strong>
					<p>{invoice.customerName}</p>
					<dl>
						{sampleLines.map(line => (
							<div key={line.description}>
								<dt>{line.description}</dt>
								<dd>{money(line.amount)}</dd>
							</div>
						))}
						<div>
							<dt>Total</dt>
							<dd>{money(invoice.netAmount)}</dd>
						</div>
					</dl>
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
