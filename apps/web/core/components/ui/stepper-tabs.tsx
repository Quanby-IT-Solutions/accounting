"use client"

import { cn } from "@/core/lib/utils"

import motionStyles from "./control-motion.module.css"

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
	return (
		<div className={cn("w-full overflow-x-auto", className)}>
			<div
				role="tablist"
				aria-orientation="horizontal"
				className="border-border/70 bg-muted/25 flex min-w-max items-center gap-1 rounded-md border p-1"
			>
				{items.map((item, index) => {
					const isActive = item.value === value
					return (
						<button
							key={item.value}
							type="button"
							role="tab"
							aria-selected={isActive}
							disabled={item.disabled}
							onClick={() => onValueChange(item.value)}
							className={cn(
								"inline-flex h-8 items-center gap-2 rounded-sm px-3 text-sm font-medium",
								motionStyles.control,
								"focus-visible:ring-primary/35 focus-visible:ring-2 focus-visible:outline-none",
								"disabled:cursor-not-allowed disabled:opacity-50",
								isActive
									? "bg-background text-foreground shadow-xs"
									: "text-muted-foreground hover:bg-background/70 hover:text-foreground"
							)}
						>
							<span className="whitespace-nowrap">{item.label}</span>
							{typeof item.count === "number" ? (
								<span
									className={cn(
										"rounded-full px-1.5 py-0.5 text-[11px] leading-none",
										isActive ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
									)}
								>
									{item.count}
								</span>
							) : null}
						</button>
					)
				})}
			</div>
		</div>
	)
}
