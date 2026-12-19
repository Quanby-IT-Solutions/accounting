import type { ReactNode } from "react"
import Image from "next/image"
import Link from "next/link"
import { Mail01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { MarketingAssistant } from "./marketing-assistant"
import { MarketingFooterCallout, MarketingNavigation } from "./marketing-navigation"

const footerGroups = [
	{
		title: "Product",
		links: [
			["Track your application", "/onboarding"],
			["Create an account", "/register"],
			["Sign in", "/login"],
			["How it works", "/how-it-works"],
			["Pricing", "/pricing"],
			["FAQ", "/faq"],
		],
	},
	{
		title: "Support",
		links: [
			["Help Center", "/help"],
			["Resource Guide", "/resources"],
			["Contact", "/contact"],
			["Track a ticket", "/track"],
			["Articles", "/search"],
		],
	},
	{
		title: "Company",
		links: [
			["About", "/about"],
			["About Quanby Solutions", "https://quanbyit.com"],
			["Privacy Policy", "/privacy-policy"],
			["Terms of Use", "/terms-of-use"],
		],
	},
] as const

function BrandLogo({ reversed = false, className }: { reversed?: boolean; className?: string }) {
	return (
		<Image
			src={
				reversed
					? "/brand/invoices-ph-horizontal-reversed.svg"
					: "/brand/invoices-ph-horizontal-full.svg"
			}
			alt=""
			className={className}
			width={226}
			height={69}
			priority={!reversed}
			unoptimized
		/>
	)
}

function MarketingFooter() {
	return (
		<footer className="marketing-footer">
			<div className="marketing-container marketing-footer-grid">
				<div className="marketing-footer-brand">
					<Link href="/" aria-label="invoices.ph home">
						<BrandLogo reversed />
					</Link>
					<p>
						Your e-invoicing provider for BIR electronic invoicing. We help Philippine businesses
						issue e-invoices and get ready before the April 30, 2027 deadline.
					</p>
					<a href="mailto:support@invoices.ph" className="marketing-footer-email">
						<HugeiconsIcon icon={Mail01Icon} className="size-3.5" aria-hidden />
						support@invoices.ph
					</a>
				</div>
				{footerGroups.map(({ title, links }) => (
					<nav key={title} aria-label={title}>
						<h2>{title}</h2>
						<ul>
							{links.map(([label, href]) => (
								<li key={href}>
									<Link href={href}>{label}</Link>
								</li>
							))}
						</ul>
					</nav>
				))}
			</div>
			<div className="marketing-footer-bottom">
				<div className="marketing-container">
					<p>© 2026 invoices.ph · Operated by Quanby Solutions, Inc.</p>
					<p>invoices.ph is not the Bureau of Internal Revenue (BIR).</p>
				</div>
			</div>
		</footer>
	)
}

export function MarketingFrame({ children }: { children: ReactNode }) {
	return (
		<div className="marketing-site">
			<a className="marketing-skip" href="#main">
				Skip to content
			</a>
			<header className="marketing-header">
				<div className="marketing-container marketing-header-inner">
					<Link className="marketing-header-brand" href="/" aria-label="invoices.ph">
						<BrandLogo className="marketing-header-logo-light" />
						<BrandLogo reversed className="marketing-header-logo-dark" />
					</Link>
					<MarketingNavigation />
				</div>
			</header>
			<main id="main" tabIndex={-1}>
				{children}
			</main>
			<MarketingFooterCallout />
			<MarketingFooter />
			<MarketingAssistant />
		</div>
	)
}
