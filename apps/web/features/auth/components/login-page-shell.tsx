import Image from "next/image"
import Link from "next/link"

import { cn } from "@/core/lib/utils"

import { AuthThemeControls } from "./auth-theme-controls"
import styles from "./login-page-shell.module.css"

const features = [
	{
		step: "01",
		key: "capture",
		title: "Keep your transactions together.",
		description: "Record sales and purchases with the source documents behind every entry.",
	},
	{
		step: "02",
		key: "understand",
		title: "Know where your business stands.",
		description: "Follow collections, check balances, and explore your company’s performance.",
	},
	{
		step: "03",
		key: "prepare",
		title: "Make reporting part of the routine.",
		description: "Bring your books, reports, and supported BIR form drafts into one workspace.",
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
					Back to Quanby
				</Link>
				<AuthThemeControls className={styles.theme} />
			</header>

			<div className={styles.content}>
				<section className={styles.card} aria-label={label}>
					<Link
						href="/"
						className={styles.brand}
						aria-label="Quanby Computerized Accounting System home"
					>
						<span className={styles.logo}>
							<Image src="/QAS.jpeg" alt="" width={48} height={48} priority />
						</span>
						<span>
							<strong>Quanby</strong>
							<span className={styles.productName}>Computerized Accounting System</span>
						</span>
					</Link>
					<div className={cn(styles.formContent, contentClassName)}>{children}</div>
				</section>

				<aside className={styles.marketing} aria-label="Accounting with Quanby">
					<p className={styles.eyebrow}>
						<span aria-hidden="true" />
						Made for Philippine businesses
					</p>
					<h2>
						Every sale.
						<br />
						Every peso.
						<br />
						<span>Accounted for.</span>
					</h2>
					<p className={styles.intro}>
						A clearer view of your business starts with connected accounting.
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

			<footer className={styles.footer}>© {new Date().getFullYear()} Quanby Solutions Inc.</footer>
		</main>
	)
}
