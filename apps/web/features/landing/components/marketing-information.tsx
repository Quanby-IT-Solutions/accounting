import type { ReactNode } from "react"
import type { Route } from "next"
import Link from "next/link"
import { ArrowDown01Icon, CheckmarkCircle02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import {
	aboutCards,
	aboutDisclaimer,
	aboutParagraphs,
	documentChecklist,
	faqTopics,
	howItWorksSteps,
	informationPageCopy,
	pricingPlans,
	privacySections,
	termsSections,
} from "./marketing-information-content"
import styles from "./marketing-information.module.css"

type PageCopy = {
	eyebrow?: string
	title: string
	description?: string
	updated?: string
}

type InformationCard = {
	title: string
	description?: string
	items?: readonly string[]
}

type LegalSection = {
	title: string
	paragraphs?: readonly string[]
	items?: readonly string[]
}

function PageHeading({ copy }: { copy: PageCopy }) {
	return (
		<header className={styles.heading}>
			{copy.eyebrow && <p className="marketing-eyebrow">{copy.eyebrow}</p>}
			<h1 className="marketing-title">{copy.title}</h1>
			{copy.description && <p className="marketing-lead">{copy.description}</p>}
			{copy.updated && <p className={styles.updated}>{copy.updated}</p>}
		</header>
	)
}

function OutlineLink<T extends string>({
	href,
	children,
}: {
	href: Route<T>
	children: ReactNode
}) {
	return (
		<Link href={href} className="marketing-button marketing-button-outline">
			{children}
		</Link>
	)
}

function CreateAccountLink() {
	return (
		<Link href="/register" className="marketing-button">
			Create an account
		</Link>
	)
}

const inlineCopyPattern =
	/(invoices\.ph\/onboarding|support@invoices\.ph|https:\/\/privacy\.gov\.ph|Privacy Policy|Pricing page|Help Center|`[^`]+`)/u

const inlineRoutes = new Map<string, Route>([
	["invoices.ph/onboarding", "/onboarding"],
	["Privacy Policy", "/privacy-policy"],
	["Pricing page", "/pricing"],
	["Help Center", "/help"],
])

function InlineCopy({ value }: { value: string }) {
	return value.split(inlineCopyPattern).map((part, index) => {
		if (part.startsWith("`")) return <code key={index}>{part.slice(1, -1)}</code>
		if (part === "support@invoices.ph") {
			return (
				<a key={index} className="marketing-link" href="mailto:support@invoices.ph">
					{part}
				</a>
			)
		}
		if (part === "https://privacy.gov.ph") {
			return (
				<a key={index} className="marketing-link" href={part}>
					{part}
				</a>
			)
		}
		const route = inlineRoutes.get(part)
		if (route) {
			return (
				<Link key={index} className="marketing-link" href={route}>
					{part}
				</Link>
			)
		}
		return part
	})
}

function CardCopy({ card }: { card: InformationCard }) {
	return (
		<>
			{card.description && (
				<p>
					<InlineCopy value={card.description} />
				</p>
			)}
			{card.items?.length ? (
				<ul className={styles.checks}>
					{card.items.map(item => (
						<li key={item}>
							<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" aria-hidden="true" />
							{item}
						</li>
					))}
				</ul>
			) : null}
		</>
	)
}

export function HowItWorksPage() {
	return (
		<div className="marketing-container marketing-page">
			<PageHeading copy={informationPageCopy.howItWorks} />
			<ol className={styles.steps}>
				{howItWorksSteps.map((step, index) => (
					<li className={`marketing-card ${styles.step}`} key={step.title}>
						<div className={styles.stepNumber} aria-hidden="true">
							{index + 1}
						</div>
						<div className={styles.cardCopy}>
							<h2>{step.title}</h2>
							<CardCopy card={step} />
						</div>
					</li>
				))}
			</ol>
			<section className={`marketing-card ${styles.checklist}`}>
				<h2>Document checklist</h2>
				<ul>
					{documentChecklist.map((document, index) => (
						<li key={document.title}>
							<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" aria-hidden="true" />
							<strong>{document.title}</strong>
							<span className={index < 2 ? styles.required : styles.optional}>
								{index < 2 ? "Required" : "Optional"}
							</span>
						</li>
					))}
				</ul>
			</section>
			<div className={styles.actions}>
				<CreateAccountLink />
				<OutlineLink href="/articles/how-invoices-ph-onboarding-works">
					Read the onboarding guide
				</OutlineLink>
			</div>
		</div>
	)
}

