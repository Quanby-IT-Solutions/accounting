import Image from "next/image"
import Link from "next/link"

import { PRODUCT_IDENTITY, PRODUCT_NAME } from "@repo/contracts/product-identity"

import { cn } from "@/core/lib/utils"

import { AuthThemeControls } from "./auth-theme-controls"
import styles from "./login-page-shell.module.css"

const features = [
	{
		step: "01",
		key: "capture",
		title: "Create accurate invoices.",
		description: "Prepare customer details, items, taxes, and invoice numbers in one place.",
	},
	{
		step: "02",
		key: "understand",
		title: "Issue and share with confidence.",
		description: "Preview your invoice, download a PDF, or share a secure buyer link.",
	},
	{
		step: "03",
		key: "prepare",
		title: "Keep invoicing through downtime.",
		description: "Prepare invoices offline and reconcile them when your connection returns.",
	},
] as const

export function LoginPageShell({
	children,
	label,
	contentClassName,
}: {
	children: React.ReactNode
	label: string
	contentClassName?: string
}) {
	return (
		<main className={styles.page}>
			<header className={styles.topbar}>
				<Link href="/" className={styles.backLink}>
					<svg
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.7"
						aria-hidden="true"
					>
						<path d="m14 7-5 5 5 5" strokeLinecap="round" strokeLinejoin="round" />
					</svg>
					Back to {PRODUCT_NAME}
				</Link>
				<AuthThemeControls className={styles.theme} />
			</header>

			<div className={styles.content}>
				<section className={styles.card} aria-label={label}>
					<Link href="/" className={styles.brand} aria-label={`${PRODUCT_NAME} home`}>
						<span className={styles.logo}>
							<Image src="/quanby-e-invoicing-mark.svg" alt="" width={48} height={48} priority />
						</span>
						<span>
							<strong>{PRODUCT_NAME}</strong>
							<span className={styles.productName}>powered by Quanby Solutions Inc</span>
						</span>
					</Link>
					<div className={cn(styles.formContent, contentClassName)}>{children}</div>
				</section>

				<aside className={styles.marketing} aria-label={PRODUCT_NAME}>
					<p className={styles.eyebrow}>
						<span aria-hidden="true" />
						Made for Philippine businesses
					</p>
					<h2>
						Create invoices.
						<br />
						Share securely.
						<br />
						<span>Keep moving.</span>
					</h2>
					<p className={styles.intro}>
						Electronic invoicing for Philippine businesses, from preparation to delivery.
					</p>
					<ul className={styles.features}>
						{features.map(feature => (
							<li key={feature.key}>
								<span className={styles.featureNumber} aria-hidden="true">
									{feature.step}
								</span>
								<div>
									<h3>{feature.title}</h3>
									<p className={styles.featureDescription}>{feature.description}</p>
								</div>
							</li>
						))}
					</ul>
				</aside>
			</div>

			<footer className={styles.footer}>
				{PRODUCT_IDENTITY} · © {new Date().getFullYear()} Quanby Solutions Inc.
			</footer>
		</main>
	)
}
