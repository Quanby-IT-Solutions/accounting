import { useRef, type ReactNode } from "react"
import html2canvas from "html2canvas"
import jsPDF from "jspdf"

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
	const previewRef = useRef<HTMLDivElement>(null)

	const handleExportPdf = onExportPdf
		? async () => onExportPdf()
		: async () => {
				if (!previewRef.current) return
				const canvas = await html2canvas(previewRef.current, { scale: 2, useCORS: true })
				const imgData = canvas.toDataURL("image/png")
				const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })
				const pageWidth = pdf.internal.pageSize.getWidth()
				const pageHeight = (canvas.height * pageWidth) / canvas.width
				pdf.addImage(imgData, "PNG", 0, 0, pageWidth, pageHeight)
				pdf.save("document-preview.pdf")
			}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="psms-create-modal border-border/80 flex h-[min(calc(100dvh-2rem),980px)] min-h-0 w-[min(1520px,calc(100vw-2rem))] !max-w-none flex-col overflow-hidden rounded-2xl p-0 shadow-[0_32px_64px_-36px_rgba(20,26,78,0.5)] sm:!max-w-none">
				<DialogHeader className="to-muted/30 from-background via-background shrink-0 bg-gradient-to-r px-4 pt-4 pr-10 pb-3 sm:px-6 sm:pt-6 sm:pr-12">
					<DialogTitle>{title}</DialogTitle>
					<DialogDescription>{description}</DialogDescription>
				</DialogHeader>
				<div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain border-t lg:overflow-hidden">
					{viewMode ? (
						<div className="flex h-full min-h-0 flex-col">
							<div className="bg-muted/50 min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
								<div className="bg-background mx-auto w-full rounded-xl border shadow-sm">
									<div className="border-b px-6 py-4">
										<h3 className="dark:text-foreground text-lg font-semibold text-slate-800">
											Document Details
										</h3>
										<p className="text-sm text-slate-500 dark:text-slate-400">
											Review document information.
										</p>
									</div>
									<div ref={previewRef} className="p-6">
										{preview}
									</div>
								</div>
							</div>
							<div className="bg-background space-y-4 border-t p-4 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.1)]">
								<div className="flex flex-wrap items-center justify-center gap-2 border-t pt-4">
									<Button
										type="button"
										variant="outline"
										onClick={handleExportPdf}
										disabled={disabled || isLoading}
									>
										Download PDF
									</Button>
									{onExportXlsx ? (
										<Button
											type="button"
											variant="outline"
											onClick={onExportXlsx}
											disabled={disabled || isLoading}
										>
											Download XLSX
										</Button>
									) : null}
									<Button
										type="button"
										variant="outline"
										onClick={onCreate}
										className="px-8 shadow-sm"
										disabled={disabled || isLoading}
									>
										{isLoading ? (
											<div className="flex items-center gap-2">
												<span className="dark:border-border h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-600" />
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
						<div className="grid min-h-0 min-w-0 grid-cols-1 lg:h-full lg:grid-cols-2">
							<div className="psms-create-form-pane min-h-0 min-w-0 p-4 sm:p-6 lg:overflow-y-auto lg:p-7">
								{form}
								{error && <p className="mt-3 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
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

							<div className="psms-create-preview-pane bg-muted/35 min-h-0 min-w-0 overflow-x-auto border-t p-4 sm:p-6 lg:overflow-y-auto lg:border-t-0 lg:border-l lg:p-7">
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
