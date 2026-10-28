import type { CSSProperties } from "react"
import Link from "next/link"

import styles from "./accounting-sections.module.css"
import { CapabilityArtwork } from "./capability-artwork"
import { InvoiceShowcase } from "./invoice-showcase"

const pillars = [
	{
		artwork: "sales" as const,
		title: "POS & sales",
		description:
			"Record sales and customer collections with the invoice, payment and terminal details in one place.",
		capabilities: [
			"Sales invoices and payment receipts",
			"Customer, product and terminal records",
			"Discounts, voids and refunds",
		],
	},
	{
		artwork: "accounting" as const,
		title: "Computerized accounting",
		description:
			"Keep source documents connected to the books and reports your accounting team works with.",
		capabilities: [
			"Journals and the general ledger",
			"Trial balance and financial statements",
			"Source references and recorded activity",
		],
	},
	{
		artwork: "bir" as const,
		title: "BIR form preparation",
		description:
			"Prepare supported tax reports and forms using company details and accounting records for review.",
		capabilities: [
			"Company and taxpayer information",
			"Supported BIR reports and forms",
			"Review and export options",
		],
	},
]

const capabilities = [
	{
		artwork: "records" as const,
		title: "Sales & purchases",
		description:
			"Create customer and supplier invoices with line items, tax details and supporting references.",
	},
	{
		artwork: "payments" as const,
		title: "Collections & payables",
		description:
			"Record customer payments, manage AP vouchers and follow the remaining balance on an invoice.",
	},
	{
		artwork: "books" as const,
		title: "Books of accounts",
		description:
			"Review sales, purchases, cash receipts and cash disbursement journals alongside the general ledger.",
	},
	{
		artwork: "statements" as const,
		title: "Financial statements",
		description:
			"Prepare income statements, balance sheets and cash flow statements, with review and supported exports.",
	},
	{
		artwork: "setup" as const,
		title: "Company setup",
		description:
			"Maintain your chart of accounts, opening balances, tax settings, customers and suppliers.",
	},
	{
		artwork: "team" as const,
		title: "Team & audit trail",
		description:
			"Assign company access and review recorded activity with the available actor, time and source details.",
	},
]

const process = [
	{
		title: "Set up your company",
		description:
			"Enter company details, configure accounts and taxes, and assign access to your team.",
	},
	{
		title: "Record transactions",
		description:
			"Create sales and supplier invoices, record payments and review each record’s posting status.",
	},
	{
		title: "Review and report",
		description:
			"Review the books, prepare financial and supported BIR reports, and export the outputs you need.",
	},
]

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

function Arrow() {
	return <span aria-hidden="true">→</span>
}

function RuledLines({
	x,
	y,
	width,
	count = 3,
}: {
	x: number
	y: number
	width: number
	count?: number
}) {
	return (
		<g className={styles.artRule}>
			{Array.from({ length: count }, (_, index) => (
				<path key={index} d={`M${x} ${y + index * 13}h${width}`} />
			))}
		</g>
	)
}

