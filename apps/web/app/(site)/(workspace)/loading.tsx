import { Skeleton } from "@/core/components/ui/skeleton"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"

export default function Loading() {
	return (
		<div className="psms-module-page flex flex-1 flex-col gap-5 px-4 pt-2 pb-6 md:px-6 md:pb-7 lg:px-7">
			<div className="border-border/80 bg-card rounded-2xl border p-5">
				<div className="flex items-start justify-between gap-4">
					<div className="space-y-2">
						<Skeleton className="h-10 w-80" />
						<Skeleton className="h-5 w-[40rem] max-w-[80vw]" />
					</div>
					<div className="flex gap-2">
						<Skeleton className="h-10 w-36" />
						<Skeleton className="h-10 w-32" />
					</div>
				</div>
			</div>

			<div className="border-border/80 bg-card rounded-[1.35rem] border p-6">
				<ModuleLoadingSkeleton />
			</div>
		</div>
	)
}
