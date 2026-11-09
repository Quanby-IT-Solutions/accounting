"use client"

import type { ReactNode } from "react"
import { MoreHorizontal } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger,
} from "@/core/components/ui/dropdown-menu"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/components/ui/tooltip"

export function BirFormRowActions({
	formNumber,
	disabled,
	children,
}: {
	formNumber: string
	disabled?: boolean
	children: ReactNode
}) {
	return (
		<DropdownMenu>
			<Tooltip>
				<TooltipTrigger
					render={
						<DropdownMenuTrigger
							disabled={disabled}
							aria-label={`Actions for ${formNumber}`}
							className="focus-visible:ring-ring hover:bg-accent hover:text-foreground data-[state=open]:bg-muted relative inline-flex h-8 w-8 items-center justify-center gap-2 rounded-md p-0 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-1 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0"
						/>
					}
				>
					<HugeiconsIcon icon={MoreHorizontal} className="h-4 w-4" />
				</TooltipTrigger>
				<TooltipContent>Actions</TooltipContent>
			</Tooltip>
			<DropdownMenuContent align="end">{children}</DropdownMenuContent>
		</DropdownMenu>
	)
}
