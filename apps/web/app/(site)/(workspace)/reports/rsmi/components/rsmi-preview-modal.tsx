import { CreateRecordModal } from "@/features/gam/components/create-record-modal"

import type { RsmiRecord } from "../hooks/use-rsmi"
import { RsmiDocumentBody } from "./rsmi-document-body"

type RsmiPreviewModalProps = {
	open: boolean
	onOpenChange: (open: boolean) => void
	selectedRecord: RsmiRecord | null
	onExportPdf: (record: RsmiRecord | null) => void
	onExportXlsx: (record: RsmiRecord | null) => void
	onApprove: (record: RsmiRecord | null) => void
	onEdit: (record: RsmiRecord) => void
}

export function RsmiPreviewModal({
	open,
	onOpenChange,
	selectedRecord,
	onExportPdf,
	onExportXlsx,
	onApprove,
	onEdit,
}: RsmiPreviewModalProps) {
	return (
		<CreateRecordModal
			open={open}
			onOpenChange={onOpenChange}
			title="RSMI Document Preview"
			description="View and export the Report of Supplies and Materials Issued."
			createLabel="Edit Record"
			viewMode
			showActions
			onExportPdf={() => onExportPdf(selectedRecord)}
			onExportXlsx={() => onExportXlsx(selectedRecord)}
			onApprove={
				selectedRecord?.status === "Submitted" ? () => onApprove(selectedRecord) : undefined
			}
			onClose={() => onOpenChange(false)}
			onCreate={() => {
				onOpenChange(false)
				if (selectedRecord) {
					onEdit(selectedRecord)
				}
			}}
			form={null}
			preview={
				selectedRecord && (
					<div className="space-y-6">
						<RsmiDocumentBody
							entityName={selectedRecord.entityName}
							fundCluster={selectedRecord.fundCluster}
							serialNo={selectedRecord.serialNo}
							reportDate={selectedRecord.reportDate}
							supplyCustodianName={
								selectedRecord.supplyCustodianName ?? selectedRecord.supplyCustodian
							}
							accountingStaffName={
								selectedRecord.accountingStaffName ?? selectedRecord.designatedAccountingStaff
							}
							lines={selectedRecord.lines}
							recapitulation={selectedRecord.recapitulation}
						/>
					</div>
				)
			}
		/>
	)
}
