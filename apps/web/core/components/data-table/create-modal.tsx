"use client"

import * as React from "react"
import { Plus } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/core/components/ui/dialog"

interface CreateModalProps {
	title: string
	description?: string
	triggerLabel?: string
	children: React.ReactNode
	onSubmit?: () => void
	submitLabel?: string
	isLoading?: boolean
	open?: boolean
	onOpenChange?: (open: boolean) => void
}

export function CreateModal({
	title,
	description,
	triggerLabel = "Create New",
	children,
	onSubmit,
	submitLabel = "Create",
	isLoading = false,
	open,
	onOpenChange,
}: CreateModalProps) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogTrigger className="focus-visible:ring-ring bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-9 items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium whitespace-nowrap shadow transition-colors focus-visible:ring-1 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0">
				<HugeiconsIcon icon={Plus} className="mr-2 h-4 w-4" />
				{triggerLabel}
			</DialogTrigger>
			<DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[min(980px,calc(100vw-2rem))] !max-w-none flex-col overflow-hidden p-0 sm:!max-w-none">
				<DialogHeader className="shrink-0 px-4 pt-4 pr-10 pb-2 sm:px-6 sm:pt-6 sm:pr-12">
					<DialogTitle>{title}</DialogTitle>
					{description && <DialogDescription>{description}</DialogDescription>}
				</DialogHeader>
				<div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
					<div className="grid min-w-0 gap-4">{children}</div>
				</div>
				<DialogFooter className="m-0 shrink-0 px-4 py-4 sm:px-6 [&>button]:w-full sm:[&>button]:w-auto">
					<Button type="button" variant="outline" onClick={() => onOpenChange?.(false)}>
						Cancel
					</Button>
					<Button type="submit" onClick={onSubmit} disabled={isLoading}>
						{isLoading ? "Creating..." : submitLabel}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}
