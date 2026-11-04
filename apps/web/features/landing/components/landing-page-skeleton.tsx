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
				<div className={styles.announcementWrap} aria-hidden="true">
					<Skeleton className="h-8 w-80 max-w-full rounded-full" />
				</div>
				<header className={styles.header} aria-hidden="true">
					<div className={styles.navInner}>
						<QAccountingBrand />
						<div className="hidden gap-4 md:flex">
							{[0, 1, 2, 3].map(index => (
								<Skeleton key={index} className="h-4 w-16" />
							))}
						</div>
						<div className="flex justify-end gap-2">
							<Skeleton className="size-9 rounded-full" />
							<Skeleton className="h-9 w-24 rounded-full" />
						</div>
					</div>
				</header>
				<main aria-hidden="true">
					<section className={styles.hero}>
						<div className={styles.heroContainer}>
							<div className={styles.heroContent}>
								<div className="space-y-3">
									<Skeleton className="mx-auto h-12 w-full max-w-xl" />
									<Skeleton className="mx-auto h-12 w-4/5 max-w-lg" />
								</div>
								<div className="mx-auto mt-6 max-w-lg space-y-2">
									<Skeleton className="h-4 w-full" />
									<Skeleton className="mx-auto h-4 w-4/5" />
								</div>
								<div className="mt-6 flex justify-center gap-3">
									<Skeleton className="h-12 w-36 rounded-full" />
									<Skeleton className="h-12 w-44 rounded-full" />
								</div>
							</div>
							<Skeleton className="mx-auto mt-10 h-80 w-full max-w-5xl rounded-2xl" />
						</div>
					</section>
				</main>
			</div>
		</>
	)
}
