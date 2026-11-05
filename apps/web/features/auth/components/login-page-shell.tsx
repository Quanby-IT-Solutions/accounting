import Image from "next/image"
import Link from "next/link"

import { cn } from "@/core/lib/utils"

import { AuthThemeControls } from "./auth-theme-controls"
import styles from "./login-page-shell.module.css"

const features = [
	{
		key: "connected",
		label: "Connected",
		title: "From source documents to books.",
		description:
			"Keep your sales, purchases, and journal entries together, with the records behind every number close at hand.",
		path: "M6 3h9l4 4v14H6V3Zm9 0v5h4M9 12h7m-7 4h7",
	},
	{
		key: "informed",
		label: "Informed",
		title: "See the story behind your numbers.",
		description:
			"Follow collections, review company balances, and explore financial performance with interactive analytics.",
		path: "M4 4v16h17M8 16v-5m5 5V7m5 9V4",
	},
	{
		key: "prepared",
		label: "Prepared",
		title: "Bring clarity to every reporting period.",
		description:
			"Organize your accounting records and prepare supported BIR forms for review, all within your company workspace.",
		path: "m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Zm-4 9 3 3 5-6",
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
			<div className={styles.grid} aria-hidden="true" />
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
					<p className={styles.eyebrow}>Built for Philippine businesses</p>
					<h2>
						Your accounting.
						<br />
						All in one place.
					</h2>
					<p className={styles.intro}>
						Record transactions, keep your books, and prepare reports in one company workspace.
					</p>
					<ul className={styles.features}>
						{features.map(feature => (
							<li key={feature.key}>
								<svg
									className={styles.featureIcon}
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									strokeWidth="1.4"
									strokeLinecap="round"
									strokeLinejoin="round"
									aria-hidden="true"
								>
									<path d={feature.path} />
								</svg>
								<div>
									<p className={styles.featureLabel}>{feature.label}</p>
									<h3>{feature.title}</h3>
									<p className={styles.featureDescription}>{feature.description}</p>
								</div>
							</li>
						))}
					</ul>
				</aside>
			</div>

			<footer className={styles.footer}>© {new Date().getFullYear()} Quanby Solutions Inc.</footer>
			<div className={styles.landscape} aria-hidden="true">
				<svg viewBox="0 0 1440 230" preserveAspectRatio="none" fill="none">
					<path
						d="M0 54C160 11 292 109 503 81s264 103 497 51 291-27 440-38v136H0V54Z"
						className={styles.waveBack}
					/>
					<path
						d="M0 72c190-39 315 60 532 52s278 91 505 25 297-12 403-8v89H0V72Z"
						className={styles.waveMiddle}
					/>
					<path
						d="M0 104c205-29 306 59 527 45s281 53 513 14 273-25 400-31v98H0V104Z"
						className={styles.waveFront}
					/>
					<path
						d="M629 164c201 37 336-46 589-39"
						stroke="#ff5b60"
						strokeWidth="1.8"
						strokeLinecap="round"
						opacity=".6"
					/>
				</svg>
			</div>
		</main>
	)
}
