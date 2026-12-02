import Image from "next/image"
import Link from "next/link"

import { PRODUCT_IDENTITY, PRODUCT_NAME } from "@repo/contracts/product-identity"

import { cn } from "@/core/lib/utils"
import { QasHero } from "@/features/landing/components/qas-hero"

import styles from "./auth-page-shell.module.css"
import { AuthThemeControls } from "./auth-theme-controls"
import { LoginPageShell } from "./login-page-shell"

interface AuthPageShellProps {
	children: React.ReactNode
	label: string
	mode?: "login" | "register"
	contentClassName?: string
	artwork?: React.ReactNode
}

export function AuthPageShell({
	children,
	label,
	mode = "login",
	contentClassName,
	artwork,
}: AuthPageShellProps) {
	if (mode === "login")
		return (
			<LoginPageShell label={label} contentClassName={contentClassName}>
				{children}
			</LoginPageShell>
		)
	return (
		<main className={styles.page}>
			<div className={styles.scene} aria-hidden="true">
				<span className={`${styles.accountingShape} ${styles.receiptShape}`}>
					<svg viewBox="0 0 48 56" fill="none" stroke="currentColor" strokeWidth="1.25">
						<path d="M10 6h28v44l-5-3-5 3-4-3-5 3-4-3-5 3V6Z" strokeLinejoin="round" />
						<path d="M17 16h14m-14 8h14m-14 8h9m-9 8h14" strokeLinecap="round" />
					</svg>
				</span>
				<span className={`${styles.accountingShape} ${styles.calculatorShape}`}>
					<svg viewBox="0 0 48 56" fill="none" stroke="currentColor" strokeWidth="1.25">
						<rect x="9" y="5" width="30" height="46" rx="5" />
						<rect x="15" y="12" width="18" height="10" rx="2" />
						<path
							d="M16 30h2m6 0h2m6 0h1m-17 7h2m6 0h2m6 0h1m-17 7h2m6 0h2m6 0h1"
							strokeLinecap="round"
						/>
					</svg>
				</span>
				<span className={`${styles.accountingShape} ${styles.coinShape}`}>
					<svg viewBox="0 0 52 52" fill="none" stroke="currentColor" strokeWidth="1.25">
						<circle cx="26" cy="26" r="19" />
						<circle cx="26" cy="26" r="14" />
						<path
							d="M26 16v20m5-15c0-5-10-5-10 0 0 6 10 4 10 10 0 5-10 5-10 0"
							strokeLinecap="round"
						/>
					</svg>
				</span>
				<span className={`${styles.accountingShape} ${styles.chartShape}`}>
					<svg viewBox="0 0 56 48" fill="none" stroke="currentColor" strokeWidth="1.25">
						<path
							d="M8 8v32h42M16 34V23h7v11m6 0V17h7v17m6 0V10h7v24"
							strokeLinecap="round"
							strokeLinejoin="round"
						/>
					</svg>
				</span>
			</div>
			<section className={styles.frame} aria-label={label} data-mode={mode}>
				<div className={styles.formPane}>
					<div className={styles.headerRow}>
						<Link href="/" aria-label={`${PRODUCT_NAME} home`} className={styles.brand}>
							<span className={styles.brandIcon}>
								<Image src="/quanby-e-invoicing-mark.svg" alt="" width={44} height={44} priority />
							</span>
							<span className={styles.brandCopy}>
								<strong>{PRODUCT_NAME}</strong>
								<span className={styles.poweredBy}>powered by Quanby Solutions Inc</span>
							</span>
						</Link>
						<AuthThemeControls />
					</div>

					<div className={cn(styles.formContent, contentClassName)}>{children}</div>

					<footer className={styles.footer}>
						<span>
							{PRODUCT_IDENTITY} · © {new Date().getFullYear()} Quanby Solutions Inc
						</span>
						<Link href="/">Back to home</Link>
					</footer>
				</div>

				<aside className={styles.visualPane} aria-label={`${PRODUCT_NAME} by Quanby Solutions Inc`}>
					<div className={styles.visualTopline}>
						<span className={styles.visualDot} aria-hidden="true" />
						Made for your business
					</div>
					<div className={styles.heroCanvas}>
						{artwork ?? <QasHero className={styles.heroStage} />}
					</div>
					<div className={styles.visualCaption}>
						<span className={styles.captionLine} aria-hidden="true" />
						<h2>
							{mode === "register" ? "A clearer start" : "Your invoices,"}
							<br />
							{mode === "register" ? "for your business." : "all in one place."}
						</h2>
						<p>Create, issue, and share customer invoices from one workspace.</p>
					</div>
				</aside>
			</section>
		</main>
	)
}
