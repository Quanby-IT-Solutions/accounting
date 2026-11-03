"use client"

import { useRef, useState } from "react"
import Link from "next/link"

import { QAccountingBrand } from "@/core/components/brand/qaccounting-brand"

import { useLandingMotion } from "../lib/use-landing-motion"
import styles from "./accounting-landing.module.css"
import { AccountingSections } from "./accounting-sections"
import { HeroWorkspace } from "./hero-workspace"
import { LandingFooter } from "./landing-footer"

const navigation = [
	{ label: "Platform", href: "#overview" },
	{ label: "Invoicing", href: "#invoice" },
	{ label: "Capabilities", href: "#features" },
	{ label: "FAQs", href: "#faqs" },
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
						<div className={styles.heroIntro}>
							<p className={styles.heroEyebrow} data-landing-reveal="">
								<span aria-hidden="true" />
								Accounting, connected.
							</p>
							<div className={styles.heroContent} data-landing-reveal="">
								<p className={styles.heroSubtitle}>
									The accounting workspace that brings every invoice, payment, and journal entry
									into a clearer picture of your business.
								</p>
								<div className={styles.heroActions}>
									<Link href="/register" className={styles.heroPrimary}>
										Get started <Arrow />
									</Link>
									<a href="#overview" className={styles.heroSecondary}>
										Explore the platform <Arrow diagonal />
									</a>
								</div>
								<p className={styles.heroNote}>
									Built for Philippine businesses. Powered by Quanby.
								</p>
							</div>
						</div>
						<h1 id="hero-title" className={styles.heroTitle} data-landing-reveal="">
							<span className={styles.heroTitleLine}>
								Every peso.
								<span className={styles.heroObject} aria-hidden="true">
									<span className={styles.calculator}>
										<span className={styles.calculatorScreen}>₱</span>
										<span className={styles.calculatorKeys}>
											{Array.from({ length: 9 }, (_, i) => (
												<span key={i} />
											))}
										</span>
									</span>
									<span className={styles.coin}>₱</span>
								</span>
							</span>
							<span className={styles.heroTitleTail}>Accounted for.</span>
						</h1>
						<div className={styles.heroVisual} data-landing-reveal="">
							<HeroWorkspace />
						</div>
						<div className={styles.heroFoot}>
							<p>
								One connected workflow.
								<br />
								<span>A clearer way to work.</span>
							</p>
							<ol className={styles.heroDetails} aria-label="Your connected accounting workflow">
								<li>
									<a href="#invoice">
										<span>01</span>
										<div>
											<strong>Create with confidence</strong>
											<small>Invoices & collections</small>
										</div>
										<Arrow diagonal />
									</a>
								</li>
								<li>
									<a href="#features">
										<span>02</span>
										<div>
											<strong>Keep the books connected</strong>
											<small>Journals & the general ledger</small>
										</div>
										<Arrow diagonal />
									</a>
								</li>
								<li>
									<a href="#how-it-works">
										<span>03</span>
										<div>
											<strong>See the bigger picture</strong>
											<small>Financial reports & BIR forms</small>
										</div>
										<Arrow diagonal />
									</a>
								</li>
							</ol>
						</div>
					</div>
				</section>

				<AccountingSections />

				<section className={styles.finalCta} aria-labelledby="start-title" id="get-started">
					<div className={styles.ctaInner}>
						<div data-landing-reveal="">
							<p className={styles.ctaEyebrow}>One workspace. Your next step.</p>
							<h2 id="start-title">
								Your next chapter.
								<br />
								<span>Accounted for.</span>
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
