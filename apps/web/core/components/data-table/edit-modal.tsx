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
			<DialogContent className="flex max-h-[92vh] w-[min(980px,calc(100vw-2rem))] !max-w-none flex-col overflow-hidden p-0 sm:!max-w-none">
				<DialogHeader className="px-6 pt-6 pb-2">
					<DialogTitle>{title}</DialogTitle>
					{description && <DialogDescription>{description}</DialogDescription>}
				</DialogHeader>
				<div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
					<div className="grid gap-4">{children}</div>
				</div>
				<div className="bg-background flex justify-end gap-2 border-t px-6 py-4">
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
