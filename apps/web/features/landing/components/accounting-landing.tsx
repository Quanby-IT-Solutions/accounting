"use client"

import { useRef, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { useTheme } from "next-themes"

import { QAccountingBrand } from "@/core/components/brand/qaccounting-brand"

import { useLandingMotion } from "../lib/use-landing-motion"
import { AccountingFlowArt } from "./accounting-flow-art"
import styles from "./accounting-landing.module.css"
import { AccountingSections } from "./accounting-sections"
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
					<a
						href="#home"
						className={styles.brand}
						aria-label="QAccounting home"
						onClick={() => setMenuOpen(false)}
					>
						<QAccountingBrand
							className="gap-2.5 [&_[data-slot=brand-logo]]:size-10 [&_[data-slot=brand-logo]]:rounded-lg [&_[data-slot=brand-name]]:text-[17px] [&_[data-slot=brand-tagline]]:text-[8px]"
							priority
						/>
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
						<Link href="/login" className={styles.signIn}>
							Log in <Arrow diagonal />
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
							Create an account
							<Arrow />
						</Link>
					</nav>
				) : null}
			</header>

			<main id="main" tabIndex={-1}>
				<section className={styles.hero} aria-labelledby="hero-title" id="home">
					<div className={styles.heroContainer}>
						<div className={styles.heroLayout}>
							<div className={styles.heroContent}>
								<p className={styles.heroEyebrow} data-landing-reveal="">
									POS. Accounting. BIR forms.
								</p>
								<h1 id="hero-title" data-landing-reveal="">
									<span className={styles.heroSaleLine}>
										<BlurText text="Every sale." root={scrollRef} delay={85} />{" "}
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
									From your first sale to your financial reports. Manage your point of sale, keep
									accurate books, and prepare BIR forms in one accounting system.
								</p>
								<div className={styles.heroActions} data-landing-reveal="">
									<Link href="/register" className={styles.heroPrimary}>
										Get started <Arrow />
									</Link>
									<a href="#overview" className={styles.heroSecondary}>
										Explore the platform <Arrow diagonal />
									</a>
								</div>
								<p className={styles.heroNote} data-landing-reveal="">
									<svg
										viewBox="0 0 20 20"
										fill="none"
										stroke="currentColor"
										strokeWidth="1.2"
										aria-hidden="true"
									>
										<circle cx="10" cy="10" r="7" />
										<ellipse cx="10" cy="10" rx="3" ry="7" />
										<path d="M3 10h14M4.5 6h11M4.5 14h11" />
									</svg>
									Built for Philippine businesses. Powered by Quanby Solutions Inc.
								</p>
							</div>
							<div className={styles.heroVisual} data-landing-reveal="">
								<AccountingFlowArt />
							</div>
						</div>
						<ul className={styles.heroDetails} aria-label="Explore QAccounting">
							<li data-landing-reveal="">
								<svg
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									strokeWidth="1.5"
									strokeLinecap="round"
									strokeLinejoin="round"
									aria-hidden="true"
								>
									<rect x="3" y="3" width="18" height="12" rx="2" />
									<path d="M9 15v4m6-4v4M6 21h12M7 7h4M7 11h8" />
								</svg>
								<div>
									<strong>Point of sale</strong>
									<span>Sales, invoices & collections.</span>
								</div>
							</li>
							<li data-landing-reveal="">
								<svg
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									strokeWidth="1.5"
									strokeLinecap="round"
									strokeLinejoin="round"
									aria-hidden="true"
								>
									<path d="M4 4h6v16H4V4ZM14 4h6v16h-6V4ZM7 8v4M17 8v4M4 17h6M14 17h6" />
								</svg>
								<div>
									<strong>Computerized accounting</strong>
									<span>Journals, ledger & financial reports.</span>
								</div>
							</li>
							<li data-landing-reveal="">
								<svg
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									strokeWidth="1.5"
									strokeLinecap="round"
									strokeLinejoin="round"
									aria-hidden="true"
								>
									<path d="M6 3h8l4 4v14H6V3ZM14 3v5h4M9 12h6M9 16h6" />
								</svg>
								<div>
									<strong>BIR forms</strong>
									<span>Prepare, review & export.</span>
								</div>
							</li>
						</ul>
					</div>
				</section>

				<AccountingSections />

				<section className={styles.finalCta} aria-labelledby="start-title" id="get-started">
					<div className={styles.ctaGrid} aria-hidden="true" />
					<div className={styles.ctaInner}>
						<p className={styles.ctaEyebrow} data-landing-reveal="">
							QAccounting for your business
						</p>
						<h2 id="start-title" data-landing-reveal="">
							Less scattered.
							<br />
							<span>More accounted for.</span>
						</h2>
						<p className={styles.ctaDescription} data-landing-reveal="">
							Bring your POS, accounting records, and BIR form preparation together.
							<br />
							Start with QAccounting.
						</p>
						<div className={styles.ctaActions} data-landing-reveal="">
							<Link href="/register" className={styles.primaryButton}>
								Create your account <Arrow />
							</Link>
							<a
								href="mailto:inquiries@quanbyit.com?subject=QAccounting%20inquiry"
								className={styles.textLink}
							>
								Talk to our team <Arrow diagonal />
							</a>
						</div>
						<span className={styles.ctaSignature} data-landing-reveal="">
							QAccounting <span>/</span> powered by Quanby Solutions Inc
						</span>
					</div>
				</section>
			</main>

			<footer className={styles.footer} id="contact">
				<div className={styles.footerTop}>
					<div className={styles.footerIntro} data-landing-reveal="">
						<a href="#home" aria-label="QAccounting home">
							<QAccountingBrand />
						</a>
						<p>
							Connected records.
							<br />A clearer picture of your business.
						</p>
						<a className={styles.contactEmail} href="mailto:inquiries@quanbyit.com">
							inquiries@quanbyit.com <Arrow diagonal />
						</a>
					</div>
					<nav aria-label="Footer navigation" data-landing-reveal="">
						<h2>Platform</h2>
						{navigation.map(item => (
							<a key={item.href} href={item.href}>
								{item.label}
							</a>
						))}
					</nav>
					<nav aria-label="Account navigation" data-landing-reveal="">
						<h2>Get connected</h2>
						<Link href="/login">
							Log in <Arrow diagonal />
						</Link>
						<Link href="/register">
							Create an account <Arrow diagonal />
						</Link>
						<a href="mailto:inquiries@quanbyit.com">
							Contact the team <Arrow diagonal />
						</a>
					</nav>
				</div>
				<div className={styles.footerWordmark} aria-hidden="true" data-landing-reveal="">
					QAccounting<span>.</span>
				</div>
				<div className={styles.footerBottom} data-landing-reveal="">
					<span>© {new Date().getFullYear()} Quanby Solutions Inc. All rights reserved.</span>
					<span className={styles.footerOrigin}>
						<Image src="/QAS.jpeg" alt="" width={20} height={20} /> Built for Philippine businesses.
					</span>
					<a href="#home">Back to top ↑</a>
				</div>
			</footer>
		</div>
	)
}