export function PricingPage() {
	return (
		<div className="marketing-container marketing-page">
			<PageHeading copy={informationPageCopy.pricing} />
			<div className={styles.plans}>
				{pricingPlans.map((plan, index) => (
					<section
						className={`marketing-card ${styles.plan} ${index === 0 ? styles.primaryPlan : ""}`}
						key={plan.title}
					>
						<p className="marketing-eyebrow">
							{index === 0 ? "Onboarding" : "E-invoicing service"}
						</p>
						<h2>{plan.title}</h2>
						<CardCopy card={plan} />
						<div className={styles.planAction}>
							{index === 0 ? (
								<CreateAccountLink />
							) : (
								<OutlineLink href="/contact">Contact us for plans</OutlineLink>
							)}
						</div>
					</section>
				))}
			</div>
		</div>
	)
}

export function FaqPage() {
	return (
		<div className="marketing-container marketing-page">
			<PageHeading copy={informationPageCopy.faq} />
			<nav className={styles.topics} aria-label="FAQ topics">
				{faqTopics.map(topic => (
					<a key={topic.id} href={`#${topic.id}`} className="marketing-link">
						{topic.title}
					</a>
				))}
			</nav>
			{faqTopics.map(topic => (
				<section className={styles.faqGroup} key={topic.id} id={topic.id}>
					<h2>{topic.title}</h2>
					{topic.questions.map(item => (
						<details className={`marketing-card ${styles.faqItem}`} key={item.question}>
							<summary>
								<span>{item.question}</span>
								<HugeiconsIcon icon={ArrowDown01Icon} className="size-4" aria-hidden="true" />
							</summary>
							<div className={styles.faqAnswer}>
								<p>
									<InlineCopy value={item.answer} />
									{item.href && item.linkLabel && (
										<>
											{" "}
											<a href={item.href} className="marketing-link">
												{item.linkLabel}
											</a>
											.
										</>
									)}
								</p>
							</div>
						</details>
					))}
				</section>
			))}
		</div>
	)
}

export function AboutPage() {
	return (
		<div className="marketing-container marketing-page">
			<PageHeading copy={informationPageCopy.about} />
			<div className={styles.aboutCopy}>
				{aboutParagraphs.map(paragraph => (
					<p key={paragraph}>{paragraph}</p>
				))}
			</div>
			<div className={styles.aboutCards}>
				{aboutCards.map(card => (
					<section className={`marketing-card ${styles.cardCopy}`} key={card.title}>
						<h2>{card.title}</h2>
						<CardCopy card={card} />
					</section>
				))}
			</div>
			<p className={styles.aboutDisclaimer}>
				{aboutDisclaimer}{" "}
				<a href="https://quanbyit.com/" className="marketing-link">
					quanbyit.com
				</a>
				.
			</p>
			<div className={styles.actions}>
				<CreateAccountLink />
				<OutlineLink href="/contact">Contact us</OutlineLink>
			</div>
		</div>
	)
}

function LegalSections({ sections }: { sections: readonly LegalSection[] }) {
	return sections.map(section => (
		<section key={section.title}>
			<h2>{section.title}</h2>
			{section.paragraphs?.map(paragraph => (
				<p key={paragraph}>
					<InlineCopy value={paragraph} />
				</p>
			))}
			{section.items?.length ? (
				<ul>
					{section.items.map(item => (
						<li key={item}>
							<InlineCopy value={item} />
						</li>
					))}
				</ul>
			) : null}
		</section>
	))
}

function LegalPage({ copy, sections }: { copy: PageCopy; sections: readonly LegalSection[] }) {
	return (
		<article className={`marketing-container marketing-page ${styles.legal}`}>
			<PageHeading copy={copy} />
			<LegalSections sections={sections} />
		</article>
	)
}

/** The policy without the page heading, for the onboarding consent dialog. */
export function PrivacyPolicyText() {
	return (
		<div className={styles.legal}>
			<LegalSections sections={privacySections} />
		</div>
	)
}

export function PrivacyPage() {
	return <LegalPage copy={informationPageCopy.privacy} sections={privacySections} />
}

export function TermsPage() {
	return <LegalPage copy={informationPageCopy.terms} sections={termsSections} />
}
