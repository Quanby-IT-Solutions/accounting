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

import type { RisRecord } from "../types"
import { RisDocumentPreview } from "./ris-document-preview"

interface RisViewModalProps {
	record: RisRecord | null
	open: boolean
	onOpenChange: (open: boolean) => void
}

export function RisViewModal({ record, open, onOpenChange }: RisViewModalProps) {
	const printRef = useRef<HTMLDivElement>(null)

	async function handleDownload() {
		if (!printRef.current || !record) return
		const canvas = await html2canvas(printRef.current, { scale: 2 })
		const imgData = canvas.toDataURL("image/png")
		const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" })
		const pageWidth = pdf.internal.pageSize.getWidth()
		const pageHeight = (canvas.height * pageWidth) / canvas.width
		pdf.addImage(imgData, "PNG", 0, 0, pageWidth, pageHeight)
		pdf.save(`${record.risNo}.pdf`)
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-none! flex max-h-[92vh] w-[min(1100px,calc(100vw-2rem))] flex-col overflow-hidden p-0">
				<DialogHeader className="px-6 pb-2 pt-6">
					<DialogTitle>RIS Details</DialogTitle>
					<DialogDescription>
						Read-only view of the selected Requisition and Issue Slip.
					</DialogDescription>
				</DialogHeader>
				<div className="min-h-0 flex-1 overflow-y-auto px-6 pb-4">
					<div className="flex justify-end pb-3">
						<Button variant="outline" size="sm" onClick={handleDownload} disabled={!record}>
							Download PDF
						</Button>
					</div>
					<div ref={printRef} className="bg-background p-4">
						{record ? (
							<RisDocumentPreview
								basicForm={{
									entityName: record.entityName,
									fundCluster: record.fundCluster,
									division: record.division,
									responsibilityCenterCode: record.responsibilityCenterCode,
									officeName: record.officeName,
									risDate: record.risDate,
									issueDate: record.issueDate,
									purpose: record.purpose,
									requestedByName: record.requestedByName,
									requestedByDesignation: record.requestedByDesignation,
									requestedByDate: record.requestedByDate,
									approvedByName: record.approvedByName,
									approvedByDesignation: record.approvedByDesignation,
									approvedByDate: record.approvedByDate,
									issuedByName: record.issuedByName,
									issuedByDesignation: record.issuedByDesignation,
									issuedByDate: record.issuedByDate,
									receivedByName: record.receivedByName,
									receivedByDesignation: record.receivedByDesignation,
									receivedByDate: record.receivedByDate,
								}}
								risNo={record.risNo}
								items={record.items}
							/>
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
