"use client"

import { useRef, useState } from "react"
import Link from "next/link"

import { QAccountingBrand } from "@/core/components/brand/qaccounting-brand"

import { useLandingMotion } from "../lib/use-landing-motion"
import styles from "./accounting-landing.module.css"
import { AccountingSections } from "./accounting-sections"
import { HeroAccountingScene } from "./hero-accounting-scene"
import { LandingFooter } from "./landing-footer"

const navigation = [
	{ label: "Platform", href: "#overview" },
	{ label: "How it works", href: "#how-it-works" },
	{ label: "For business", href: "#for-business" },
	{ label: "FAQs", href: "#faqs" },
	{ label: "Contact", href: "#contact" },
]

const benefits = [
	{
		title: "Built around your business",
		description: "Company details, accounts, and tax settings in one workspace.",
	},
	{
		title: "Keep the record connected",
		description: "Follow invoices and payments through your journals and ledger.",
	},
	{
		title: "Less back-and-forth",
		description: "Bring source documents and reporting into the same workflow.",
	},
	{
		title: "A place for your team",
		description: "Give each team member assigned company access and permissions.",
	},
]

function Arrow({ diagonal = false }: { diagonal?: boolean }) {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.7"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			<path d={diagonal ? "M6 18 18 6M6 6h12v12" : "M4 12h16m-6-6 6 6-6 6"} />
		</svg>
	)
}

export function AccountingLanding() {
	const [menuOpen, setMenuOpen] = useState(false)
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
			aria-label="Quanby Computerized Accounting System website"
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
					<a
						href="#home"
						className={styles.brand}
						aria-label="Quanby Computerized Accounting System home"
						onClick={() => setMenuOpen(false)}
					>
						<QAccountingBrand priority />
					</a>
					<nav className={styles.desktopNav} aria-label="Main navigation">
						{navigation.map(item => (
							<a
								key={item.href}
								href={item.href}
								aria-current={activeSection === item.href.slice(1) ? "location" : undefined}
							>
								{item.label}
							</a>
						))}
					</nav>
					<div className={styles.navActions}>
						<Link href="/login" className={styles.signIn}>
							Log in
						</Link>
						<Link href="/register" className={styles.navGetStarted}>
							Get started <Arrow diagonal />
						</Link>
						<button
							type="button"
							ref={menuButton}
							className={styles.menuToggle}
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
								<path d={menuOpen ? "m6 6 12 12M6 18 18 6" : "M4 8h16M4 16h16"} />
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
							Create an account <Arrow diagonal />
						</Link>
					</nav>
				) : null}
			</header>

			<main id="main" tabIndex={-1}>
				<section className={styles.hero} aria-labelledby="hero-title" id="home">
					<div className={styles.heroContainer}>
						<div className={styles.heroLayout}>
							<div className={styles.heroContent} data-landing-reveal="">
								<p className={styles.heroEyebrow}>
									<span aria-hidden="true" /> Connected. Clear. In control.
								</p>
								<h1 id="hero-title" className={styles.heroTitle}>
									Your business.
									<br />
									Accounted for.
								</h1>
								<p className={styles.heroSubtitle}>
									Manage invoices, payments, books of accounts, and financial reports in one
									connected workspace built for Philippine businesses.
								</p>
								<div className={styles.heroActions}>
									<Link href="/register" className={styles.heroPrimary}>
										Create your account <Arrow />
									</Link>
									<a href="mailto:inquiries@quanbyit.com" className={styles.heroSecondary}>
										Talk to our team <Arrow diagonal />
									</a>
								</div>
								<p className={styles.heroNote}>
									Already have a workspace?{" "}
									<Link href="/login">
										Log in to Quanby <span aria-hidden="true">↗</span>
									</Link>
								</p>
							</div>
							<div className={styles.heroVisual} data-landing-reveal="">
								<HeroAccountingScene />
							</div>
						</div>
						<ul className={styles.heroBenefits} aria-label="A more connected way to work">
							{benefits.map((benefit, index) => (
								<li key={benefit.title}>
									<span className={styles.benefitIndex}>
										0{index + 1} <Arrow diagonal />
									</span>
									<strong>{benefit.title}</strong>
									<p>{benefit.description}</p>
								</li>
							))}
						</ul>
					</div>
				</section>

				<AccountingSections />

				<section className={styles.finalCta} aria-labelledby="start-title" id="get-started">
					<div className={styles.ctaInner}>
						<div data-landing-reveal="">
							<p className={styles.ctaEyebrow}>Ready when you are.</p>
							<h2 id="start-title">
								Clearer records.
								<br />
								<span>More possibility.</span>
							</h2>
							<p className={styles.ctaDescription}>
								Connect your invoices, accounting records, and reports with Quanby Computerized
								Accounting System.
							</p>
						</div>
						<div className={styles.ctaActionPanel} data-landing-reveal="">
							<span className={styles.ctaLabel}>Create an account or talk to our team.</span>
							<Link href="/register" className={styles.primaryButton}>
								Create your account <Arrow />
							</Link>
							<a
								href="mailto:inquiries@quanbyit.com?subject=Quanby%20Computerized%20Accounting%20System%20inquiry"
								className={styles.textLink}
							>
								Talk to the Quanby team <Arrow diagonal />
							</a>
						</div>
					</div>
				</section>
			</main>
			<LandingFooter />
		</div>
	)
}
