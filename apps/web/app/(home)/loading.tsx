import { Skeleton } from "@/core/components/ui/skeleton"

export default function Loading() {
	return (
		<div className="min-h-screen font-sans">
			<nav className="border-border border-b">
				<div className="mx-auto flex max-w-7xl items-center justify-between px-8 py-5">
					<Skeleton className="h-7 w-24" />
					<Skeleton className="h-9 w-28" />
				</div>
			</nav>
			<main className="mx-auto flex max-w-7xl flex-col gap-6 p-8 pb-0">
				<Skeleton className="h-10 w-80" />
				<Skeleton className="h-6 w-[36rem] max-w-full" />
				<div className="grid gap-4 md:grid-cols-3">
					<Skeleton className="h-28 rounded-2xl" />
					<Skeleton className="h-28 rounded-2xl" />
					<Skeleton className="h-28 rounded-2xl" />
				</div>
				<Skeleton className="h-[380px] rounded-2xl" />
			</main>
		</div>
	)
}

