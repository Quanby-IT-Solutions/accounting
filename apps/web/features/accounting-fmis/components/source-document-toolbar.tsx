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
	children,
}: {
	id: string
	search: string
	onSearchChange: (value: string) => void
	placeholder: string
	countLabel?: string
	onReset?: () => void
	filterGridClassName?: string
	children?: ReactNode
}) {
	return (
		<div className="space-y-3">
			{countLabel || onReset ? (
				<div className="flex flex-wrap items-center justify-between gap-2">
					<p className="text-muted-foreground text-xs">{countLabel}</p>
					{onReset ? (
						<Button type="button" variant="ghost" size="sm" onClick={onReset}>
							Clear filters
						</Button>
					) : null}
				</div>
			) : null}
			<div
				className={cn(
					"grid gap-3",
					children && "sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_180px_170px_170px]",
					filterGridClassName
				)}
			>
				<div className="min-w-0 space-y-1.5">
					<label htmlFor={id} className="text-muted-foreground text-xs font-medium">
						Search
					</label>
					<div className="relative">
						<HugeiconsIcon
							icon={SearchIcon}
							className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
						/>
						<Input
							id={id}
							className="h-9 pl-8"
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
