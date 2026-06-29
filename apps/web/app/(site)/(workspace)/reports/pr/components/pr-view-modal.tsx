"use client"

import { useRef } from "react"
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

import { PrDocumentPreview } from "./pr-document-preview"
import type { PrRecord } from "./purchase-request-types"

interface PrViewModalProps {
	record: PrRecord | null
	open: boolean
	onOpenChange: (open: boolean) => void
}

export function PrViewModal({ record, open, onOpenChange }: PrViewModalProps) {
	const printRef = useRef<HTMLDivElement>(null)

	async function handleDownload() {
		if (!printRef.current || !record) return
		const canvas = await html2canvas(printRef.current, { scale: 2 })
		const imgData = canvas.toDataURL("image/png")
		const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })
		const pageWidth = pdf.internal.pageSize.getWidth()
		const pageHeight = (canvas.height * pageWidth) / canvas.width
		pdf.addImage(imgData, "PNG", 0, 0, pageWidth, pageHeight)
		pdf.save(`${record.prNo}.pdf`)
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="flex max-h-[92vh] w-[min(1100px,calc(100vw-2rem))] !max-w-none flex-col overflow-hidden p-0 sm:!max-w-none">
				<DialogHeader className="px-6 pb-2 pt-6">
					<DialogTitle>Purchase Request Details</DialogTitle>
					<DialogDescription>Read-only view of the selected Purchase Request.</DialogDescription>
				</DialogHeader>
				<div className="min-h-0 flex-1 overflow-y-auto px-6 pb-4">
					<div className="flex justify-end pb-3">
						<Button variant="outline" size="sm" onClick={handleDownload} disabled={!record}>
							Download PDF
						</Button>
					</div>
					<div ref={printRef} className="bg-background p-4">
						{record ? (
							<PrDocumentPreview record={record} />
						) : (
							<p className="text-muted-foreground text-sm">Select a record to view.</p>
						)}
					</div>
				</div>
				<div className="bg-background flex justify-end border-t px-6 py-4">
					<Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
						Close
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	)
}
