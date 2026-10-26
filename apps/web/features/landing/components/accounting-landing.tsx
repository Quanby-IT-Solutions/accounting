"use client"

import { useRef, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { useTheme } from "next-themes"

import { QAccountingBrand } from "@/core/components/brand/qaccounting-brand"

import { LANDING_SECTIONS, useLandingMotion } from "../lib/use-landing-motion"
import styles from "./accounting-landing.module.css"
import { AccountingSections } from "./accounting-sections"

const navigation = [
	{ label: "Workspace", href: "#overview" },
	{ label: "Capabilities", href: "#features" },
	{ label: "The process", href: "#how-it-works" },
	{ label: "Questions", href: "#faqs" },
]

const sampleInvoices = [
	{ number: "SI-000241", customer: "Northline Trading", amount: "₱48,000.00" },
	{ number: "SI-000242", customer: "Mira Studio", amount: "₱32,800.00" },
	{ number: "SI-000243", customer: "Isla Supply Co.", amount: "₱44,000.00" },
]

function Arrow({ className }: { className?: string }) {
	return (
		<svg
			className={className}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.6"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<path d="M4 12h16m-6-6 6 6-6 6" />
		</svg>
	)
}

function Brand({ onNavigate }: { onNavigate: () => void }) {
	return (
		<a href="#home" className={styles.brand} aria-label="QAccounting home" onClick={onNavigate}>
			<QAccountingBrand
				className="max-sm:gap-2 max-sm:[&_[data-slot=brand-logo]]:size-9 max-sm:[&_[data-slot=brand-name]]:text-base [&_[data-slot=brand-tagline]]:text-[var(--landing-muted)] max-sm:[&_[data-slot=brand-tagline]]:text-[8px]"
				priority
			/>
		</a>
	)
}

function WorkspacePreview() {
	return (
		<div
			className={styles.workspacePreview}
			aria-label="Illustrative accounting workspace with sample invoice data"
		>
			<div className={styles.previewTop}>
				<span className={styles.previewTitle}>
					<Image
						src="/QAS.jpeg"
						alt=""
						width={27}
						height={27}
						className="rounded-md bg-white object-contain p-0.5"
					/>{" "}
					Your accounting workspace
				</span>
				<span className={styles.exampleLabel}>Illustrative data</span>
			</div>
			<div className={styles.previewGrid}>
				<div className={styles.previewNavigation} aria-hidden="true">
					<span className={styles.previewNavLabel}>THE WORKSPACE</span>
					<span>
						<i>01</i> Overview
					</span>
					<span className={styles.previewNavActive}>
						<i>02</i> Source documents
					</span>
					<span>
						<i>03</i> Payments
					</span>
					<span>
						<i>04</i> Books & reports
					</span>
					<div className={styles.previewNavFoot}>
						<span /> Connected records.
						<br />A clearer view.
					</div>
				</div>
				<div className={styles.previewMain}>
					<div className={styles.previewHeading}>
						<div>
							<p>SALES AT A GLANCE</p>
							<h2>Every detail, accounted for.</h2>
						</div>
						<span className={styles.periodLabel}>Sample period</span>
					</div>
					<dl className={styles.previewMetrics}>
						<div>
							<dt>Sales</dt>
							<dd>
								₱124,800<span>.00</span>
							</dd>
							<small>3 posted invoices</small>
						</div>
						<div>
							<dt>Collections</dt>
							<dd>
								₱98,400<span>.00</span>
							</dd>
							<small>Recorded payments</small>
						</div>
						<div>
							<dt>Receivables</dt>
							<dd>
								₱26,400<span>.00</span>
							</dd>
							<small>Balance to collect</small>
						</div>
					</dl>
					<div className={styles.previewTableWrap}>
						<table className={styles.previewTable}>
							<caption className={styles.srOnly}>Example posted sales invoices</caption>
							<thead>
								<tr>
									<th scope="col">Document</th>
									<th scope="col" className={styles.customerColumn}>
										Customer
									</th>
									<th scope="col" className={styles.amountColumn}>
										Amount
									</th>
									<th scope="col">Status</th>
								</tr>
							</thead>
							<tbody>
								{sampleInvoices.map(invoice => (
									<tr key={invoice.number}>
										<td>{invoice.number}</td>
										<td className={styles.customerColumn}>{invoice.customer}</td>
										<td className={styles.amountColumn}>{invoice.amount}</td>
										<td>
											<span className={styles.posted}>Posted</span>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</div>
				<aside className={styles.previewTrace} aria-label="Example record flow">
					<p>FOLLOW THE RECORD</p>
					<h3>
						One entry.
						<br />A connected trail.
					</h3>
					<ol>
						{["Source document", "Journal entry", "General ledger", "Financial report"].map(
							(step, index) => (
								<li key={step}>
									<span>{String(index + 1).padStart(2, "0")}</span>
									{step}
									<svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
										<path d="m4 8 3 3 5-6" stroke="currentColor" strokeWidth="1.5" />
									</svg>
								</li>
							)
						)}
					</ol>
					<span className={styles.traceNote}>Keep the source in sight.</span>
				</aside>
			</div>
			<div className={styles.previewBottom}>
				<span>
					<i /> From transactions to reports
				</span>
				<span>One workspace. The full accounting flow.</span>
			</div>
		</div>
	)
}

export function AccountingLanding() {
	const [menuOpen, setMenuOpen] = useState(false)
	const { resolvedTheme, setTheme } = useTheme()
	const menuButton = useRef<HTMLButtonElement>(null)
	const scrollRef = useRef<HTMLDivElement>(null)
	const headerRef = useRef<HTMLElement>(null)
	const activeSection = useLandingMotion(scrollRef, headerRef)

	return (
		<div
			className={styles.shell}
			ref={scrollRef}
			data-landing-scroll=""
			role="region"
			aria-label="QAccounting website"
			tabIndex={0}
		>
			<a className={styles.skipLink} href="#main">
				Skip to main content
			</a>
			<header
				className={styles.header}
				ref={headerRef}
				onKeyDown={event => {
					if (event.key === "Escape" && menuOpen) {
						event.preventDefault()
						setMenuOpen(false)
						menuButton.current?.focus()
					}
				}}
			>
				<div className={styles.navInner}>
					<Brand onNavigate={() => setMenuOpen(false)} />
					<nav className={styles.desktopNav} aria-label="Main navigation">
						{navigation.map(item => (
							<a key={item.href} href={item.href}>
								{item.label}
							</a>
						))}
					</nav>
					<div className={styles.navActions}>
						<button
							type="button"
							className={styles.themeToggle}
							aria-label="Toggle light and dark mode"
							onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
						>
							<svg
								className={styles.moonIcon}
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.6"
								aria-hidden="true"
							>
								<path d="M20.5 13.2A8.6 8.6 0 0 1 10.8 3.5 8.7 8.7 0 1 0 20.5 13.2Z" />
							</svg>
							<svg
								className={styles.sunIcon}
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.6"
								strokeLinecap="round"
								aria-hidden="true"
							>
								<circle cx="12" cy="12" r="4" />
								<path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
							</svg>
						</button>
						<Link href="/login" className={styles.signIn}>
							Sign in
						</Link>
						<Link href="/register" className={styles.createAccount}>
							Get started
							<Arrow />
						</Link>
						<button
							type="button"
							className={styles.menuToggle}
							ref={menuButton}
							aria-expanded={menuOpen}
							aria-controls="landing-mobile-nav"
							aria-label={menuOpen ? "Close navigation" : "Open navigation"}
							onClick={() => setMenuOpen(value => !value)}
						>
							<svg
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.6"
								strokeLinecap="round"
								aria-hidden="true"
							>
								{menuOpen ? (
									<path d="m6 6 12 12M6 18 18 6" />
								) : (
									<path d="M4 7h16M4 12h16M4 17h16" />
								)}
							</svg>
						</button>
					</div>
				</div>
				{menuOpen ? (
					<nav id="landing-mobile-nav" className={styles.mobileNav} aria-label="Mobile navigation">
						{navigation.map(item => (
							<a key={item.href} href={item.href} onClick={() => setMenuOpen(false)}>
								{item.label}
								<Arrow />
							</a>
						))}
						<Link href="/register">
							Get started
							<Arrow />
						</Link>
					</nav>
				) : null}
			</header>

			<main id="main" tabIndex={-1}>
				<section className={styles.hero} aria-labelledby="hero-title" id="home">
					<div className={styles.heroIntro}>
						<div className={styles.heroTitleBlock}>
							<p className={styles.eyebrow}>
								<span />
								ACCOUNTING, CONNECTED.
							</p>
							<h1 id="hero-title">
								Every entry.
								<br />
								<span>A clearer picture.</span>
							</h1>
						</div>
						<div className={styles.heroCopy}>
							<p>
								From invoices to financial statements. Keep your records, your team and your next
								decision in one accounting workspace.
							</p>
							<Link href="/login" className={styles.primaryButton}>
								Open QAccounting
								<Arrow />
							</Link>
							<a className={styles.textLink} href="#how-it-works">
								See how it works<span aria-hidden="true">↘</span>
							</a>
						</div>
					</div>
					<WorkspacePreview />
					<div className={styles.heroBottom}>
						<span>FOR PHILIPPINE BUSINESSES & FINANCE TEAMS</span>
						<a href="#overview">
							Explore your workspace
							<Arrow />
						</a>
					</div>
				</section>

				<AccountingSections />

				<section className={styles.finalCta} aria-labelledby="start-title" id="get-started">
					<div className={styles.ctaInner}>
						<p className={styles.ctaEyebrow}>
							<span />
							YOUR NEXT CHAPTER
						</p>
						<h2 id="start-title">
							Good records.
							<br />
							<span>Better perspective.</span>
						</h2>
						<div className={styles.ctaBottom}>
							<p>
								Bring your everyday accounting into focus.
								<br />
								Start with a workspace built around your books.
							</p>
							<div>
								<Link href="/register" className={styles.lightButton}>
									Create your account
									<Arrow />
								</Link>
								<a
									href="mailto:inquiries@quanbyit.com?subject=QAccounting%20inquiry"
									className={styles.ctaContact}
								>
									Talk to the Quanby team
									<Arrow />
								</a>
							</div>
						</div>
						<div className={styles.ctaIndex}>
							<span>01 / Set up your company</span>
							<span>02 / Record your transactions</span>
							<span>03 / Review your books</span>
						</div>
					</div>
				</section>
			</main>

			<footer className={styles.footer} id="contact">
				<div className={styles.footerTop}>
					<div>
						<p className={styles.eyebrow}>LET’S TALK ACCOUNTING.</p>
						<h2>
							Your team.
							<br />
							Our next conversation.
						</h2>
						<a className={styles.contactEmail} href="mailto:inquiries@quanbyit.com">
							inquiries@quanbyit.com
							<Arrow />
						</a>
					</div>
					<div className={styles.footerNavigation}>
						<nav aria-label="Footer navigation">
							<h3>EXPLORE</h3>
							{navigation.map(item => (
								<a key={item.href} href={item.href}>
									{item.label}
								</a>
							))}
						</nav>
						<nav aria-label="Account navigation">
							<h3>YOUR WORKSPACE</h3>
							<Link href="/login">Sign in</Link>
							<Link href="/register">Create an account</Link>
							<a href="https://www.linkedin.com/company/qbsolinc/" target="_blank" rel="noreferrer">
								Quanby on LinkedIn ↗
							</a>
						</nav>
					</div>
				</div>
				<div className={styles.footerWordmark} aria-hidden="true">
					QAccounting<span>.</span>
				</div>
				<div className={styles.footerBottom}>
					<div>
						<Image src="/QAS.jpeg" alt="QAccounting" width={32} height={32} sizes="32px" />
						<p>
							QAccounting powered by Quanby Solutions Inc
							<br />
							<span>© {new Date().getFullYear()} All rights reserved.</span>
						</p>
					</div>
					<a href="#home">
						Back to top<span aria-hidden="true">↑</span>
					</a>
				</div>
			</footer>
			<nav className={styles.sectionRail} aria-label="Page sections">
				{LANDING_SECTIONS.map((section, index) => (
					<a
						key={section.id}
						href={`#${section.id}`}
						aria-label={`Go to ${section.label}`}
						aria-current={activeSection === section.id ? "location" : undefined}
					>
						<span className={styles.sectionTooltip}>{section.label}</span>
						<span className={styles.sectionNumber} aria-hidden="true">
							{String(index + 1).padStart(2, "0")}
						</span>
					</a>
				))}
			</nav>
		</div>
	)
}
