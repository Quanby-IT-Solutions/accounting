import Link from "next/link"

import { QAccountingBrand } from "@/core/components/brand/qaccounting-brand"

import styles from "./landing-footer.module.css"

const offices = [
	{
		city: "Legazpi",
		building: "4F DOSC Bldg",
		street: "Landco Business Park Kapantawan",
		locality: "Legazpi City, Albay 4500",
	},
]

const explore = [
	{ label: "Platform", href: "#overview" },
	{ label: "BIR preparation", href: "#bir-preparation" },
	{ label: "Capabilities", href: "#features" },
	{ label: "How it works", href: "#how-it-works" },
	{ label: "FAQs", href: "#faqs" },
	{ label: "Pricing & onboarding", href: "#pricing" },
	{ label: "Privacy enquiries", href: "mailto:inquiries@quanbyit.com?subject=Privacy%20enquiry" },
]

const socials = [
	{ name: "Facebook", kind: "facebook", href: "https://www.facebook.com/quanbysolutionsinc/" },
	{ name: "LinkedIn", kind: "linkedin", href: "https://www.linkedin.com/company/qbsolinc" },
	{ name: "YouTube", kind: "youtube", href: "https://www.youtube.com/@QuanbySolutions" },
] as const

function ExternalArrow() {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
			<path d="M6 18 18 6M6 6h12v12" />
		</svg>
	)
}

function LocationIcon() {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
			<path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z" />
			<circle cx="12" cy="10" r="2.5" />
		</svg>
	)
}

function SocialIcon({ kind }: { kind: (typeof socials)[number]["kind"] }) {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
		>
			{kind === "facebook" ? (
				<>
					<rect x="3.5" y="3.5" width="17" height="17" rx="4" />
					<path d="M13 20.5v-8h3l.5-3H13V8c0-1 .5-1.5 1.5-1.5H17m-7 6h3" />
				</>
			) : kind === "linkedin" ? (
				<>
					<rect x="3.5" y="3.5" width="17" height="17" rx="3" />
					<path d="M8 10.5v6M12 16.5v-6m0 2.5c0-3.5 4.5-3.5 4.5 0v3.5" />
					<circle cx="8" cy="7.5" r="0.75" fill="currentColor" stroke="none" />
				</>
			) : (
				<>
					<rect x="2.5" y="5" width="19" height="14" rx="4" />
					<path d="m10 9 5 3-5 3V9Z" />
				</>
			)}
		</svg>
	)
}

export function LandingFooter() {
	return (
		<footer
			id="contact"
			className={styles.footer}
			aria-label="Quanby Computerized Accounting System contact and links"
		>
			<div className={styles.container}>
				<div className={styles.top}>
					<div className={styles.intro} data-landing-reveal="">
						<a
							href="#home"
							aria-label="Quanby Computerized Accounting System home"
							className={styles.brand}
						>
							<QAccountingBrand />
						</a>
						<p className={styles.description}>
							Connected accounting for Philippine businesses. Manage sales, purchases, payments,
							books, and BIR form drafts in one workspace.
						</p>
						<address className={styles.addresses}>
							{offices.map(office => (
								<a
									key={office.city}
									href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${office.building}, ${office.street}, ${office.locality}`)}`}
									target="_blank"
									rel="noopener noreferrer"
									className={styles.contactRow}
									aria-label={`${office.building}, ${office.street}, ${office.locality}. View our ${office.city} office on Google Maps (opens in a new tab)`}
								>
									<span className={styles.contactIcon}>
										<LocationIcon />
									</span>
									<span>
										<strong>{office.building}</strong>
										<span>{office.street}</span>
										<span>{office.locality}</span>
									</span>
								</a>
							))}
							<a
								href="mailto:inquiries@quanbyit.com"
								className={`${styles.contactRow} ${styles.email}`}
							>
								<span className={styles.contactIcon}>
									<svg
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										strokeWidth="1.5"
										aria-hidden="true"
									>
										<rect x="3" y="5" width="18" height="14" rx="3" />
										<path d="m3 7 9 6 9-6" />
									</svg>
								</span>
								<span>inquiries@quanbyit.com</span>
							</a>
						</address>
					</div>

					<nav className={styles.explore} aria-label="Footer navigation" data-landing-reveal="">
						<h2>Explore</h2>
						{explore.map(item => (
							<a key={item.href} href={item.href}>
								{item.label}
							</a>
						))}
						<Link href="/register">
							Create an account <ExternalArrow />
						</Link>
					</nav>

					<div className={styles.connect} data-landing-reveal="">
						<h2>Connect</h2>
						<p>Follow Quanby Solutions for product news and company updates.</p>
						<div className={styles.socials} role="group" aria-label="Quanby Solutions social media">
							{socials.map(social => (
								<a
									key={social.kind}
									href={social.href}
									target="_blank"
									rel="noopener noreferrer"
									aria-label={`Quanby Solutions on ${social.name} (opens in a new tab)`}
								>
									<SocialIcon kind={social.kind} />
								</a>
							))}
						</div>
						<span className={styles.companyLine}>Powered by Quanby Solutions Inc.</span>
						<a
							href="https://quanbyit.com/"
							target="_blank"
							rel="noopener noreferrer"
							className={styles.companyLink}
						>
							Visit our company website <ExternalArrow />
						</a>
						<Link href="/login" className={styles.loginLink}>
							Log in to Quanby Computerized Accounting System <ExternalArrow />
						</Link>
					</div>
				</div>

				<div className={styles.bottom} data-landing-reveal="">
					<span className={styles.origin}>
						<svg
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.4"
							aria-hidden="true"
						>
							<circle cx="12" cy="12" r="9" />
							<ellipse cx="12" cy="12" rx="4" ry="9" />
							<path d="M3 12h18M5 6.5h14M5 17.5h14" />
						</svg>
						Built for Philippine businesses.
					</span>
					<div className={styles.copyright}>
						<span>© {new Date().getFullYear()} Quanby Solutions Inc. All rights reserved.</span>
						<a href="#home">Back to top ↑</a>
					</div>
				</div>
			</div>
		</footer>
	)
}
