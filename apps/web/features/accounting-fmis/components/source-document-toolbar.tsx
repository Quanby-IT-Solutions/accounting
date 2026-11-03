import type { ReactNode } from "react"
import { SearchIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@/core/components/ui/button"
import { Card, CardContent } from "@/core/components/ui/card"
import { Input } from "@/core/components/ui/input"
import { cn } from "@/core/lib/utils"

export function SourceDocumentToolbar({
	id,
	search,
	onSearchChange,
	placeholder,
	countLabel,
	onReset,
	children,
}: {
	id: string
	search: string
	onSearchChange: (value: string) => void
	placeholder: string
	countLabel?: string
	onReset?: () => void
	children?: ReactNode
}) {
	return (
		<Card className="gap-0 py-0">
			<CardContent className="space-y-4 py-4">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
						<h2 className="text-sm font-semibold">Filter records</h2>
						{countLabel ? <p className="text-muted-foreground text-xs">{countLabel}</p> : null}
					</div>
					{onReset ? (
						<Button type="button" variant="ghost" size="sm" onClick={onReset}>
							Clear filters
						</Button>
					) : null}
				</div>
				<div
					className={cn(
						"grid gap-3",
						children && "sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_180px_170px_170px]"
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
			</CardContent>
		</Card>
	)
}
