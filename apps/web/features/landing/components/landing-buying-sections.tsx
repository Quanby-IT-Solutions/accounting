import Link from "next/link"

import styles from "./landing-buying-sections.module.css"

const contactHref =
	"mailto:inquiries@quanbyit.com?subject=Quanby%20accounting%20pricing%20and%20setup"

const setupSteps = [
	{
		title: "Create your account",
		copy: "Register with your name and email to start your company workspace.",
	},
	{
		title: "Set up your books",
		copy: "Add your company details, chart of accounts, and opening balances for review.",
	},
	{
		title: "Bring your team in",
		copy: "Arrange company access and permissions, then start recording your transactions.",
	},
]

const faqs = [
	{
		question: "How do I get started?",
		answer:
			"Create an account, then set up your company and accounting details, including your chart of accounts and opening balances. Contact Quanby to discuss the setup and onboarding your business needs.",
	},
	{
		question: "Which books and financial reports are available?",
		answer:
			"Quanby E-Invoicing includes sales, purchases, cash receipts, cash disbursements, and general journals, plus a general ledger, trial balance, and financial statements. Supported reports have print or export options. Generate a new report run when the source records change.",
	},
	{
		question: "Does preparing a BIR form mean it has been filed?",
		answer:
			"No. Quanby E-Invoicing supports drafts for 21 BIR forms. Form 2550Q uses accounting records, 2551Q can use configured percentage-tax calculations, and 0605 can use report-linked amounts; other forms require manual entry. Review each draft and its supporting records before exporting. Official filing, payment, and receiving a BIR acknowledgement are separate steps handled by the responsible user.",
	},
	{
		question: "How does access work for my team?",
		answer:
			"Each team member uses their own account. Assigned company access and permissions control the pages and actions available to them. The audit trail records activity with the available user, time, and source details.",
	},
	{
		question: "Can Quanby E-Invoicing run in the cloud or on our own server?",
		answer:
			"Cloud and on-premise deployment options are documented for Quanby E-Invoicing. Cloud deployment provides a hosted workspace; on-premise deployment runs on your organization’s infrastructure. Discuss connectivity, maintenance, backups, and access requirements with Quanby before choosing an option.",
	},
	{
		question: "How much does Quanby E-Invoicing cost?",
		answer:
			"Contact Quanby for pricing based on your requirements. Share the number of companies, users, and branches, your preferred deployment, and the help you need with setup. Ask for a written breakdown of included features, onboarding, and ongoing support.",
	},
	{
		question: "What support is available?",
		answer:
			"Contact inquiries@quanbyit.com to discuss setup, training, and product support. Confirm the support channels, coverage, and any related costs as part of your proposal.",
	},
]

function Arrow() {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
			<path d="M4 12h16m-6-6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
		</svg>
	)
}

export function LandingBuyingSections() {
	return (
		<>
			<section id="pricing" className={styles.section} aria-labelledby="pricing-title">
				<div className={styles.inner}>
					<div className={styles.pricingGrid}>
						<div className={styles.pricingIntro} data-landing-reveal="">
							<p className={styles.eyebrow}>Pricing &amp; onboarding</p>
							<h2 id="pricing-title">
								A clear start for
								<br />
								your business.
							</h2>
							<p>
								Tell us how your business works. We’ll help you discuss the right setup and pricing.
							</p>
							<a href={contactHref} className={styles.primaryButton}>
								Contact us for pricing <Arrow />
							</a>
						</div>
						<div className={styles.requirements} data-landing-reveal="">
							<span className={styles.smallLabel}>Let’s talk about your setup</span>
							<ul>
								<li>
									<span>01</span> Companies, users, and branches
								</li>
								<li>
									<span>02</span> Cloud or on-premise deployment
								</li>
								<li>
									<span>03</span> Existing records and opening balances
								</li>
								<li>
									<span>04</span> Onboarding, training, and support
								</li>
							</ul>
							<p>
								Your proposal should explain what is included, setup costs, and ongoing service
								fees.
							</p>
						</div>
					</div>
					<ol className={styles.setupSteps} aria-label="Getting started with Quanby E-Invoicing">
						{setupSteps.map((step, index) => (
							<li key={step.title} data-landing-reveal="">
								<span className={styles.stepNumber}>0{index + 1}</span>
								<div>
									<h3>{step.title}</h3>
									<p>{step.copy}</p>
								</div>
							</li>
						))}
					</ol>
				</div>
			</section>

			<section
				id="faqs"
				className={`${styles.section} ${styles.faqSection}`}
				aria-labelledby="faq-title"
			>
				<div className={`${styles.inner} ${styles.faqGrid}`}>
					<div className={styles.faqIntro} data-landing-reveal="">
						<p className={styles.eyebrow}>A little more clarity</p>
						<h2 id="faq-title">
							Good questions.
							<br />
							Clear answers.
						</h2>
						<p>Get to know your next accounting workspace.</p>
						<a href="mailto:inquiries@quanbyit.com" className={styles.textLink}>
							Talk to the Quanby team <Arrow />
						</a>
					</div>
					<div className={styles.faqList}>
						{faqs.map((faq, index) => (
							<details key={faq.question} className={styles.faqItem} open={index === 0}>
								<summary>
									{faq.question}
									<span className={styles.plus} aria-hidden="true" />
								</summary>
								<p>{faq.answer}</p>
							</details>
						))}
					</div>
				</div>
			</section>

			<section id="get-started" className={styles.closing} aria-labelledby="closing-title">
				<div className={styles.closingInner} data-landing-reveal="">
					<p className={styles.closingEyebrow}>Connected accounting. A clearer everyday.</p>
					<h2 id="closing-title">
						Bring your accounting
						<br />
						into one workspace.
					</h2>
					<p>Create your company account and start organizing your business records.</p>
					<div className={styles.closingActions}>
						<Link href="/register" className={styles.closingButton}>
							Get started <Arrow />
						</Link>
						<a href="mailto:inquiries@quanbyit.com" className={styles.closingContact}>
							Contact Quanby <Arrow />
						</a>
					</div>
				</div>
			</section>
		</>
	)
}
