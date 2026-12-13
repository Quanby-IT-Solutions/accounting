import type { ComponentProps } from "react"

import { cn } from "@/core/lib/utils"

import styles from "./record-table-viewport.module.css"

/** A stable ten-row workspace for record lists; printed documents use natural sizing. */
export function RecordTableViewport({
	children,
	className,
	label = "Records table",
	sizing = "records",
	appearance = "default",
	stackOnSmallScreens = false,
	...props
}: ComponentProps<"div"> & {
	label?: string
	sizing?: "records" | "natural"
	appearance?: "default" | "source-document"
	stackOnSmallScreens?: boolean
}) {
	return (
		<div
			role="region"
			aria-label={label}
			tabIndex={0}
			data-record-table-viewport=""
			data-record-table-appearance={appearance === "source-document" ? appearance : undefined}
			className={cn(
				"relative w-full max-w-full min-w-0 overflow-auto",
				sizing === "natural" && styles.natural,
				appearance === "source-document" && `rounded-lg border shadow-xs ${styles.sourceDocument}`,
				stackOnSmallScreens && styles.responsive,
				className
			)}
			{...props}
		>
			{children}
		</div>
	)
}
