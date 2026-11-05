import { QAccountingBrand } from "@/core/components/brand/qaccounting-brand"
import { Skeleton } from "@/core/components/ui/skeleton"

import styles from "./accounting-landing.module.css"

export function LandingPageSkeleton() {
	return (
		<>
			<span className="sr-only" role="status">
				Loading Quanby Computerized Accounting System
			</span>
			<div className={styles.shell} aria-busy="true" data-loading-layout="landing">
				<div
					className={`${styles.announcementWrap} flex min-h-9 items-center justify-center px-4 py-3`}
					aria-hidden="true"
				>
					<Skeleton className="h-3 w-96 max-w-full rounded-sm" />
				</div>
				<header className={styles.header} aria-hidden="true">
					<div className={styles.navInner}>
						<span className={styles.brand}>
							<QAccountingBrand compact />
							<span className={styles.brandCopy}>
								<strong>Quanby</strong>
								<span>Accounting System</span>
							</span>
						</span>
						<div className={styles.desktopNav}>
							{[0, 1, 2, 3].map(index => (
								<Skeleton key={index} className="h-4 w-16" />
							))}
						</div>
						<div className={styles.navActions}>
							<Skeleton className="size-10 rounded-lg" />
							<Skeleton className="h-4 w-10 rounded-sm" />
							<Skeleton className="hidden h-10 w-32 rounded-lg min-[561px]:block" />
							<Skeleton className="size-10 rounded-lg min-[851px]:hidden" />
						</div>
					</div>
				</header>
				<main aria-hidden="true">
					<section className={styles.hero}>
						<div className={styles.heroGrid}>
							<div className={styles.heroContent}>
								<Skeleton className="mb-6 h-3 w-40 max-[850px]:mx-auto" />
								<div className="space-y-3">
									<Skeleton className="h-12 w-full" />
									<Skeleton className="h-12 w-4/5" />
									<Skeleton className="h-12 w-3/5" />
								</div>
								<div className="mt-6 space-y-2">
									<Skeleton className="h-4 w-full" />
									<Skeleton className="h-4 w-4/5" />
								</div>
								<div className={styles.heroActions}>
									<Skeleton className="h-12 w-36 rounded-lg" />
									<Skeleton className="h-12 w-44 rounded-lg" />
								</div>
							</div>
							<Skeleton className="h-[500px] w-full max-w-[620px] justify-self-center rounded-2xl min-[851px]:h-[600px]" />
						</div>
					</section>
				</main>
			</div>
		</>
	)
}
