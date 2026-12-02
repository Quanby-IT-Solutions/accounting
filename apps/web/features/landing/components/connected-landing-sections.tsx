"use client"

import { useState } from "react"
import Image from "next/image"

import {
	BIR_FORM_CATALOG,
	birFormAutomationLabel,
} from "@/features/accounting-fmis/bir-form-catalog"

import styles from "./connected-landing-sections.module.css"

const benefits = [
	{
		title: "Enter it once. Keep it connected.",
		copy: "Carry reviewed transactions into your journals and ledger, with the source records close at hand.",
		icon: "connect",
	},
	{
		title: "Know what’s still unpaid.",
		copy: "See outstanding customer balances and supplier payables so the next follow-up has a clear starting point.",
		icon: "balance",
	},
	{
		title: "Make review part of the routine.",
		copy: "Check transaction details, trace entries, and generate reports from an organized set of books.",
		icon: "review",
	},
] as const

const capabilities = [
	{
		title: "Sales and collections",
		copy: "Create invoices, record collections, and keep customer balances in view.",
		detail: "From invoice to payment, keep the customer’s record together.",
		tags: ["Sales invoices", "Customer balances", "Collections"],
		image: "/landing/invoice-template-page.png",
		alt: "Actual Quanby E-Invoicing invoice template editor with a sample sales invoice and live document preview.",
	},
	{
		title: "Purchases and payables",
		copy: "Record supplier invoices and payments, with a clearer view of what you owe.",
		detail: "Keep supplier documents and purchase records connected to your books.",
		tags: ["Supplier invoices", "Payables", "Payment records"],
		image: "/landing/purchases-page.png",
		alt: "Actual Quanby E-Invoicing purchases book showing demonstration supplier names, invoice references, and purchase totals.",
	},
	{
		title: "Books of accounts",
		copy: "Review journals, trace ledger entries, and check your trial balance.",
		detail: "Follow the entries behind a balance, all the way back to the transaction.",
		tags: ["Journals", "General ledger", "Trial balance"],
		image: "/landing/books-page.png",
		alt: "Actual Quanby E-Invoicing sales book journal showing demonstration sales records and totals.",
	},
	{
		title: "Financial reports",
		copy: "Generate the statements you need to understand your business and review the period.",
		detail: "Turn your accounting records into a useful view of business performance.",
		tags: ["Income statement", "Balance sheet", "Cash flow"],
		image: "/landing/dashboard-page.png",
		alt: "Actual Quanby E-Invoicing dashboard overview with demonstration sales analytics and outstanding balances.",
	},
]

const workflow = [
	{
		title: "Source document",
		caption: "Start with the sale",
		copy: "Keep the invoice and its transaction details together. This example is a VAT-inclusive service sale on account.",
		label: "SALES INVOICE",
		rows: [
			["Customer", "Sample customer"],
			["Service fee", "₱10,000.00"],
			["Output VAT", "₱1,200.00"],
		],
		totalLabel: "Invoice total",
		total: "₱11,200.00",
	},
	{
		title: "Recorded transaction",
		caption: "Review, then post",
		copy: "Check the customer, accounts, amounts, and source document before posting. The sale remains unpaid until a collection is recorded.",
		label: "SALES RECORD",
		rows: [
			["Document", "DEMO-SI-001"],
			["Payment terms", "On account"],
			["Review", "Ready to post"],
		],
		totalLabel: "Customer balance",
		total: "₱11,200.00",
	},
	{
		title: "Journal and ledger",
		caption: "Follow the entry",
		copy: "The posted sale connects to the journal and ledger. Debits and credits balance, while the customer’s receivable remains visible.",
		label: "JOURNAL ENTRY",
		rows: [
			["Debit · Accounts receivable", "₱11,200.00"],
			["Credit · Sales", "₱10,000.00"],
			["Credit · Output VAT", "₱1,200.00"],
		],
		totalLabel: "Debit / credit difference",
		total: "₱0.00",
	},
	{
		title: "Report or BIR draft",
		caption: "Bring the period into view",
		copy: "Generate financial reports or prepare a supported BIR draft using the relevant records. Review the period totals before exporting.",
		label: "2550Q DRAFT · SAMPLE CONTRIBUTION",
		rows: [
			["VATable sales", "₱10,000.00"],
			["Output VAT", "₱1,200.00"],
			["Status", "For review"],
		],
		totalLabel: "Official filing",
		total: "Separate step",
	},
]

