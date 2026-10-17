import type { ReactNode } from "react"

import { Badge } from "@/core/components/ui/badge"
import {
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Label } from "@/core/components/ui/label"
import { cn } from "@/core/lib/utils"

type ComplianceTone = "standard" | "caution" | "critical" | "final"

const toneStyles: Record<ComplianceTone, { rail: string; badge: string; glow: string }> = {
	standard: {
		rail: "from-sky-500 via-blue-500 to-indigo-500",
		badge: "border-sky-400/35 bg-sky-400/10 text-sky-700 dark:text-sky-200",
		glow: "bg-sky-400/15",
	},
	caution: {
		rail: "from-amber-400 via-orange-500 to-rose-500",
		badge: "border-amber-400/35 bg-amber-400/10 text-amber-700 dark:text-amber-200",
		glow: "bg-amber-400/15",
	},
	critical: {
		rail: "from-rose-500 via-red-500 to-orange-500",
		badge: "border-rose-400/35 bg-rose-400/10 text-rose-700 dark:text-rose-200",
		glow: "bg-rose-400/15",
	},
	final: {
		rail: "from-violet-500 via-indigo-500 to-sky-500",
		badge: "border-violet-400/35 bg-violet-400/10 text-violet-700 dark:text-violet-200",
		glow: "bg-violet-400/15",
	},
}

export function ComplianceDialogContent({
	code,
	title,
	description,
	tone = "standard",
	steps,
	children,
	footer,
	className,
}: {
	code: string
	title: string
	description: string
	tone?: ComplianceTone
	steps: readonly [string, string, string]
	children: ReactNode
	footer: ReactNode
	className?: string
}) {
	const styles = toneStyles[tone]

	return (
		<DialogContent
			data-testid="compliance-dialog-shell"
			className={cn(
				"border-border/80 grid max-h-[92vh] grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 shadow-2xl sm:max-w-4xl",
				className
			)}
		>
			<div className="relative overflow-hidden border-b px-6 py-5 pr-14 sm:px-7">
				<div className={cn("absolute inset-x-0 top-0 h-1 bg-gradient-to-r", styles.rail)} />
				<div
					className={cn(
						"pointer-events-none absolute -top-20 -right-14 size-52 rounded-full blur-3xl",
						styles.glow
					)}
				/>
				<DialogHeader className="relative gap-2 text-left">
					<div className="flex flex-wrap items-center gap-2">
						<Badge
							variant="outline"
							className={cn("font-mono text-[10px] tracking-[0.16em]", styles.badge)}
						>
							{code}
						</Badge>
						<span className="text-muted-foreground text-[10px] font-semibold tracking-[0.18em] uppercase">
							BIR compliance workspace
						</span>
					</div>
					<DialogTitle className="text-xl font-semibold tracking-tight sm:text-2xl">
						{title}
					</DialogTitle>
					<DialogDescription className="max-w-2xl text-sm leading-relaxed">
						{description}
					</DialogDescription>
				</DialogHeader>
			</div>

			<div
				data-testid="compliance-workflow-rail"
				className="bg-muted/35 border-b px-6 py-3.5 sm:px-7"
			>
				<div className="grid grid-cols-3 gap-2">
					{steps.map((step, index) => (
						<div key={step} className="relative flex min-w-0 items-center gap-2">
							{index > 0 ? <div className="bg-border absolute top-1/2 -left-2 h-px w-2" /> : null}
							<div
								className={cn(
									"grid size-6 shrink-0 place-items-center rounded-full bg-gradient-to-br text-[10px] font-bold text-white shadow-sm",
									styles.rail
								)}
							>
								{index + 1}
							</div>
							<span className="min-w-0 text-[11px] leading-tight font-medium sm:text-xs">
								{step}
							</span>
						</div>
					))}
				</div>
			</div>

			<div className="min-h-0 overflow-y-auto px-6 py-5 sm:px-7">{children}</div>

			<DialogFooter className="bg-muted/25 border-t px-6 py-4 sm:px-7">{footer}</DialogFooter>
		</DialogContent>
	)
}

export function ComplianceSection({
	title,
	description,
	children,
	className,
}: {
	title: string
	description?: string
	children: ReactNode
	className?: string
}) {
	return (
		<section
			className={cn("border-border/75 bg-card/70 rounded-xl border p-4 shadow-sm", className)}
		>
			<div className="mb-4 flex items-start gap-3">
				<div className="bg-primary/10 text-primary mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg text-xs font-bold">
					✓
				</div>
				<div>
					<h3 className="text-sm font-semibold">{title}</h3>
					{description ? (
						<p className="text-muted-foreground mt-0.5 text-xs leading-relaxed">{description}</p>
					) : null}
				</div>
			</div>
			{children}
		</section>
	)
}

export function ComplianceField({
	htmlFor,
	label,
	hint,
	required,
	children,
	className,
}: {
	htmlFor?: string
	label: string
	hint?: string
	required?: boolean
	children: ReactNode
	className?: string
}) {
	return (
		<div className={cn("space-y-2", className)}>
			<div className="flex items-center justify-between gap-3">
				<Label htmlFor={htmlFor} className="text-xs font-semibold">
					{label}
					{required ? <span className="ml-1 text-rose-500 dark:text-rose-400">*</span> : null}
				</Label>
				{hint ? <span className="text-muted-foreground text-[10px]">{hint}</span> : null}
			</div>
			{children}
		</div>
	)
}

export function ComplianceCallout({
	children,
	tone = "standard",
}: {
	children: ReactNode
	tone?: ComplianceTone
}) {
	const className =
		tone === "critical"
			? "border-rose-500/25 bg-rose-500/8 text-rose-700 dark:text-rose-200"
			: tone === "caution"
				? "border-amber-500/25 bg-amber-500/8 text-amber-800 dark:text-amber-100"
				: tone === "final"
					? "border-violet-500/25 bg-violet-500/8 text-violet-700 dark:text-violet-200"
					: "border-sky-500/25 bg-sky-500/8 text-sky-700 dark:text-sky-200"

	return (
		<div className={cn("rounded-xl border px-4 py-3 text-xs leading-relaxed", className)}>
			{children}
		</div>
	)
}

export function ComplianceError({ message }: { message: string | null }) {
	if (!message) return null
	return (
		<div
			aria-live="polite"
			className="mt-4 rounded-lg border border-rose-500/25 bg-rose-500/8 px-3 py-2 text-sm text-rose-600 dark:text-rose-400"
		>
			{message}
		</div>
	)
}
