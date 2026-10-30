import type { ComponentProps } from "react"

import { cn } from "@/core/lib/utils"

import styles from "./record-table-viewport.module.css"

/** A stable ten-row workspace for record lists; printed documents use natural sizing. */
export function RecordTableViewport({
	children,
	className,
	label = "Records table",
	sizing = "records",
	stackOnSmallScreens = false,
	...props
}: ComponentProps<"div"> & {
	label?: string
	sizing?: "records" | "natural"
	stackOnSmallScreens?: boolean
}) {
	return (
		<div
			role="region"
			aria-label={label}
			tabIndex={0}
			data-record-table-viewport=""
			className={cn(
				"relative w-full max-w-full min-w-0 overflow-auto",
				sizing === "natural" && styles.natural,
				stackOnSmallScreens && styles.responsive,
				className
			)}
			{...props}
		>
			{children}
		</div>
	)
}