const audiences = [
	{
		title: "Business owners",
		copy: "Keep sight of sales, unpaid balances, and the reports that help you ask better questions.",
	},
	{
		title: "Accountants",
		copy: "Trace entries through the books and prepare financial reports and supported BIR drafts for review.",
	},
	{
		title: "Accounting teams",
		copy: "Work with shared company records, assigned access, and a record of activity.",
	},
]

function Arrow() {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.6"
			strokeLinecap="round"
			aria-hidden="true"
		>
			<path d="M4 12h16m-6-6 6 6-6 6" />
		</svg>
	)
}
function Icon({ kind }: { kind: string }) {
	return (
		<svg
			viewBox="0 0 32 32"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.3"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			{kind === "connect" ? (
				<>
					<rect x="3" y="5" width="9" height="9" rx="2" />
					<rect x="20" y="18" width="9" height="9" rx="2" />
					<path d="M12 9h9v9M7 14v9h13" />
				</>
			) : kind === "balance" ? (
				<>
					<path d="M5 8h22M16 5v22M9 27h14M8 8 3 19h10L8 8Zm16 0-5 11h10L24 8Z" />
				</>
			) : (
				<>
					<path d="M24 17v10H6V5h12l6 6v2M18 5v7h6" />
					<path d="m14 19 4 4L29 12M10 12h4M10 16h2" />
				</>
			)}
		</svg>
	)
}

