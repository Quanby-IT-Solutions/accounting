"use client"

import { useEffect, useState } from "react"
import type { Route } from "next"
import Link from "next/link"
import {
	ArrowRight01Icon,
	CheckmarkBadge04Icon,
	CheckmarkCircle02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Skeleton } from "@/core/components/ui/skeleton"

type ChecklistStep = {
	id: string
	label: string
	description: string
	href: string
	complete: boolean
	isRequired: boolean
}

type ChecklistResponse = {
	steps: ChecklistStep[]
	isAllComplete: boolean
	requiredComplete: boolean
	nextHref: string | null
}

function useSetupChecklist() {
	const [data, setData] = useState<ChecklistResponse | null>(null)
	const [loading, setLoading] = useState(true)

	useEffect(() => {
		let cancelled = false
		fetch("/api/setup/checklist")
			.then(r => (r.ok ? r.json() : null))
			.then(json => {
				if (!cancelled) setData(json)
			})
			.catch(() => {})
			.finally(() => {
				if (!cancelled) setLoading(false)
			})
		return () => {
			cancelled = true
		}
	}, [])

	return { data, loading }
}

function StepCard({
	step,
	index,
	isNext,
}: {
	step: ChecklistStep
	index: number
	isNext: boolean
}) {
	return (
		<Link
			href={step.href as Route}
			className={[
				"flex items-start gap-3 rounded-lg border p-4 text-sm transition",
				step.complete
					? "border-emerald-200 bg-emerald-50/50 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/50 dark:hover:bg-emerald-950/40"
					: isNext
						? "border-primary/40 bg-primary/5 ring-primary/20 hover:bg-primary/10 ring-1"
						: "hover:border-border hover:bg-muted/40 border bg-transparent",
			].join(" ")}
		>
			<span className="mt-0.5 shrink-0">
				{step.complete ? (
					<span className="flex size-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
						<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-3.5" strokeWidth={2} />
					</span>
				) : isNext ? (
					<span className="border-primary text-primary flex size-5 items-center justify-center rounded-full border-2">
						<span className="bg-primary size-2 rounded-full" />
					</span>
				) : (
					<span className="border-muted-foreground/30 flex size-5 items-center justify-center rounded-full border-2">
						<span className="bg-muted-foreground/20 size-2 rounded-full" />
					</span>
				)}
			</span>
			<div className="min-w-0">
				<div className="flex items-center gap-1.5">
					<span
						className={[
							"font-medium",
							step.complete ? "text-emerald-700 dark:text-emerald-300" : "",
						].join(" ")}
					>
						{step.label}
					</span>
					{step.isRequired && !step.complete && (
						<Badge
							variant="outline"
							className="border-destructive/40 text-destructive h-4 px-1 py-0 text-[10px]"
						>
							Required
						</Badge>
					)}
					{step.complete && (
						<Badge
							variant="outline"
							className="h-4 border-emerald-300 px-1 py-0 text-[10px] text-emerald-600 dark:border-emerald-800 dark:text-emerald-400"
						>
							Done
						</Badge>
					)}
				</div>
				<p className="text-muted-foreground mt-0.5 text-xs leading-snug">{step.description}</p>
				{isNext && (
					<span className="text-primary mt-1.5 flex items-center gap-1 text-xs font-medium">
						Start here
						<HugeiconsIcon icon={ArrowRight01Icon} className="size-3" />
					</span>
				)}
			</div>
		</Link>
	)
}

function LoadingSkeleton() {
	return (
		<section className="bg-background overflow-hidden rounded-lg border shadow-sm">
			<div className="p-5 md:p-6">
				<Skeleton className="h-5 w-28 rounded-full" />
				<Skeleton className="mt-3 h-7 w-56" />
				<Skeleton className="mt-2 h-4 w-80 max-w-full" />
				<div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{Array.from({ length: 9 }).map((_, i) => (
						<Skeleton key={i} className="h-20 rounded-lg" />
					))}
				</div>
			</div>
		</section>
	)
}

function AllCompleteCard({ totalCount }: { totalCount: number }) {
	return (
		<section className="overflow-hidden rounded-lg border border-emerald-200 bg-emerald-50 shadow-sm dark:border-emerald-800 dark:bg-emerald-950/40">
			<div className="flex items-start gap-4 p-5 md:p-6">
				<div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
					<HugeiconsIcon icon={CheckmarkBadge04Icon} className="size-6" strokeWidth={1.5} />
				</div>
				<div className="min-w-0">
					<Badge
						variant="outline"
						className="border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300"
					>
						Setup complete
					</Badge>
					<h2 className="mt-2 text-xl font-semibold tracking-tight text-emerald-900 dark:text-emerald-300">
						Your workspace is fully configured
					</h2>
					<p className="mt-1 text-sm text-emerald-700 dark:text-emerald-300">
						All {totalCount} setup steps are complete. Transaction and operating modules are fully
						unlocked.
					</p>
				</div>
			</div>
		</section>
	)
}

export function SetupProgressPanel() {
	const { data, loading } = useSetupChecklist()

	if (loading) return <LoadingSkeleton />
	if (!data) return null

	const completedCount = data.steps.filter(s => s.complete).length
	const totalCount = data.steps.length
	const nextStep = data.steps.find(s => !s.complete)

	if (data.isAllComplete) return <AllCompleteCard totalCount={totalCount} />

	return (
		<section className="bg-background overflow-hidden rounded-lg border shadow-sm">
			<div className="p-5 md:p-6">
				<div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
					<div className="min-w-0">
						<div className="flex items-center gap-2">
							<Badge variant="default">First login setup</Badge>
							<span className="text-muted-foreground text-xs">
								{completedCount} of {totalCount} complete
							</span>
						</div>
						<h2 className="mt-3 text-2xl font-semibold tracking-tight md:text-3xl">
							Setup your account
						</h2>
						<p className="text-muted-foreground mt-2 max-w-xl text-sm md:text-base">
							Complete all {totalCount} required steps to unlock operating modules and transaction
							processing.
						</p>
					</div>
					{data.nextHref && (
						<Button
							className="shrink-0"
							nativeButton={false}
							render={<Link href={data.nextHref as Route} />}
						>
							Continue setup
							<HugeiconsIcon icon={ArrowRight01Icon} className="size-4" />
						</Button>
					)}
				</div>

				<div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
					{data.steps.map((step, index) => (
						<StepCard
							key={step.id}
							step={step}
							index={index}
							isNext={!step.complete && nextStep?.id === step.id}
						/>
					))}
				</div>
			</div>
		</section>
	)
}
