"use client"

import { useState, type ReactNode } from "react"
import { MoreHorizontal } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@/core/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/core/components/ui/popover"

/** A click-open action list that preserves each button's existing behavior and permissions. */
export function RowActionsMenu({
	label = "Actions",
	children,
	disabled,
}: {
	label?: string
	children: ReactNode
	disabled?: boolean
}) {
	const [open, setOpen] = useState(false)

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				render={<Button type="button" variant="ghost" size="icon" />}
				aria-label={label}
				title="Actions"
				disabled={disabled}
				onClick={event => event.stopPropagation()}
			>
				<HugeiconsIcon icon={MoreHorizontal} className="size-4" aria-hidden="true" />
			</PopoverTrigger>
			<PopoverContent
				keepMounted
				align="end"
				aria-label={label}
				data-row-actions-menu=""
				className="max-h-(--available-height) w-56 max-w-[calc(100vw-2rem)] gap-1 overflow-y-auto [&_a]:m-0 [&_a]:min-h-8 [&_a]:w-full [&_a]:justify-start [&_a]:text-left [&_a]:whitespace-normal [&_button]:m-0 [&_button]:h-auto [&_button]:min-h-8 [&_button]:w-full [&_button]:justify-start [&_button]:text-left [&_button]:whitespace-normal [&>div]:flex [&>div]:flex-col [&>div]:gap-1"
				onClick={event => {
					event.stopPropagation()
					const target = event.target
					if (!(target instanceof Element)) return
					const action = target.closest("button, a[href]")
					if (!action || action.matches(':disabled, [aria-disabled="true"]')) return
					setOpen(false)
				}}
			>
				{children}
			</PopoverContent>
		</Popover>
	)
}