function PillarArtwork({ kind }: { kind: "sales" | "accounting" | "bir" }) {
	const paperId = `accounting-${kind}-paper`
	const edgeId = `accounting-${kind}-edge`
	const backingId = `accounting-${kind}-backing`
	const shadowId = `accounting-${kind}-shadow`
	const materialStyle = {
		"--art-paper-fill": `url(#${paperId})`,
		"--art-paper-edge": `url(#${edgeId})`,
		"--art-paper-backing": `url(#${backingId})`,
		"--art-paper-shadow": `url(#${shadowId})`,
	} as CSSProperties

	return (
		<div className={styles.pillarVisual} aria-hidden="true">
			<svg
				viewBox="0 0 360 236"
				width="360"
				height="236"
				fill="none"
				focusable="false"
				style={materialStyle}
			>
				<defs>
					<linearGradient id={paperId} x1="0" y1="0" x2="0.9" y2="1">
						<stop offset="0" stopColor="var(--art-paper-light)" />
						<stop offset="0.58" stopColor="var(--art-paper-mid)" />
						<stop offset="1" stopColor="var(--art-paper-low)" />
					</linearGradient>
					<linearGradient id={edgeId} x1="0" y1="0" x2="0.7" y2="1">
						<stop
							offset="0"
							stopColor="color-mix(in oklch, var(--primary) 17%, var(--landing-bg))"
						/>
						<stop offset="0.45" stopColor="var(--art-line)" />
						<stop
							offset="1"
							stopColor="color-mix(in oklch, var(--primary) 36%, var(--landing-line))"
						/>
					</linearGradient>
					<linearGradient id={backingId} x1="0" y1="0" x2="1" y2="1">
						<stop offset="0" stopColor="var(--art-backing-light)" />
						<stop offset="1" stopColor="var(--art-backing-low)" />
					</linearGradient>
					<filter
						id={shadowId}
						x="-25%"
						y="-20%"
						width="160%"
						height="165%"
						colorInterpolationFilters="sRGB"
					>
						<feDropShadow
							dx="0"
							dy="2"
							stdDeviation="2"
							floodColor="var(--primary)"
							floodOpacity="0.07"
						/>
						<feDropShadow
							dx="1"
							dy="8"
							stdDeviation="8"
							floodColor="var(--foreground)"
							floodOpacity="0.07"
						/>
					</filter>
				</defs>
				<ellipse className={styles.artGround} cx="180" cy="205" rx="119" ry="10" />
				<path className={styles.artGuide} d="M22 37V22h15m286 0h15v15M22 199v15h15m286 0h15v-15" />
				{kind === "sales" ? (
					<>
						<path className={styles.artConnector} d="M112 197v16h136v-28M242 191l6-6 6 6" />
						<rect className={styles.artPaperBack} x="49" y="32" width="159" height="169" rx="6" />
						<rect className={styles.artPaper} x="41" y="24" width="159" height="169" rx="6" />
						<path className={styles.artAccentRule} d="M58 45h20" />
						<text className={styles.artTitle} x="58" y="68">
							Invoice
						</text>
						<RuledLines x={58} y={84} width={122} count={2} />
						<path className={styles.artRule} d="M58 114h122m-122 22h122m-122 22h122M139 114v44" />
						<rect className={styles.artField} x="58" y="119" width="42" height="10" rx="2" />
						<rect className={styles.artField} x="58" y="141" width="58" height="10" rx="2" />
						<path className={styles.artRule} d="M146 175h34" />
						<rect className={styles.artPaperBack} x="185" y="82" width="134" height="115" rx="6" />
						<rect className={styles.artPaper} x="178" y="75" width="134" height="115" rx="6" />
						<text className={styles.artTitle} x="194" y="101">
							Collection
						</text>
						<path className={styles.artAccentRule} d="M194 113h100" />
						<RuledLines x={194} y={131} width={100} count={2} />
						<rect className={styles.artField} x="194" y="157" width="64" height="15" rx="2" />
					</>
				) : kind === "accounting" ? (
					<>
						<path className={styles.artConnector} d="M106 183v27h148v-27m-6 6 6-6 6 6" />
						<rect className={styles.artPaperBack} x="41" y="40" width="286" height="145" rx="6" />
						<rect className={styles.artPaper} x="33" y="32" width="286" height="145" rx="6" />
						<path className={styles.artAccentRule} d="M50 52h22" />
						<text className={styles.artTitle} x="83" y="56">
							General ledger
						</text>
						<path
							className={styles.artRule}
							d="M33 70h286M182 70v107m63-107v107M33 98h286m-286 26h286m-286 26h286"
						/>
						<text className={styles.artSmallLabel} x="50" y="88">
							Account
						</text>
						<text className={styles.artSmallLabel} x="197" y="88">
							Debit
						</text>
						<text className={styles.artSmallLabel} x="261" y="88">
							Credit
						</text>
						<path className={styles.artRule} d="M50 111h87m-87 26h108m-108 26h65" />
						<rect className={styles.artField} x="196" y="106" width="34" height="10" rx="2" />
						<rect className={styles.artField} x="260" y="132" width="39" height="10" rx="2" />
						<path className={styles.artAccentRule} d="M196 163h34m30 0h39" />
						<path className={styles.artRule} d="M137 203v14m21-14v14m21-14v14m21-14v14m21-14v14" />
					</>
				) : (
					<>
						<rect className={styles.artPaperBack} x="43" y="35" width="140" height="165" rx="6" />
						<rect className={styles.artPaper} x="35" y="27" width="140" height="165" rx="6" />
						<text className={styles.artSmallLabel} x="50" y="48">
							BIR FORM
						</text>
						<text className={styles.artFormNumber} x="50" y="72">
							2550Q
						</text>
						<path className={styles.artAccentRule} d="M50 84h109" />
						<RuledLines x={50} y={101} width={109} count={3} />
						<rect className={styles.artField} x="50" y="145" width="109" height="28" rx="2" />
						<rect className={styles.artPaperBack} x="117" y="53" width="140" height="165" rx="6" />
						<rect className={styles.artPaper} x="109" y="45" width="140" height="165" rx="6" />
						<text className={styles.artSmallLabel} x="124" y="66">
							BIR FORM
						</text>
						<text className={styles.artFormNumber} x="124" y="90">
							1701Q
						</text>
						<path className={styles.artAccentRule} d="M124 102h109" />
						<RuledLines x={124} y={119} width={109} count={3} />
						<rect className={styles.artField} x="124" y="163" width="109" height="28" rx="2" />
						<rect className={styles.artPaperBack} x="191" y="74" width="140" height="145" rx="6" />
						<rect className={styles.artPaper} x="183" y="66" width="140" height="145" rx="6" />
						<text className={styles.artSmallLabel} x="198" y="87">
							BIR FORM
						</text>
						<text className={styles.artFormNumber} x="198" y="111">
							0605
						</text>
						<path className={styles.artAccentRule} d="M198 123h109" />
						<RuledLines x={198} y={140} width={109} count={2} />
						<rect className={styles.artField} x="198" y="169" width="109" height="23" rx="2" />
						<path className={styles.artRule} d="M231 169v23m38-23v23" />
					</>
				)}
			</svg>
		</div>
	)
}

