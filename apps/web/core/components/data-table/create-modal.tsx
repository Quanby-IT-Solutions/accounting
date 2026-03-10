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
			<DialogTrigger className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 bg-primary text-primary-foreground shadow hover:bg-primary/90 h-9 px-4 py-2">
				<HugeiconsIcon icon={Plus} className="mr-2 h-4 w-4" />
				{triggerLabel}
			</DialogTrigger>
			<DialogContent className="flex max-h-[92vh] w-[min(980px,calc(100vw-2rem))] !max-w-none sm:!max-w-none flex-col overflow-hidden p-0">
				<DialogHeader className="px-6 pt-6 pb-2">
					<DialogTitle>{title}</DialogTitle>
					{description && <DialogDescription>{description}</DialogDescription>}
				</DialogHeader>
				<div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
					<div className="grid gap-4">{children}</div>
				</div>
				<DialogFooter className="mt-0">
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
