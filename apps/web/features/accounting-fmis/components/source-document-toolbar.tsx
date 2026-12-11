import type { ReactNode } from "react"
import { SearchIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { cn } from "@/core/lib/utils"

export function SourceDocumentToolbar({
	id,
	search,
	onSearchChange,
	placeholder,
	countLabel,
	onReset,
	filterGridClassName,
	compact = false,
	children,
}: {
	id: string
	search: string
	onSearchChange: (value: string) => void
	placeholder: string
	countLabel?: string
	onReset?: () => void
	filterGridClassName?: string
	compact?: boolean
	children?: ReactNode
}) {
	return (
		<div className={compact ? undefined : "space-y-3"}>
			{countLabel || onReset ? (
				<div
					className={
						compact && !onReset ? "sr-only" : "flex flex-wrap items-center justify-between gap-2"
					}
				>
					<p className={compact ? "sr-only" : "text-muted-foreground text-xs"}>{countLabel}</p>
					{onReset ? (
						<Button type="button" variant="ghost" size="sm" onClick={onReset}>
							Clear filters
						</Button>
					) : null}
				</div>
			) : null}
			<div
				className={cn(
					compact ? "flex flex-wrap items-center gap-2" : "grid gap-3",
					!compact && children && "sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_180px_170px_170px]",
					filterGridClassName
				)}
			>
				<div className={compact ? "min-w-32 flex-1" : "min-w-0 space-y-1.5"}>
					<label
						htmlFor={id}
						className={compact ? "sr-only" : "text-muted-foreground text-xs font-medium"}
					>
						Search
					</label>
					<div className="relative">
						<HugeiconsIcon
							icon={SearchIcon}
							className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
						/>
						<Input
							id={id}
							className={compact ? "h-9 rounded-md pl-8" : "h-9 pl-8"}
							value={search}
							onChange={event => onSearchChange(event.target.value)}
							placeholder={placeholder}
						/>
					</div>
				</div>
				{children}
			</div>
		</div>
	)
}
