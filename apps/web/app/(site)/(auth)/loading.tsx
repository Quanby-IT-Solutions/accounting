import { Skeleton } from "@/core/components/ui/skeleton"

export default function Loading() {
	return (
		<div className="relative flex min-h-svh items-center justify-center px-4 py-10">
			<div className="w-full max-w-5xl">
				<div className="grid overflow-hidden rounded-2xl border border-[#00167a]/10 bg-white/80 shadow-2xl shadow-[#00167a]/10 lg:grid-cols-[1.08fr_0.92fr]">
					<div className="space-y-4 p-8 md:p-12">
						<Skeleton className="mx-auto h-14 w-14 rounded-xl" />
						<Skeleton className="mx-auto h-5 w-64" />
						<Skeleton className="h-10 w-full" />
						<Skeleton className="h-10 w-full" />
						<Skeleton className="h-11 w-full" />
					</div>
					<div className="hidden border-l border-[#00167a]/10 bg-[linear-gradient(145deg,#00167a,#cc0880)] lg:block" />
				</div>
			</div>
		</div>
	)
}
