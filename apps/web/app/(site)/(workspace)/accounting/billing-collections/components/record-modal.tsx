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
			<DialogContent
				className={`flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col gap-0 overflow-hidden p-0 ${preview ? "sm:max-w-5xl" : "sm:max-w-2xl"}`}
			>
				<DialogHeader className="shrink-0 border-b px-4 py-4 pr-10 sm:px-6 sm:py-5 sm:pr-12">
					<DialogTitle>{title}</DialogTitle>
					<DialogDescription>{description}</DialogDescription>
				</DialogHeader>
				<div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain">
					<div
						className={`grid min-w-0 ${preview ? "lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]" : ""}`}
					>
						<div className="min-w-0 px-4 py-4 sm:px-6">
							{form}
							{error && (
								<div className="mt-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
									<HugeiconsIcon icon={AlertCircle} className="mt-0.5 size-4 shrink-0" />
									<span className="min-w-0 wrap-anywhere">{error}</span>
								</div>
							)}
						</div>
						{preview && (
							<section
								className="bg-muted border-border min-w-0 border-t lg:border-t-0 lg:border-l"
								aria-label="Document preview"
							>
								<div className="px-4 py-4 sm:px-6">
									<h3 className="text-foreground text-base font-semibold">Document Preview</h3>
									<p className="text-muted-foreground mt-0.5 text-xs">
										Preview updates while you edit fields.
									</p>
								</div>
								<div
									className="min-w-0 overflow-x-auto px-4 pb-4 sm:px-6"
									tabIndex={0}
									aria-label="Scrollable document preview"
								>
									<div className="bg-background border-border min-w-[28rem] rounded-lg border shadow-sm">
										{preview}
									</div>
								</div>
							</section>
						)}
					</div>
				</div>
				<div className="bg-background border-border flex shrink-0 flex-col-reverse gap-2 border-t px-4 py-4 sm:flex-row sm:justify-end sm:px-6">
					<Button variant="outline" onClick={() => onOpenChange(false)}>
						Cancel
					</Button>
					<Button onClick={onSave}>{saveLabel}</Button>
				</div>
			</DialogContent>
		</Dialog>
	)
}
