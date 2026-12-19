import type { ReactNode } from "react"
import Link from "next/link"
import { Calendar03Icon, SecurityCheckIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { cn } from "@/core/lib/utils"
import grid from "@/core/styles/page-grid-background.module.css"

import { MarketingAccountLinks } from "./marketing-account-links"
import { documentChecklist } from "./marketing-information-content"

const accreditation = "One of the first 10 BIR-accredited e-invoicing providers in the Philippines"

const atAGlance = [
	{
		title: "Who must comply",
		description:
			"Online sellers, Large Taxpayers (LTS or EOPT) and businesses using a CAS, CBA or other invoicing software. POS users come in a later rollout unless they are also in a covered group (RR No. 26-2025). Micro taxpayers (below PHP 3 million in gross sales) are not required, but may join voluntarily.",
	},
	{
		title: "The deadline",
		description:
			"Under RMC No. 123-2026, covered taxpayers have until April 30, 2027 to prepare and comply, and newly covered taxpayers must start issuing electronic invoices on May 1, 2027. Existing pilot taxpayers must continue complying.",
	},
	{
		title: "Two BIR approvals",
		description:
			"A Permit to Issue (PTI) Electronic Invoice before the first e-invoice, then EIS Certification within 6 months of the PTI.",
	},
]

const services = [
	{
		title: "Issuing e-invoices",
		description:
			"Generate and send structured electronic invoices to your customers through our e-invoicing solution.",
	},
	{
		title: "Transmitting sales data to the BIR EIS",
		description:
			"Sales data is prepared in the format the BIR prescribes for electronic sales reporting.",
	},
	{
		title: "EIS Certification support",
		description:
			"We support you through the EIS Certification of your e-invoicing setup, which is due within 6 months of your PTI Electronic Invoice.",
	},
]

const steps = [
	{
		title: "Create an account",
		description: "Create an account and open your e-invoicing application.",
	},
	{
		title: "Submit your details and documents",
		description:
			"Save your business details and upload your BIR Certificate of Registration (Form 2303), plus the representative’s valid government ID.",
	},
	{
		title: "Track the review",
		description:
			"Our team reviews your application. Sign in to see its status and make any requested corrections.",
	},
	{
		title: "Open your workspace",
		description:
			"When your application is approved, you can open your accounting workspace and set up e-invoicing.",
	},
]

const homeQuestions = [
	["Is onboarding free?", "Yes. Onboarding with invoices.ph is free."],
	[
		"Who has to issue e-invoices starting May 1, 2027?",
		"Covered taxpayers, except Micro taxpayers: online sellers, Large Taxpayers, and businesses using a CAS, CBA or other invoicing software. POS users are not covered by this deadline unless they also belong to a covered group; they come in a later rollout (RR No. 26-2025).",
	],
	[
		"Which documents do I need?",
		"The BIR Certificate of Registration (Form 2303) and a valid ID of the authorized representative are required. Other documents on the checklist are optional for now.",
	],
	[
		"What happens after I submit?",
		"Sign in to track your review and see any requested corrections. When your application is approved, your accounting workspace becomes available.",
	],
] as const

function HomeSection({
	id,
	title,
	white = false,
	children,
}: {
	id?: string
	title: string
	white?: boolean
	children: ReactNode
}) {
	return (
		<section
			id={id}
			className={white ? "marketing-home-section marketing-home-white" : "marketing-home-section"}
		>
			<div className="marketing-container">
				<h2 className="marketing-section-title">{title}</h2>
				{children}
			</div>
		</section>
	)
}

function HomeHero() {
	return (
		<section className={cn("marketing-home-hero", grid.background)}>
			<div className="marketing-container">
				<p className="marketing-eyebrow">BIR Electronic Invoicing</p>
				<h1 className="marketing-home-title">{accreditation}</h1>
				<p className="marketing-home-intro">
					Get BIR e-invoicing ready before April 30, 2027. <strong>Free onboarding.</strong> Create
					an account to save your business details, upload your documents, and track your
					application.
				</p>
				<div className="marketing-home-actions">
					<MarketingAccountLinks />
					<a className="marketing-link" href="#how-it-works">
						How it works
					</a>
					<p className="marketing-deadline">
						<HugeiconsIcon icon={Calendar03Icon} className="size-3.5" aria-hidden /> BIR deadline:
						Apr 30, 2027
					</p>
				</div>
				<ul className="marketing-home-grid marketing-home-grid-three">
					{atAGlance.map(({ title, description }) => (
						<li className="marketing-card" key={title}>
							<h2>{title}</h2>
							<p>{description}</p>
						</li>
					))}
				</ul>
				<div className="marketing-accreditation">
					<span>
						<HugeiconsIcon icon={SecurityCheckIcon} className="size-4.5" aria-hidden />
					</span>
					<strong>{accreditation}</strong>
				</div>
				<p className="marketing-source-note">
					invoices.ph is not the Bureau of Internal Revenue. Sources:{" "}
					<a
						href="https://bir-cdn.bir.gov.ph/BIR/pdf/RMC%20No.%2098-2026%20Digest.pdf"
						target="_blank"
						rel="noreferrer"
					>
						RMC No. 98-2026
					</a>
					{", "}
					<a
						href="https://bir-cdn.bir.gov.ph/BIR/pdf/RR%20No.%2026-2025.pdf"
						target="_blank"
						rel="noreferrer"
					>
						RR No. 26-2025
					</a>
					.
				</p>
			</div>
		</section>
	)
}

export function MarketingHome() {
	return (
		<>
			<HomeHero />
			<HomeSection title="What we do for you as your e-invoicing provider" white>
				<ul className="marketing-home-grid marketing-home-grid-three">
					{services.map(({ title, description }) => (
						<li className="marketing-card" key={title}>
							<h3>{title}</h3>
							<p>{description}</p>
						</li>
					))}
				</ul>
			</HomeSection>
			<HomeSection id="how-it-works" title="How it works">
				<ol className="marketing-home-grid marketing-home-grid-steps">
					{steps.map(({ title, description }, index) => (
						<li className="marketing-card" key={title}>
							<span className="marketing-step-number" aria-hidden>
								{index + 1}
							</span>
							<h3>{title}</h3>
							<p>{description}</p>
						</li>
					))}
				</ol>
			</HomeSection>
			<HomeSection id="requirements" title="Documents checklist" white>
				<p className="marketing-section-intro">
					Have these ready before you start. Only the first two are required. The BIR has not yet
					published its final document checklist for the PTI Electronic Invoice, so optional items
					may change.
				</p>
				<ul className="marketing-home-grid marketing-checklist">
					{documentChecklist.map(({ title }, index) => (
						<li key={title}>
							<span>{title}</span>
							<span className={index < 2 ? "marketing-is-required" : "marketing-is-optional"}>
								{index < 2 ? "Required" : "Optional"}
							</span>
						</li>
					))}
				</ul>
			</HomeSection>
			<HomeSection id="faq" title="Frequently asked questions">
				<div className="marketing-home-questions">
					{homeQuestions.map(([question, answer]) => (
						<details key={question}>
							<summary>{question}</summary>
							<p>{answer}</p>
						</details>
					))}
				</div>
				<p className="marketing-home-help">
					<Link href="/faq" className="marketing-link">
						See all FAQs
					</Link>
					{" · "}
					<Link href="/help" className="marketing-link">
						Visit the Help Center
					</Link>
				</p>
			</HomeSection>
			<section className="marketing-home-section">
				<div className="marketing-container">
					<div className="marketing-home-cta">
						<div>
							<h2 className="marketing-section-title">
								Get BIR e-invoicing ready — Free onboarding
							</h2>
							<p>
								Covered businesses must issue electronic invoices starting May 1, 2027. The deadline
								to prepare and comply is April 30, 2027. Create an account to start your
								application.
							</p>
						</div>
						<MarketingAccountLinks />
					</div>
				</div>
			</section>
		</>
	)
}
