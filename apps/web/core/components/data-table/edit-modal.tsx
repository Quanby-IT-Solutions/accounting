"use client"

import * as React from "react"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"

interface EditModalProps<TData> {
	title: string
	description?: string
	data: TData | null
	open: boolean
	onOpenChange: (open: boolean) => void
	children: React.ReactNode
	onSubmit?: () => void
	submitLabel?: string
	isLoading?: boolean
}

export function EditModal<TData>({
	title,
	description,
	data,
	open,
	onOpenChange,
	children,
	onSubmit,
	submitLabel = "Save Changes",
	isLoading = false,
}: EditModalProps<TData>) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[min(980px,calc(100vw-2rem))] !max-w-none flex-col overflow-hidden p-0 sm:!max-w-none">
				<DialogHeader className="shrink-0 px-4 pt-4 pr-10 pb-2 sm:px-6 sm:pt-6 sm:pr-12">
					<DialogTitle>{title}</DialogTitle>
					{description && <DialogDescription>{description}</DialogDescription>}
				</DialogHeader>
				<div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
					<div className="grid min-w-0 gap-4">{children}</div>
				</div>
				<div className="bg-background flex shrink-0 flex-col-reverse gap-2 border-t px-4 py-4 sm:flex-row sm:justify-end sm:px-6 [&>button]:w-full sm:[&>button]:w-auto">
					<Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
						Cancel
					</Button>
					<Button type="submit" onClick={onSubmit} disabled={isLoading}>
						{isLoading ? "Saving..." : submitLabel}
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	)
}
