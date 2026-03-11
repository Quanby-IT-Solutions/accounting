import type { ReactNode } from "react"

import { Button } from "@/core/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/core/components/ui/dialog"

type CreateRecordModalProps = {
	open: boolean
	onOpenChange: (open: boolean) => void
	title: string
	description: string
	createLabel: string
	form: ReactNode
	preview: ReactNode
	onCreate: () => void
	onSaveDraft?: () => void
	onReset?: () => void
	error?: string | null
}

export function CreateRecordModal({
	open,
	onOpenChange,
	title,
	description,
	createLabel,
	form,
	preview,
	onCreate,
	onSaveDraft,
	onReset,
	error,
}: CreateRecordModalProps) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="psms-create-modal flex h-[min(94vh,980px)] w-[min(1520px,calc(100vw-2rem))] !max-w-none flex-col overflow-hidden rounded-2xl border-border/80 p-0 shadow-[0_32px_64px_-36px_rgba(20,26,78,0.5)] sm:!max-w-none">
				<DialogHeader className="bg-gradient-to-r from-white via-white to-muted/30 px-6 pb-3 pt-6">
					<DialogTitle>{title}</DialogTitle>
					<DialogDescription>{description}</DialogDescription>
				</DialogHeader>
				<div className="min-h-0 flex-1 overflow-hidden border-t">
					<div className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-2">
						<div className="psms-create-form-pane min-h-0 overflow-y-auto p-6 pb-20 md:p-7 md:pb-24">
							{form}
							{error && <p className="mt-3 text-sm text-rose-600">{error}</p>}
							<div className="mt-5 flex flex-wrap gap-2">
								{onReset && (
									<Button type="button" variant="outline" onClick={onReset}>
										Reset
									</Button>
								)}
								{onSaveDraft && (
									<Button type="button" variant="secondary" onClick={onSaveDraft} className="shadow-sm">
										Save as Draft
									</Button>
								)}
								<Button type="button" onClick={onCreate} className="shadow-sm">
									{createLabel}
								</Button>
							</div>
						</div>

						<div className="psms-create-preview-pane min-h-0 overflow-y-auto border-l bg-muted/35 p-6 pb-20 md:p-7 md:pb-24">
							<div className="mb-3">
								<h3 className="text-lg font-semibold">Document Preview</h3>
								<p className="text-xs text-muted-foreground">Preview updates while you edit fields.</p>
							</div>
							{preview}
						</div>
					</div>
				</div>
			</DialogContent>
		</Dialog>
	)
}
