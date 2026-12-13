"use client"

import { useEffect, useRef } from "react"
import type { Route } from "next"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { MarketingAccountLinks } from "./marketing-account-links"

const links = [
	["How it works", "/how-it-works"],
	["Pricing", "/pricing"],
	["Requirements", "/#requirements"],
	["FAQ", "/faq"],
	["Contact", "/contact"],
	["Help Center", "/help"],
] as const satisfies readonly (readonly [string, Route])[]

function MenuLinks({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
	return links.map(([label, href]) => (
		<Link
			key={href}
			href={href}
			aria-current={pathname === href ? "page" : undefined}
			onClick={onNavigate}
		>
			{label}
		</Link>
	))
}

export function MarketingNavigation() {
	const pathname = usePathname()
	const menuRef = useRef<HTMLDetailsElement>(null)
	const menuButtonRef = useRef<HTMLElement>(null)

	useEffect(() => {
		function dismiss(event: PointerEvent) {
			if (event.target instanceof Node && !menuRef.current?.contains(event.target)) {
				menuRef.current?.removeAttribute("open")
			}
		}

		document.addEventListener("pointerdown", dismiss)
		return () => document.removeEventListener("pointerdown", dismiss)
	}, [])

	return (
		<>
			<nav className="marketing-nav" aria-label="Main navigation">
				<MenuLinks pathname={pathname} />
			</nav>
			<div className="marketing-header-actions">
				{pathname !== "/" && (
					<span className="marketing-header-deadline">BIR deadline: Dec 31, 2026</span>
				)}
				<MarketingAccountLinks />
				<details
					className="marketing-menu"
					ref={menuRef}
					onKeyDown={event => {
						if (event.key === "Escape" && menuRef.current?.open) {
							menuRef.current.open = false
							menuButtonRef.current?.focus()
						}
					}}
				>
					<summary className="marketing-button marketing-button-outline" ref={menuButtonRef}>
						Menu
					</summary>
					<nav aria-label="Mobile navigation">
						<MenuLinks
							pathname={pathname}
							onNavigate={() => menuRef.current?.removeAttribute("open")}
						/>
						<Link href="/login" className="marketing-mobile-sign-in">
							Sign in
						</Link>
					</nav>
				</details>
			</div>
		</>
	)
}

export function MarketingFooterCallout() {
	const pathname = usePathname()
	if (pathname === "/" || pathname === "/onboarding") return null

	return (
		<section className="marketing-home-section marketing-footer-callout">
			<div className="marketing-container">
				<div className="marketing-home-cta">
					<div>
						<p className="marketing-footer-callout-eyebrow">
							BIR e-invoicing · Deadline Dec 31, 2026
						</p>
						<h2 className="marketing-section-title">Get BIR e-invoicing ready — Free onboarding</h2>
						<p>
							Covered businesses must issue electronic invoices on or before December 31, 2026.
							Create an account to prepare and track your application.
						</p>
					</div>
					<MarketingAccountLinks />
				</div>
			</div>
		</section>
	)
}
