import { CreateRecordModal } from "@/features/gam/components/create-record-modal"

import { type RsmiRecord } from "../hooks/use-rsmi"
import { generateRsmiNo } from "../hooks/use-rsmi-form"
import { RsmiCreateForm } from "./rsmi-create-form"
import { RsmiDocumentBody } from "./rsmi-document-body"
import type {
	RsmiBasicForm,
	RsmiLine,
	RsmiLineDraft,
	RsmiRecapLine,
	RsmiRecapLineDraft,
} from "./rsmi-types"

type RsmiCreateModalProps = {
	open: boolean
	onOpenChange: (open: boolean) => void
	selectedRecord: RsmiRecord | null
	setSelectedRecord: (record: RsmiRecord | null) => void
	resetForm: () => void
	handleCreateRsmi: () => void
	handleSaveDraftRsmi: () => void
	activeTab: string
	setActiveTab: (tab: string) => void
	rsmiNo: string
	setRsmiNo: (rsmiNo: string) => void
	recordsCount: number
	basicForm: RsmiBasicForm
	setBasicForm: React.Dispatch<React.SetStateAction<RsmiBasicForm>>
	lines: RsmiLine[]
	setLines: React.Dispatch<React.SetStateAction<RsmiLine[]>>
	recapitulation: RsmiRecapLine[]
	setRecapitulation: React.Dispatch<React.SetStateAction<RsmiRecapLine[]>>
	lineDraft: RsmiLineDraft
	setLineDraft: React.Dispatch<React.SetStateAction<RsmiLineDraft>>
	recapDraft: RsmiRecapLineDraft
	setRecapDraft: React.Dispatch<React.SetStateAction<RsmiRecapLineDraft>>
	handleAddLine: () => void
	handleAddRecap: () => void
	handleEditLine: (id: string, index: number) => void
	editingLineId?: string | null
	isSubmitting?: boolean
}

export function RsmiCreateModal({
	open,
	onOpenChange,
	selectedRecord,
	setSelectedRecord,
	resetForm,
	handleCreateRsmi,
	handleSaveDraftRsmi,
	activeTab,
	setActiveTab,
	rsmiNo,
	setRsmiNo,
	recordsCount,
	basicForm,
	setBasicForm,
	lines,
	setLines,
	recapitulation,
	setRecapitulation,
	lineDraft,
	setLineDraft,
	recapDraft,
	setRecapDraft,
	handleAddLine,
	handleAddRecap,
	handleEditLine,
	editingLineId,
	isSubmitting,
}: RsmiCreateModalProps) {
	return (
		<CreateRecordModal
			open={open}
			onOpenChange={nextOpen => {
				onOpenChange(nextOpen)
				if (!nextOpen) {
					setSelectedRecord(null)
					resetForm()
				}
			}}
			title={
				selectedRecord
					? "Edit Report of Supplies and Materials Issued"
					: "Add Report of Supplies and Materials Issued"
			}
			description="Left is form input, right is live document preview."
			createLabel={selectedRecord ? "Update RSMI" : "Create RSMI"}
			onSaveDraft={handleSaveDraftRsmi}
			onReset={resetForm}
			onCreate={handleCreateRsmi}
			isLoading={isSubmitting}
			disabled={isSubmitting}
			form={
				<RsmiCreateForm
					activeTab={activeTab}
					onActiveTabChange={setActiveTab}
					rsmiNo={rsmiNo}
					onRefreshRsmiNo={() => setRsmiNo(generateRsmiNo(recordsCount + 1))}
					basicForm={basicForm}
					onBasicFieldChange={(field, value) => setBasicForm(prev => ({ ...prev, [field]: value }))}
					recapItems={recapitulation}
					onRemoveRecap={id => setRecapitulation(recapitulation.filter(r => r.id !== id))}
					lineDraft={lineDraft}
					onLineDraftChange={(field, value) => setLineDraft(prev => ({ ...prev, [field]: value }))}
					onAddLine={handleAddLine}
					editingLineId={editingLineId}
					recapDraft={recapDraft}
					onRecapDraftChange={(field, value) =>
						setRecapDraft(prev => ({ ...prev, [field]: value }))
					}
					onAddRecap={handleAddRecap}
				/>
			}
			preview={
				<div className="bg-muted rounded-lg border p-6">
					<h3 className="dark:text-foreground mb-4 text-lg font-semibold text-slate-900">
						Document Preview
					</h3>
					<RsmiDocumentBody
						entityName={basicForm.entityName}
						fundCluster={basicForm.fundCluster}
						serialNo={basicForm.serialNo}
						reportDate={basicForm.reportDate}
						supplyCustodianName={basicForm.supplyCustodianName}
						accountingStaffName={basicForm.accountingStaffName}
						lines={lines}
						recapitulation={recapitulation}
						onEditLine={id => {
							const index = lines.findIndex(l => l.id === id)
							handleEditLine(id, index)
						}}
						onRemoveLine={id => {
							const index = lines.findIndex(l => l.id === id)
							setLines(lines.filter(l => l.id !== id))
							if (index !== -1) {
								setRecapitulation(recapitulation.filter((_, i) => i !== index))
							}
						}}
					/>
				</div>
			}
		/>
	)
}
