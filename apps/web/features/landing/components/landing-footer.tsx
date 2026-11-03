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
	{ label: "Platform overview", href: "#overview" },
	{ label: "How it works", href: "#how-it-works" },
	{ label: "For your business", href: "#for-business" },
	{ label: "For accountants", href: "#for-accountants" },
	{ label: "Invoicing & records", href: "#features" },
	{ label: "FAQs", href: "#faqs" },
]

const socials = [
	{ name: "Facebook", kind: "facebook", href: "https://www.facebook.com/quanbysolutionsinc/" },
	{ name: "LinkedIn", kind: "linkedin", href: "https://www.linkedin.com/company/qbsolinc" },
	{ name: "YouTube", kind: "youtube", href: "https://www.youtube.com/@QuanbySolutions" },
] as const

function Arrow({ up = false }: { up?: boolean }) {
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
			<path d={up ? "M12 19V5m-5 5 5-5 5 5" : "M6 18 18 6M6 6h12v12"} />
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
							Your business. Accounted for.
							<span>
								Invoicing, accounting, and BIR form preparation for Philippine businesses.
							</span>
						</p>
						<div className={styles.accountLinks}>
							<Link href="/register">
								Create an account <Arrow />
							</Link>
							<Link href="/login">
								Log in to your workspace <Arrow />
							</Link>
						</div>
					</div>

					<nav className={styles.explore} aria-label="Footer navigation" data-landing-reveal="">
						<h2>Explore the platform</h2>
						{explore.map(item => (
							<a key={item.href} href={item.href}>
								{item.label}
							</a>
						))}
					</nav>

					<div className={styles.contact} data-landing-reveal="">
						<h2>Let’s talk accounting</h2>
						<a href="mailto:inquiries@quanbyit.com" className={styles.email}>
							inquiries@quanbyit.com <Arrow />
						</a>
						<address className={styles.addresses}>
							{offices.map(office => (
								<a
									key={office.city}
									href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${office.building}, ${office.street}, ${office.locality}`)}`}
									target="_blank"
									rel="noopener noreferrer"
									aria-label={`${office.building}, ${office.street}, ${office.locality}. View our ${office.city} office on Google Maps (opens in a new tab)`}
								>
									<strong>{office.city} office</strong>
									<span>{office.building}</span>
									<span>{office.street}</span>
									<span>{office.locality}</span>
								</a>
							))}
						</address>
						<a
							href="https://quanbyit.com/"
							target="_blank"
							rel="noopener noreferrer"
							className={styles.companyLink}
						>
							Visit Quanby Solutions <Arrow />
						</a>
					</div>
				</div>

				<div className={styles.companyRow} data-landing-reveal="">
					<span className={styles.origin}>
						<span aria-hidden="true" /> Built for Philippine businesses.
					</span>
					<div className={styles.socials} aria-label="Quanby Solutions social media">
						<span>Stay connected</span>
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
				</div>

				<div className={styles.wordmark} aria-hidden="true">
					Quanby<span>.</span>
				</div>

				<div className={styles.bottom}>
					<span>© {new Date().getFullYear()} Quanby Solutions Inc. All rights reserved.</span>
					<a href="#home">
						Back to top <Arrow up />
					</a>
				</div>
			</div>
		</footer>
	)
}
