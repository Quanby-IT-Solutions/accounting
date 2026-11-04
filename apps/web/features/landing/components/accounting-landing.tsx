"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { useTheme } from "next-themes"

import { QAccountingBrand } from "@/core/components/brand/qaccounting-brand"

import { dashboardPreviewData } from "../lib/dashboard-preview-data"
import { useLandingMotion } from "../lib/use-landing-motion"
import styles from "./accounting-landing.module.css"
import { HeroDashboardShot } from "./hero-dashboard-shot"
import { LandingFooter } from "./landing-footer"
import { LandingOptionB } from "./landing-option-b"
import { BlurText } from "./react-bits/blur-text"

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
			strokeWidth="1.6"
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
			aria-label="Quanby Computerized Accounting System website"
			tabIndex={0}
		>
			<a className={styles.skipLink} href="#main">
				Skip to main content
			</a>
			<p className={styles.announcementWrap}>
				<a className={styles.announcement} href="#features">
					<strong>New:</strong> Automated drafts for all 21 BIR forms
				</a>
			</p>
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
						<Link href="/login" className={styles.loginLink}>
							Log in
						</Link>
						<Link href="/register" className={styles.getStarted}>
							Get started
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
						<Link href="/login" onClick={() => setMenuOpen(false)}>
							Log in
							<Arrow />
						</Link>
						<Link href="/register" onClick={() => setMenuOpen(false)}>
							Get started
							<Arrow />
						</Link>
					</nav>
				) : null}
			</header>

			<main id="main" tabIndex={-1}>
				<section className={styles.hero} aria-labelledby="hero-title" id="home">
					<div className={styles.heroGrid}>
						<div className={styles.heroContent}>
							<h1 id="hero-title" data-landing-reveal="">
								<span className={styles.heroSaleLine}>
									<BlurText text="Every sale." root={scrollRef} delay={85} />
								</span>
								<span className={styles.heroSaleLine}>
									<BlurText text="Every peso." root={scrollRef} delay={85} />
								</span>
								<BlurText
									text="Accounted for."
									root={scrollRef}
									delay={85}
									className={styles.heroTitleSecond}
								/>
							</h1>
							<p className={styles.heroSubtitle} data-landing-reveal="">
								Record sales, keep the books, and prepare supported BIR forms in one workspace for
								Philippine businesses.
							</p>
							<div className={styles.heroActions} data-landing-reveal="">
								<Link href="/register" className={styles.heroPrimary}>
									Get started
								</Link>
								<a href="#overview" className={styles.heroSecondary}>
									Explore the platform
								</a>
							</div>
							<p className={styles.heroNote} data-landing-reveal="">
								Built for Philippine businesses. Powered by Quanby Solutions Inc.
							</p>
						</div>
						<div className={styles.heroVisual} data-landing-reveal="">
							<div className={styles.tilt}>
								<HeroDashboardShot frame="hero" />
								<ul className={styles.chips} aria-label="Sample product highlights">
									<li>
										<strong>Sample invoice</strong>
										<span>
											{dashboardPreviewData.recentSales[0]?.invoice} ·{" "}
											{dashboardPreviewData.recentSales[0]?.status === "paid" ? "Paid" : "Posted"}
										</span>
									</li>
									<li>
										<strong>BIR 2550Q</strong>
										<span>Draft ready for review</span>
									</li>
									<li>
										<strong>
											PHP{" "}
											{dashboardPreviewData.totalSales.toLocaleString("en-PH", {
												maximumFractionDigits: 0,
											})}
										</strong>
										<span>Sample sales</span>
									</li>
								</ul>
							</div>
						</div>
					</div>
				</section>
				<LandingOptionB />
			</main>

			<LandingFooter />
		</div>
	)
}
