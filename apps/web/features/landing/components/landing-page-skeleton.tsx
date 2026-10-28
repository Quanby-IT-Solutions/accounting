import { QAccountingBrand } from "@/core/components/brand/qaccounting-brand"
import { Skeleton } from "@/core/components/ui/skeleton"
import { cn } from "@/core/lib/utils"

import styles from "./accounting-landing.module.css"
import heroStyles from "./qas-hero.module.css"

export function LandingPageSkeleton() {
	return (
		<>
			<span className="sr-only" role="status">
				Loading Quanby Computerized Accounting System
			</span>
			<div className={styles.shell} aria-busy="true" data-loading-layout="landing">
				<header className={styles.header} aria-hidden="true">
					<div className={styles.navInner}>
						<QAccountingBrand className="max-w-[340px] gap-2.5 [&_[data-slot=brand-logo]]:size-10 [&_[data-slot=brand-name]]:text-[12px] [&_[data-slot=brand-name]]:sm:text-[17px] [&_[data-slot=brand-tagline]]:text-[8px]" />
						<div className="hidden gap-6 lg:flex">
							{[0, 1, 2, 3].map(index => (
								<Skeleton key={index} className="h-5 w-20" />
							))}
						</div>
						<div className="flex gap-3">
							<Skeleton className="size-9 rounded-full" />
							<Skeleton className="hidden h-9 w-24 rounded-full sm:block" />
						</div>
					</div>
				</header>
				<main aria-hidden="true">
					<section className={styles.hero}>
						<div className={styles.heroKicker}>
							<Skeleton className="h-4 w-56" />
						</div>
						<div className={styles.heroArtwork}>
							<div className={styles.gridCurtain}>
								{Array.from({ length: 9 }, (_, index) => (
									<span key={index} />
								))}
							</div>
							<div className={styles.heroObject}>
								<div className={cn(heroStyles.stage, "grid place-items-center")}>
									<Skeleton className="aspect-square w-[var(--plate-size)] max-w-full rounded-[26%]" />
								</div>
							</div>
						</div>
						<div className={styles.heroContent}>
							<div className={styles.heroTitleBlock}>
								<div className="space-y-2">
									<Skeleton className="h-9 w-72 max-w-full" />
									<Skeleton className="h-9 w-80 max-w-full" />
								</div>
								<div className="mt-5 space-y-2">
									<Skeleton className="h-4 w-full" />
									<Skeleton className="h-4 w-4/5" />
								</div>
							</div>
							<div className={styles.heroCenter}>
								<Skeleton className="h-11 w-40 rounded-full" />
								<Skeleton className="h-4 w-44" />
							</div>
							<div className={styles.heroCopy}>
								<Skeleton className="h-6 w-60 max-w-full" />
								<div className="mt-4 space-y-2">
									{[0, 1, 2].map(index => (
										<Skeleton key={index} className="h-4 w-full" />
									))}
								</div>
								<Skeleton className="mt-5 h-4 w-40" />
							</div>
						</div>
						<div className={styles.heroBottom}>
							<Skeleton className="h-4 w-64 max-w-full" />
							<Skeleton className="h-4 w-52 max-w-full" />
							<Skeleton className="h-4 w-40" />
						</div>
					</section>
				</main>
			</div>
		</>
	)
}
