"use client"

import { AlertCircle } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"

export function RecordModal({
	open,
	onOpenChange,
	title,
	description,
	saveLabel,
	form,
	onSave,
	error,
}: {
	open: boolean
	onOpenChange: (value: boolean) => void
	title: string
	description: string
	saveLabel: string
	form: React.ReactNode
	onSave: () => void
	error?: string | null
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-h-[88vh] overflow-hidden p-0 sm:max-w-2xl">
				<div className="flex max-h-[88vh] flex-col p-6">
					<div className="shrink-0">
						<DialogHeader>
							<DialogTitle>{title}</DialogTitle>
							<DialogDescription>{description}</DialogDescription>
						</DialogHeader>
					</div>
					<div className="mt-4 flex-1 overflow-y-auto">{form}</div>
					{error ? (
						<div className="mt-4 flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
							<HugeiconsIcon icon={AlertCircle} className="size-4 shrink-0" />
							{error}
						</div>
					) : null}
					<div className="mt-4 flex shrink-0 justify-end gap-2">
						<Button variant="outline" onClick={() => onOpenChange(false)}>
							Cancel
						</Button>
						<Button onClick={onSave}>{saveLabel}</Button>
					</div>
				</div>
			</DialogContent>
		</Dialog>
	)
}
