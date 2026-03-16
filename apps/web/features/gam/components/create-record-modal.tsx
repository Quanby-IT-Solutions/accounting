import type { ReactNode } from "react"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"

type CreateRecordModalProps = {
	open: boolean
	onOpenChange: (open: boolean) => void
	title: string
	description: string
	createLabel: string
	form: ReactNode
	preview: ReactNode
	onCreate: () => void | Promise<void>
	onSaveDraft?: () => void | Promise<void>
	onReset?: () => void
	onExportPdf?: () => void
	onExportXlsx?: () => void
	error?: string | null
	viewMode?: boolean
	showActions?: boolean
	actionReason?: string
	onActionReasonChange?: (value: string) => void
	onApprove?: () => void | Promise<void>
	onClose?: () => void | Promise<void>
	onReturn?: () => void | Promise<void>
	onCancel?: () => void | Promise<void>
	actionError?: string | null
	isLoading?: boolean
	disabled?: boolean
	loading?: boolean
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
	onExportPdf,
	onExportXlsx,
	error,
	viewMode,
	showActions,
	actionReason,
	onActionReasonChange,
	onApprove,
	onClose,
	onReturn,
	onCancel,
	actionError,
	isLoading,
	disabled,
	loading,
}: CreateRecordModalProps) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="psms-create-modal border-border/80 w-[min(1520px,calc(100vw-2rem))]-fit flex h-[min(94vh,980px)] w-[95vw] !max-w-none flex-col overflow-hidden rounded-2xl p-0 shadow-[0_32px_64px_-36px_rgba(20,26,78,0.5)] sm:!max-w-none">
				<DialogHeader className="to-muted/30 from-background via-background bg-gradient-to-r px-6 pt-6 pb-3">
					<DialogTitle>{title}</DialogTitle>
					<DialogDescription>{description}</DialogDescription>
				</DialogHeader>
				<div className="min-h-0 flex-1 overflow-hidden border-t">
					{viewMode ? (
						<div className="flex h-full min-h-0 flex-col">
							<div className="min-h-0 flex-1 overflow-y-auto bg-slate-50/50 p-4 md:p-6">
								<div className="mx-auto max-w-4xl rounded-xl border bg-white shadow-sm">
									<div className="border-b px-6 py-4">
										<h3 className="text-lg font-semibold text-slate-800">Document Details</h3>
										<p className="text-sm text-slate-500">
											Review document information and take action
										</p>
									</div>
									<div className="p-6">{preview}</div>
								</div>
							</div>
							<div className="space-y-4 border-t bg-white p-4 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.1)]">
								{showActions && (
									<div className="mx-auto max-w-2xl">
										<p className="mb-2 text-center text-sm font-medium text-slate-600">Actions</p>
										<div className="flex flex-wrap justify-center gap-2">
											{onExportPdf && (
												<Button
													variant="outline"
													size="sm"
													onClick={onExportPdf}
													className="border-slate-300 text-slate-700 hover:bg-slate-50"
												>
													Export PDF
												</Button>
											)}
											{onExportXlsx && (
												<Button
													variant="outline"
													size="sm"
													onClick={onExportXlsx}
													className="border-slate-300 text-slate-700 hover:bg-slate-50"
												>
													Export XLSX
												</Button>
											)}
											{onApprove && (
												<Button
													type="button"
													size="sm"
													onClick={onApprove}
													className="bg-emerald-600 px-6 text-white hover:bg-emerald-700"
												>
													Approve
												</Button>
											)}
											{onClose && (
												<Button
													type="button"
													size="sm"
													onClick={onClose}
													className="bg-violet-600 px-6 text-white hover:bg-violet-700"
												>
													Close
												</Button>
											)}
											{onReturn && (
												<Button
													type="button"
													size="sm"
													onClick={onReturn}
													className="bg-amber-500 px-6 text-white hover:bg-amber-600"
												>
													Return
												</Button>
											)}
											{onCancel && (
												<Button
													type="button"
													size="sm"
													onClick={onCancel}
													className="bg-rose-600 px-6 text-white hover:bg-rose-700"
												>
													Cancel
												</Button>
											)}
										</div>
										{(onReturn || onCancel) && (
											<div className="mt-3">
												<input
													type="text"
													value={actionReason ?? ""}
													onChange={e => onActionReasonChange?.(e.target.value)}
													placeholder="Enter reason for return/cancel..."
													className="w-full rounded-md border border-slate-300 px-4 py-2.5 text-sm focus:border-slate-400 focus:outline-none"
												/>
												{actionError && (
													<p className="mt-1.5 text-center text-xs text-rose-600">{actionError}</p>
												)}
											</div>
										)}
									</div>
								)}
								<div className="flex justify-center border-t pt-4">
									<Button
										type="button"
										variant="outline"
										onClick={onCreate}
										className="px-8 shadow-sm"
										disabled={disabled || isLoading}
									>
										{isLoading ? (
											<div className="flex items-center gap-2">
												<span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-600" />
												<span>Processing...</span>
											</div>
										) : (
											createLabel
										)}
									</Button>
								</div>
							</div>
						</div>
					) : (
						<div className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-2">
							<div className="psms-create-form-pane min-h-0 overflow-y-auto p-6 pb-20 md:p-7 md:pb-24">
								{form}
								{error && <p className="mt-3 text-sm text-rose-600">{error}</p>}
								<div className="mt-5 flex flex-wrap gap-2">
									{onReset && (
										<Button
											type="button"
											variant="outline"
											onClick={onReset}
											disabled={disabled || isLoading || loading}
										>
											Reset
										</Button>
									)}
									{onSaveDraft && (
										<Button
											type="button"
											variant="secondary"
											onClick={onSaveDraft}
											className="shadow-sm"
											disabled={disabled || isLoading || loading}
										>
											{isLoading ? "Saving..." : "Save as Draft"}
										</Button>
									)}
									<Button
										type="button"
										onClick={onCreate}
										className="shadow-sm"
										disabled={disabled || isLoading}
									>
										{isLoading ? (
											<div className="flex items-center gap-2">
												<span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
												<span>Processing...</span>
											</div>
										) : (
											createLabel
										)}
									</Button>
								</div>
							</div>

							<div className="psms-create-preview-pane bg-muted/35 min-h-0 overflow-y-auto border-l p-6 pb-20 md:p-7 md:pb-24">
								<div className="mb-3">
									<h3 className="text-lg font-semibold">Document Preview</h3>
									<p className="text-muted-foreground text-xs">
										Preview updates while you edit fields.
									</p>
								</div>
								{preview}
							</div>
						</div>
					)}
				</div>
			</DialogContent>
		</Dialog>
	)
}
