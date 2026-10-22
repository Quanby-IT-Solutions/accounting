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

interface ViewModalProps<TData> {
	title: string
	description?: string
	data: TData | null
	open: boolean
	onOpenChange: (open: boolean) => void
	children: React.ReactNode
}

export function ViewModal<TData>({
	title,
	description,
	data,
	open,
	onOpenChange,
	children,
}: ViewModalProps<TData>) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden p-0 sm:max-w-[600px]">
				<DialogHeader className="shrink-0 px-4 pt-4 pr-10 sm:px-6 sm:pt-6 sm:pr-12">
					<DialogTitle>{title}</DialogTitle>
					{description && <DialogDescription>{description}</DialogDescription>}
				</DialogHeader>
				<div className="grid min-h-0 min-w-0 flex-1 gap-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
					{children}
				</div>
				<DialogFooter className="m-0 shrink-0 px-4 py-4 sm:px-6">
					<Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
						Close
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}
