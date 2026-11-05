"use client"

import { useEffect, useRef, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { useTheme } from "next-themes"

import { QAccountingBrand } from "@/core/components/brand/qaccounting-brand"

import { useLandingMotion } from "../lib/use-landing-motion"
import styles from "./accounting-landing.module.css"
import { ConnectedLandingSections } from "./connected-landing-sections"
import { LandingBuyingSections } from "./landing-buying-sections"
import { LandingFooter } from "./landing-footer"

const navigation = [
	{ label: "Platform", href: "#overview" },
	{ label: "How it works", href: "#how-it-works" },
	{ label: "BIR preparation", href: "#bir-preparation" },
	{ label: "Pricing", href: "#pricing" },
]

function Arrow() {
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
			<path d="M4 12h16m-6-6 6 6-6 6" />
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

	useEffect(() => {
		const desktop = window.matchMedia("(min-width: 1101px)")
		const closeDesktopMenu = () => {
			if (desktop.matches) setMenuOpen(false)
		}
		desktop.addEventListener("change", closeDesktopMenu)
		return () => desktop.removeEventListener("change", closeDesktopMenu)
	}, [])

	return (
		<div
			className={styles.shell}
			ref={scrollRef}
			data-landing-scroll=""
			role="region"
			aria-label="Quanby accounting website"
			tabIndex={0}
		>
			<a className={styles.skipLink} href="#main">
				Skip to main content
			</a>
			<div className={styles.announcementWrap}>
				<a className={styles.announcement} href="#bir-preparation">
					<span className={styles.statusDot} />
					Philippine accounting, connected.
					<span className={styles.announcementDetail}>21 supported BIR form drafts</span>
					<Arrow />
				</a>
			</div>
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
						aria-label="Quanby Accounting home"
						onClick={() => setMenuOpen(false)}
					>
						<QAccountingBrand compact priority />
						<span className={styles.brandCopy}>
							<strong>Quanby</strong>
							<span>ACCOUNTING</span>
						</span>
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
							<Arrow />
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
				{menuOpen && (
					<nav id="landing-mobile-nav" className={styles.mobileNav} aria-label="Mobile navigation">
						{[...navigation, { label: "FAQs", href: "#faqs" }].map(item => (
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
						<button
							type="button"
							onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
						>
							Switch color theme
							<Arrow />
						</button>
					</nav>
				)}
			</header>
			<main id="main" tabIndex={-1}>
				<section className={styles.hero} aria-labelledby="hero-title" id="home">
					<div className={styles.heroGrid}>
						<div className={styles.heroContent}>
							<p className={styles.eyebrow}>
								<span />
								CONNECTED ACCOUNTING. BUILT FOR THE PHILIPPINES.
							</p>
							<h1 id="hero-title">
								Every sale.
								<br />
								Every peso.
								<br />
								<span>Accounted for.</span>
							</h1>
							<p className={styles.heroSubtitle}>
								Manage sales, purchases, payments, books, and BIR form drafts in one accounting
								workspace built for Philippine businesses.
							</p>
							<div className={styles.heroActions}>
								<Link href="/register" className={styles.primaryButton}>
									Get started
									<Arrow />
								</Link>
								<a href="#how-it-works" className={styles.textLink}>
									See how it connects<span aria-hidden="true">↘</span>
								</a>
							</div>
							<p className={styles.heroNote}>Your daily records. A clearer picture.</p>
						</div>
						<figure className={styles.productStage}>
							<div className={styles.stageTop}>
								<span>
									<i /> YOUR BUSINESS, AT A GLANCE
								</span>
								<span>01 / WORKSPACE</span>
							</div>
							<div className={styles.browserFrame}>
								<div className={styles.browserBar}>
									<span className={styles.windowDots}>
										<i />
										<i />
										<i />
									</span>
									<span>Quanby / Dashboard</span>
									<span className={styles.demoBadge}>Demo company</span>
								</div>
								<Image
									src="/landing/dashboard-page.png"
									alt="Actual Quanby dashboard with demonstration company data showing sales, outstanding balances, sales analytics, and an accounting calendar."
									width={1905}
									height={1099}
									sizes="(max-width: 900px) 94vw, 58vw"
									preload
									className={styles.dashboardLight}
								/>
								<Image
									src="/landing/dashboard-page-dark.png"
									alt="Actual Quanby dashboard in dark mode with demonstration company sales, outstanding balances, sales analytics, and an accounting calendar."
									width={1905}
									height={1099}
									sizes="(max-width: 900px) 94vw, 58vw"
									className={styles.dashboardDark}
								/>
							</div>
							<figcaption className={styles.stageCaption}>
								<span>Actual product. Demonstration data.</span>
								<a href="#features">
									Meet your workspace
									<Arrow />
								</a>
							</figcaption>
							<div className={styles.connectedNote}>
								<span aria-hidden="true">↳</span>
								<p>
									From the first entry
									<br />
									<strong>to the bigger picture.</strong>
								</p>
							</div>
						</figure>
					</div>
					<div className={styles.heroRail}>
						<span>ONE CONNECTED WORKSPACE</span>
						<ul>
							<li>Sales & purchases</li>
							<li>Payments & balances</li>
							<li>Books & reports</li>
							<li>BIR form drafts</li>
						</ul>
						<a href="#overview" aria-label="Discover the business benefits">
							Scroll to discover<span aria-hidden="true">↓</span>
						</a>
					</div>
				</section>
				<ConnectedLandingSections />
				<LandingBuyingSections />
			</main>
			<LandingFooter />
		</div>
	)
}
