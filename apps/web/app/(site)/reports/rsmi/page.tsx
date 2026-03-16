"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"

import { RsmiCreateModal } from "./components/rsmi-create-modal"
import { RsmiPreviewModal } from "./components/rsmi-preview-modal"
import { RsmiRecordsPanel } from "./components/rsmi-records-panel"
import { useRsmi } from "./hooks/use-rsmi"

export default function Page() {
	const {
		records,
		isHydrating,
		search,
		setSearch,
		statusFilter,
		setStatusFilter,
		isSubmitting,
		isCreateOpen,
		setIsCreateOpen,
		isPreviewOpen,
		setIsPreviewOpen,
		selectedRecord,
		setSelectedRecord,
		activeTab,
		setActiveTab,
		page,
		setPage,
		rsmiNo,
		setRsmiNo,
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
		summary,
		filteredRecords,
		pageSize,
		paginatedRecords,
		handleCreateRsmi,
		resetForm,
		handleAddLine,
		handleAddRecap,
		handleEditLine,
		handleView,
		handleEdit,
		handleDelete,
		handleApprove,
		handleSubmit,
		handleExport,
		handleExportXlsx,
		editingLineId
	} = useRsmi()

	if (isHydrating) return <ModuleLoadingSkeleton />

	return (
		<PsmsModulePage
			title="Report of Supplies and Materials Issued (RSMI)"
			description="Manage and track RSMI records."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create RSMI"
					onCreate={() => setIsCreateOpen(true)}
					storyTitle="RSMI User Stories"
					story="As a Supply Officer, I want to produce RSMI so issued materials are reported properly."
					regulatoryBasis="GAM Volume II prescribed Report of Supplies and Materials Issued (RSMI)."
					acceptanceChecks={[
						"Aggregates RIS-issued quantities and values by category.",
						"Supports period, office, and fund cluster reporting controls.",
						"Exports approved report output with signatory block.",
					]}
				/>
			}
		>
			<RsmiRecordsPanel
				summary={summary}
				statusFilter={statusFilter}
				setStatusFilter={setStatusFilter}
				search={search}
				setSearch={setSearch}
				paginatedRecords={paginatedRecords}
				handleView={handleView}
				handleEdit={handleEdit}
				handleDelete={handleDelete}
				handleSubmit={handleSubmit}
				handleApprove={handleApprove}
				handleExport={handleExport}
				handleExportXlsx={handleExportXlsx}
				page={page}
				setPage={setPage}
				pageSize={pageSize}
				filteredRecordsLength={filteredRecords.length}
			/>

			<RsmiCreateModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				selectedRecord={selectedRecord}
				setSelectedRecord={setSelectedRecord}
				resetForm={resetForm}
				handleCreateRsmi={handleCreateRsmi}
				activeTab={activeTab}
				setActiveTab={setActiveTab}
				rsmiNo={rsmiNo}
				setRsmiNo={setRsmiNo}
				recordsCount={records.length}
				basicForm={basicForm}
				setBasicForm={setBasicForm}
				lines={lines}
				setLines={setLines}
				recapitulation={recapitulation}
				setRecapitulation={setRecapitulation}
				lineDraft={lineDraft}
				setLineDraft={setLineDraft}
				recapDraft={recapDraft}
				setRecapDraft={setRecapDraft}
				handleAddLine={handleAddLine}
				handleAddRecap={handleAddRecap}
				handleEditLine={handleEditLine}
				editingLineId={editingLineId}
				isSubmitting={isSubmitting}
			/>

			<RsmiPreviewModal
				open={isPreviewOpen}
				onOpenChange={(open) => {
					setIsPreviewOpen(open)
					if (!open) {
						setSelectedRecord(null)
						resetForm()
					}
				}}
				selectedRecord={selectedRecord}
				onExportPdf={handleExport}
				onExportXlsx={handleExportXlsx}
				onApprove={handleApprove}
				onEdit={handleEdit}
			/>
		</PsmsModulePage>
	)
}
