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
			<div role="tablist" aria-orientation="horizontal" className="flex min-w-max items-center gap-2">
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
									"inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm transition-colors",
									"disabled:cursor-not-allowed disabled:opacity-60",
									isActive
										? "border-primary bg-primary/10 text-primary"
										: "border-border bg-background text-muted-foreground hover:text-foreground"
								)}
							>
								<span
									className={cn(
										"inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold",
										isComplete
											? "bg-emerald-100 text-emerald-700"
											: isActive
												? "bg-primary text-primary-foreground"
												: "bg-muted text-muted-foreground"
									)}
								>
									{isComplete ? "✓" : index + 1}
								</span>
								<span className="font-medium whitespace-nowrap">{item.label}</span>
								{typeof item.count === "number" ? (
									<span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
										{item.count}
									</span>
								) : null}
								{item.hint ? (
									<span className="hidden text-xs text-muted-foreground md:inline">{item.hint}</span>
								) : null}
							</button>

							{index < items.length - 1 ? (
								<div
									className={cn(
										"h-px min-w-6 flex-1 rounded-full bg-border",
										isComplete ? "bg-emerald-300" : undefined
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
