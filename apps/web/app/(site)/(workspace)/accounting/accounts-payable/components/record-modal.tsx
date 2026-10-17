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
	preview,
}: {
	open: boolean
	onOpenChange: (v: boolean) => void
	title: string
	description: string
	saveLabel: string
	form: React.ReactNode
	onSave: () => void
	error?: string | null
	preview?: React.ReactNode
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className={`overflow-hidden p-0 ${preview ? "sm:max-w-5xl" : "sm:max-w-2xl"}`}>
				<div className={`flex ${preview ? "h-[88vh] flex-row" : "max-h-[88vh] flex-col p-6"}`}>
					{/* ── Form panel ── */}
					<div
						className={`flex min-h-0 flex-col ${preview ? "border-border w-115 shrink-0 overflow-y-auto border-r" : "flex-1 overflow-y-auto"}`}
					>
						<div className={`shrink-0 ${preview ? "border-border border-b px-6 pt-6 pb-4" : ""}`}>
							<DialogHeader>
								<DialogTitle>{title}</DialogTitle>
								<DialogDescription>{description}</DialogDescription>
							</DialogHeader>
						</div>
						<div className={`flex-1 ${preview ? "px-6 py-4" : "mt-4"}`}>{form}</div>
						{error && (
							<div className="mx-6 mb-2 flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
								<HugeiconsIcon icon={AlertCircle} className="size-4 shrink-0" />
								{error}
							</div>
						)}
						<div
							className={`mt-auto flex shrink-0 justify-end gap-2 ${preview ? "border-border border-t px-6 py-4" : "pt-4"}`}
						>
							<Button variant="outline" onClick={() => onOpenChange(false)}>
								Cancel
							</Button>
							<Button onClick={onSave}>{saveLabel}</Button>
						</div>
					</div>

					{/* ── Preview panel ── */}
					{preview && (
						<div className="bg-muted flex min-h-0 flex-1 flex-col overflow-hidden">
							<div className="border-border bg-background shrink-0 border-b px-6 pt-6 pb-4">
								<h3 className="dark:text-foreground text-base font-semibold text-gray-900">
									Document Preview
								</h3>
								<p className="text-muted-foreground mt-0.5 text-xs">
									Preview updates while you edit fields.
								</p>
							</div>
							<div className="min-h-0 flex-1 overflow-y-auto p-6">
								<div className="bg-background dark:border-border rounded-lg border border-gray-200 shadow-sm">
									{preview}
								</div>
							</div>
						</div>
					)}
				</div>
			</DialogContent>
		</Dialog>
	)
}