export function ConnectedLandingSections() {
	const [activeStep, setActiveStep] = useState(0)
	const [activeCapability, setActiveCapability] = useState(0)
	const step = workflow[activeStep]!
	const capability = capabilities[activeCapability]!
	return (
		<>
			<section id="overview" className={styles.section} aria-labelledby="benefits-title">
				<div className={styles.inner}>
					<div className={styles.sectionHeading} data-landing-reveal="">
						<p className={styles.eyebrow}>01 / A clearer working day</p>
						<h2 id="benefits-title">
							Less re-encoding.
							<br />
							Clearer books. Better visibility.
						</h2>
					</div>
					<div className={styles.benefits}>
						{benefits.map((benefit, index) => (
							<article key={benefit.title} data-landing-reveal="">
								<span className={styles.lineIcon}>
									<Icon kind={benefit.icon} />
								</span>
								<span className={styles.index}>0{index + 1}</span>
								<h3>{benefit.title}</h3>
								<p>{benefit.copy}</p>
							</article>
						))}
					</div>
				</div>
			</section>

			<section
				id="how-it-works"
				className={`${styles.section} ${styles.workflowSection}`}
				aria-labelledby="workflow-title"
			>
				<div className={styles.inner}>
					<div className={styles.splitHeading} data-landing-reveal="">
						<div>
							<p className={styles.eyebrow}>02 / One sale. A connected story.</p>
							<h2 id="workflow-title">
								Follow a transaction
								<br />
								through your books.
							</h2>
						</div>
						<p>
							See how an example service sale moves from a source document to an entry, then into
							the bigger picture.
						</p>
					</div>
					<div
						className={styles.stepButtons}
						role="group"
						aria-label="Explore the transaction workflow"
					>
						{workflow.map((item, index) => (
							<button
								type="button"
								key={item.title}
								aria-pressed={activeStep === index}
								aria-controls="workflow-example"
								onClick={() => setActiveStep(index)}
							>
								<span>0{index + 1}</span>
								<strong>{item.title}</strong>
								<Arrow />
							</button>
						))}
					</div>
					<div
						id="workflow-example"
						className={styles.workflowExample}
						aria-live="polite"
						aria-atomic="true"
					>
						<div className={styles.workflowCopy}>
							<span className={styles.exampleLabel}>
								ILLUSTRATIVE WORKFLOW · DEMONSTRATION DATA
							</span>
							<p className={styles.bigStep}>
								0{activeStep + 1}
								<span>/ 04</span>
							</p>
							<h3>{step.caption}</h3>
							<p>{step.copy}</p>
							<span className={styles.exampleFoot}>
								One example transaction. Actual reports use the relevant period’s records.
							</span>
						</div>
						<div className={styles.document}>
							<div className={styles.documentHead}>
								<span className={styles.documentLogo}>
									Q<span>.</span>
								</span>
								<span>
									QUANBY
									<br />
									<small>DEMONSTRATION COMPANY</small>
								</span>
								<span className={styles.sampleBadge}>Sample</span>
							</div>
							<p className={styles.documentLabel}>{step.label}</p>
							<div className={styles.documentRef}>
								<span>DEMO-SI-001</span>
								<span>Service sale on account</span>
							</div>
							<dl>
								{step.rows.map(([label, value]) => (
									<div key={label}>
										<dt>{label}</dt>
										<dd>{value}</dd>
									</div>
								))}
							</dl>
							<div className={styles.documentTotal}>
								<span>{step.totalLabel}</span>
								<strong>{step.total}</strong>
							</div>
							<div className={styles.documentNote}>
								<span aria-hidden="true">↳</span>Connected records. Ready for your review.
							</div>
						</div>
					</div>
				</div>
			</section>

			<section id="features" className={styles.section} aria-labelledby="capabilities-title">
				<div className={styles.inner}>
					<div className={styles.splitHeading} data-landing-reveal="">
						<div>
							<p className={styles.eyebrow}>03 / Meet your workspace</p>
							<h2 id="capabilities-title">
								Your daily accounting,
								<br />
								in one place.
							</h2>
						</div>
						<p>Start with the task in front of you. Keep the rest of your accounting connected.</p>
					</div>
					<div className={styles.capabilityGrid}>
						<div
							className={styles.capabilityButtons}
							role="group"
							aria-label="Choose a product area"
						>
							{capabilities.map((item, index) => (
								<button
									key={item.title}
									type="button"
									aria-pressed={activeCapability === index}
									aria-controls="capability-preview"
									onClick={() => setActiveCapability(index)}
								>
									<span className={styles.capabilityNumber}>0{index + 1}</span>
									<span>
										<strong>{item.title}</strong>
										<span>{item.copy}</span>
									</span>
									<Arrow />
								</button>
							))}
						</div>
						<div
							id="capability-preview"
							className={styles.capabilityPreview}
							aria-live="polite"
							aria-atomic="true"
						>
							<div className={styles.previewHead}>
								<span>IN THE WORKSPACE</span>
								<span>0{activeCapability + 1} / 04</span>
							</div>
							<h3>{capability.detail}</h3>
							<ul>
								{capability.tags.map(tag => (
									<li key={tag}>{tag}</li>
								))}
							</ul>
							<figure>
								<Image
									src={capability.image}
									alt={capability.alt}
									width={1600}
									height={1100}
									sizes="(max-width: 800px) 90vw, 55vw"
								/>
								<figcaption>
									{activeCapability === 3 ? "Dashboard overview" : "Product preview"} ·
									demonstration data
								</figcaption>
							</figure>
						</div>
					</div>
				</div>
			</section>

			<section
				id="bir-preparation"
				className={`${styles.section} ${styles.birSection}`}
				aria-labelledby="bir-title"
			>
				<div className={styles.inner}>
					<div className={styles.birHeading} data-landing-reveal="">
						<div>
							<p className={styles.eyebrow}>04 / Built around Philippine accounting</p>
							<h2 id="bir-title">
								Prepare BIR form drafts
								<br />
								from your accounting records.
							</h2>
							<p>
								Bring your records into the preparation process. Review a draft, preview the form,
								and export it for the next step.
							</p>
						</div>
						<div className={styles.formCount}>
							<strong>
								{BIR_FORM_CATALOG.length}
								<span>↗</span>
							</strong>
							<span>
								SUPPORTED
								<br />
								BIR FORM DRAFTS
							</span>
						</div>
					</div>
					<div className={styles.birTools}>
						<article>
							<span>01</span>
							<h3>Prepare and preview</h3>
							<p>
								2550Q draws from accounting records. 2551Q depends on configuration, and 0605 can
								use report-linked amounts. Other forms need manual entry.
							</p>
						</article>
						<article>
							<span>02</span>
							<h3>Review and export</h3>
							<p>
								Check the draft and its supporting records, then export the form. Availability of a
								template does not mean every field is filled automatically.
							</p>
						</article>
						<article>
							<span>03</span>
							<h3>See deadline information</h3>
							<p>
								Use base due-date information to plan your work. Check applicable BIR announcements,
								filing channels, and extensions for your company.
							</p>
						</article>
					</div>
					<div className={styles.draftPreview}>
						<figure>
							<div className={styles.draftPreviewLabel}>
								<span>2550Q / DRAFT REVIEW</span>
								<span>DEMO DATA</span>
							</div>
							<Image
								src="/landing/bir-draft-fields.png"
								alt="Actual Quanby E-Invoicing 2550Q draft fields with demonstration VATable sales of 10,000 pesos and output VAT of 1,200 pesos."
								width={440}
								height={238}
								sizes="(max-width: 560px) 80vw, 440px"
							/>
							<figcaption>Actual draft review screen · demonstration data</figcaption>
						</figure>
						<div>
							<span className={styles.draftTag}>A closer look at preparation</span>
							<h3>The records behind your draft.</h3>
							<p>
								Review the sales and output tax fields alongside your supporting records. Check the
								remaining fields and adjustments before you export.
							</p>
							<span className={styles.draftStatus}>Draft for review · not an official filing</span>
						</div>
					</div>
					<details className={styles.formCatalog}>
						<summary>
							<span>Explore all {BIR_FORM_CATALOG.length} supported forms</span>
							<span aria-hidden="true">+</span>
						</summary>
						<ul>
							{BIR_FORM_CATALOG.map(form => (
								<li key={form.slug}>
									<strong>{form.formNo}</strong>
									<span>{form.shortTitle}</span>
									<small>{birFormAutomationLabel(form.formNo)}</small>
								</li>
							))}
						</ul>
					</details>
					<div className={styles.reviewNotice}>
						<span aria-hidden="true">↳</span>
						<p>
							<strong>Preparation, review, and official filing are separate steps.</strong> Quanby
							E-Invoicing creates drafts for review. Exporting a form does not submit it to BIR or
							complete a tax payment.
						</p>
					</div>
				</div>
			</section>

			<section id="who-its-for" className={styles.section} aria-labelledby="audience-title">
				<div className={styles.inner}>
					<div className={styles.sectionHeading} data-landing-reveal="">
						<p className={styles.eyebrow}>05 / Different roles. Shared records.</p>
						<h2 id="audience-title">
							Built for business owners
							<br />
							and the people who keep their books.
						</h2>
					</div>
					<div className={styles.audiences}>
						{audiences.map((item, index) => (
							<article key={item.title} data-landing-reveal="">
								<span className={styles.personIcon} aria-hidden="true">
									<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.2">
										<circle cx="20" cy="13" r="5" />
										<path d="M10 32v-4a10 10 0 0 1 20 0v4M6 35h28" />
										{index === 1 && <path d="M28 23h8v11h-8zM30 27h4M30 30h4" />}
										{index === 2 && (
											<path d="M5 16a4 4 0 0 1 4 4M3 31v-4a7 7 0 0 1 5-7M35 16a4 4 0 0 0-4 4M37 31v-4a7 7 0 0 0-5-7" />
										)}
									</svg>
								</span>
								<h3>{item.title}</h3>
								<p>{item.copy}</p>
							</article>
						))}
					</div>
					<div className={styles.industryStrip}>
						<span>FITS THE WAY YOU WORK</span>
						<div>
							<p>
								<strong>Services</strong>Invoices &amp; collections
							</p>
							<p>
								<strong>Retail</strong>Sales &amp; payment records
							</p>
							<p>
								<strong>Distribution</strong>Purchases &amp; payables
							</p>
							<p>
								<strong>Multiple branches</strong>Branch-linked records
							</p>
						</div>
					</div>
				</div>
			</section>

			<section
				id="team-access"
				className={`${styles.section} ${styles.teamSection}`}
				aria-labelledby="team-title"
			>
				<div className={styles.inner}>
					<div className={styles.splitHeading} data-landing-reveal="">
						<div>
							<p className={styles.eyebrow}>06 / Made for working together</p>
							<h2 id="team-title">
								Organized records.
								<br />
								Accountable teams.
							</h2>
						</div>
						<p>
							Give people the access their work calls for, with company records and activity in
							view.
						</p>
					</div>
					<div className={styles.teamGrid}>
						<div className={styles.accessList}>
							<article>
								<span>01</span>
								<div>
									<h3>Assigned permissions</h3>
									<p>Control which pages and actions each team member can use.</p>
								</div>
							</article>
							<article>
								<span>02</span>
								<div>
									<h3>Company access</h3>
									<p>Keep each user’s work within their assigned company’s records.</p>
								</div>
							</article>
							<article>
								<span>03</span>
								<div>
									<h3>An activity trail</h3>
									<p>Review recorded activity with the available user, time, and source details.</p>
								</div>
							</article>
						</div>
						<div className={styles.deployment}>
							<p className={styles.eyebrow}>Choose where you work</p>
							<article>
								<span aria-hidden="true">↗</span>
								<div>
									<h3>In the cloud</h3>
									<p>
										Access a hosted workspace through the web. Discuss hosting, backups, and support
										with Quanby.
									</p>
								</div>
							</article>
							<article>
								<span aria-hidden="true">⌂</span>
								<div>
									<h3>On your premises</h3>
									<p>
										Run Quanby E-Invoicing on your own server and local network. Your team needs
										access to that server to use the workspace.
									</p>
								</div>
							</article>
							<a href="#pricing">
								Talk through your deployment options
								<Arrow />
							</a>
						</div>
					</div>
				</div>
			</section>

			<section id="product-in-practice" className={styles.section} aria-labelledby="proof-title">
				<div className={`${styles.inner} ${styles.proofGrid}`}>
					<figure className={styles.proofImage} data-landing-reveal="">
						<div className={styles.previewHead}>
							<span>THE PRODUCT IN PRACTICE</span>
							<span>DEMO COMPANY</span>
						</div>
						<Image
							src="/landing/invoice-template-page.png"
							alt="Actual Quanby E-Invoicing invoice template editor displaying a sample company’s invoice settings beside its document preview."
							width={1600}
							height={1320}
							sizes="(max-width: 800px) 90vw, 50vw"
						/>
						<figcaption>Actual invoice template editor · demonstration data</figcaption>
					</figure>
					<div className={styles.proofCopy} data-landing-reveal="">
						<p className={styles.eyebrow}>07 / See the work, not just the promise</p>
						<h2 id="proof-title">
							A closer look
							<br />
							at your next workday.
						</h2>
						<p>
							Set up your company’s invoice template, review the document preview, and use it in
							your sales workflow. The screens here come from Quanby E-Invoicing, with demonstration
							data.
						</p>
						<ol>
							<li>Set your company and document details.</li>
							<li>Review the invoice before you use it.</li>
							<li>Keep sales and collections connected to the books.</li>
						</ol>
						<a href="#how-it-works" className={styles.textLink}>
							Walk through a transaction
							<Arrow />
						</a>
					</div>
				</div>
			</section>
		</>
	)
}
