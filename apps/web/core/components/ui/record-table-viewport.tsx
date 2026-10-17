import type { ComponentProps } from "react"

import { cn } from "@/core/lib/utils"

/** A stable ten-row workspace for record lists; printed documents use natural sizing. */
export function RecordTableViewport({
	children,
	className,
	label = "Records table",
	...props
}: ComponentProps<"div"> & { label?: string }) {
	return (
		<div
			role="region"
			aria-label={label}
			tabIndex={0}
			data-record-table-viewport=""
			className={cn("relative w-full max-w-full min-w-0 overflow-auto", className)}
			{...props}
		>
			{children}
		</div>
	)
}
