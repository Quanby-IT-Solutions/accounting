"use client"

import { Fragment } from "react"

import { cn } from "@/core/lib/utils"

export type StepperTabItem = {
	value: string
	label: string
	count?: number
	hint?: string
	disabled?: boolean
}

type StepperTabsProps = {
	items: StepperTabItem[]
	value: string
	onValueChange: (value: string) => void
	className?: string
}

export function StepperTabs({ items, value, onValueChange, className }: StepperTabsProps) {
	const activeIndex = Math.max(
		0,
		items.findIndex(item => item.value === value)
	)

	return (
		<div className={cn("w-full overflow-x-auto", className)}>
			<div
				role="tablist"
				aria-orientation="horizontal"
				className="border-border/70 bg-linear-to-r from-muted/35 via-background to-muted/25 relative flex min-w-max items-center gap-2 rounded-xl border p-2"
			>
				{items.map((item, index) => {
					const isActive = item.value === value
					const isComplete = index < activeIndex
					return (
						<Fragment key={item.value}>
							<button
								type="button"
								role="tab"
								aria-selected={isActive}
								disabled={item.disabled}
								onClick={() => onValueChange(item.value)}
								className={cn(
									"group inline-flex items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-all duration-200",
									"focus-visible:ring-primary/35 focus-visible:outline-none focus-visible:ring-2",
									"disabled:cursor-not-allowed disabled:opacity-60",
									isActive
										? "border-primary/40 bg-primary/12 text-primary shadow-primary/10 shadow-sm"
										: "border-border/70 bg-background/80 text-muted-foreground hover:border-border hover:bg-background hover:text-foreground hover:-translate-y-0.5"
								)}
							>
								<span
									className={cn(
										"h-5.5 w-5.5 inline-flex items-center justify-center rounded-full text-[11px] font-semibold transition-colors",
										isComplete
											? "bg-emerald-100 text-emerald-700"
											: isActive
												? "bg-primary text-primary-foreground"
												: "bg-muted text-muted-foreground group-hover:bg-muted/80"
									)}
								>
									{isComplete ? "✓" : index + 1}
								</span>
								<span className="whitespace-nowrap font-medium">{item.label}</span>
								{typeof item.count === "number" ? (
									<span
										className={cn(
											"rounded-full px-2 py-0.5 text-[11px] font-semibold transition-colors",
											isActive
												? "bg-primary/15 text-primary"
												: "bg-muted text-muted-foreground group-hover:bg-muted/80"
										)}
									>
										{item.count}
									</span>
								) : null}
								{item.hint ? (
									<span className="text-muted-foreground/90 hidden text-xs md:inline">
										{item.hint}
									</span>
								) : null}
							</button>

							{index < items.length - 1 ? (
								<div
									className={cn(
										"bg-border/70 h-px min-w-7 flex-1 rounded-full transition-colors",
										isComplete ? "bg-emerald-300/80" : undefined
									)}
								/>
							) : null}
						</Fragment>
					)
				})}
			</div>
		</div>
	)
}