export function AccountingSections() {
	return (
		<>
			<section id="overview" className={styles.section} aria-labelledby="accounting-overview-title">
				<div className={styles.container}>
					<div className={styles.sectionHeading} data-landing-reveal="">
						<h2 id="accounting-overview-title">Sales, accounting and tax preparation.</h2>
						<p>
							A shared workspace for daily transactions, the books behind them and the reports your
							business needs.
						</p>
					</div>
					<div className={styles.pillars}>
						{pillars.map(pillar => (
							<article key={pillar.title} className={styles.pillar} data-landing-reveal="">
								<PillarArtwork kind={pillar.artwork} />
								<div className={styles.pillarCopy}>
									<h3>{pillar.title}</h3>
									<p>{pillar.description}</p>
									<ul>
										{pillar.capabilities.map(capability => (
											<li key={capability}>{capability}</li>
										))}
									</ul>
								</div>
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
					<div
						className={`${styles.sectionHeading} ${styles.featuresHeading}`}
						data-landing-reveal=""
					>
						<h2 id="accounting-features-title">The accounting work, connected.</h2>
						<p>
							Maintain your everyday records and follow their accounting context through review and
							reporting.
						</p>
					</div>
					<div className={styles.capabilities}>
						{capabilities.map(capability => (
							<article
								key={capability.title}
								className={styles.capability}
								data-kind={capability.artwork}
								data-landing-reveal=""
								aria-labelledby={`capability-${capability.artwork}-title`}
							>
								<div className={styles.capabilityVisual}>
									<CapabilityArtwork kind={capability.artwork} />
								</div>
								<div className={styles.capabilityCopy}>
									<h3 id={`capability-${capability.artwork}-title`}>{capability.title}</h3>
									<p>{capability.description}</p>
								</div>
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
				<div className={styles.container}>
					<div className={styles.sectionHeading} data-landing-reveal="">
						<h2 id="accounting-process-title">A straightforward accounting workflow.</h2>
						<p>
							Start with your company setup, record your transactions and review the resulting books
							and reports.
						</p>
					</div>
					<ol className={styles.processList}>
						{process.map(step => (
							<li key={step.title} data-landing-reveal="">
								<span className={styles.processNode} aria-hidden="true" />
								<h3>{step.title}</h3>
								<p>{step.description}</p>
							</li>
						))}
					</ol>
					<div className={styles.processFoot} data-landing-reveal="">
						<Link href="/register" className={styles.textLink}>
							Create your account <Arrow />
						</Link>
						<a href="mailto:inquiries@quanbyit.com" className={styles.textLink}>
							Discuss your requirements <Arrow />
						</a>
					</div>
				</div>
			</section>

			<section id="faqs" className={styles.section} aria-labelledby="accounting-faq-title">
				<div className={styles.container}>
					<div className={styles.faqLayout}>
						<div className={styles.faqIntro} data-landing-reveal="">
							<h2 id="accounting-faq-title">
								Questions about Quanby Computerized Accounting System.
							</h2>
							<p>More about the workspace, reporting and getting started.</p>
							<a href="mailto:inquiries@quanbyit.com" className={styles.textLink}>
								Contact our team <Arrow />
							</a>
						</div>
						<div className={styles.faqList}>
							{faqs.map(faq => (
								<details key={faq.question} className={styles.faqItem} data-landing-reveal="">
									<summary>
										<span>{faq.question}</span>
										<span className={styles.faqPlus} aria-hidden="true" />
									</summary>
									<p>{faq.answer}</p>
								</details>
							))}
						</div>
					</div>
				</div>
			</section>
		</>
	)
}
