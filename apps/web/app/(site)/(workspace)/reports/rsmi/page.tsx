"use client"

import { useEffect } from "react"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"

import { RsmiCreateModal } from "./components/rsmi-create-modal"
import { RsmiPreviewModal } from "./components/rsmi-preview-modal"
import { RsmiRecordsPanel } from "./components/rsmi-records-panel"
import { useRsmi } from "./hooks/use-rsmi"

function getErrorMessage(error: unknown, fallback: string) {
	if (error instanceof Error && error.message.trim()) return error.message
	return fallback
}

export default function Page() {
	const {
		records,
		isHydrating,
		loadError,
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
		handleSaveDraftRsmi,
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
		editingLineId,
	} = useRsmi()

	useEffect(() => {
		if (!loadError) return
		toast.error("Unable to load RSMI records", { description: loadError })
	}, [loadError])

	const handleCreateRsmiWithToast = async () => {
		try {
			await handleCreateRsmi()
		} catch (error) {
			toast.error("Failed to save RSMI", {
				description: getErrorMessage(error, "Please try again."),
			})
		}
	}

	const handleSaveDraftRsmiWithToast = async () => {
		try {
			await handleSaveDraftRsmi()
		} catch (error) {
			toast.error("Failed to save draft", {
				description: getErrorMessage(error, "Please try again."),
			})
		}
	}

	const handleViewWithToast = async (record: NonNullable<typeof selectedRecord>) => {
		try {
			await handleView(record)
		} catch (error) {
			toast.error("Could not load RSMI details", {
				description: getErrorMessage(error, "Opening basic record data instead."),
			})
		}
	}

	const handleEditWithToast = async (record: NonNullable<typeof selectedRecord>) => {
		try {
			await handleEdit(record)
		} catch (error) {
			toast.error("Could not open edit form", {
				description: getErrorMessage(error, "Please try again."),
			})
		}
	}

	const handleDeleteWithToast = async (record: NonNullable<typeof selectedRecord>) => {
		try {
			await handleDelete(record)
		} catch (error) {
			toast.error("Failed to delete RSMI", {
				description: getErrorMessage(error, "Please try again."),
			})
		}
	}

	const handleSubmitWithToast = async (record: NonNullable<typeof selectedRecord>) => {
		try {
			await handleSubmit(record)
		} catch (error) {
			toast.error("Failed to submit RSMI", {
				description: getErrorMessage(error, "Please try again."),
			})
		}
	}

	const handleApproveWithToast = async (record: NonNullable<typeof selectedRecord>) => {
		try {
			await handleApprove(record)
		} catch (error) {
			toast.error("Failed to approve RSMI", {
				description: getErrorMessage(error, "Please try again."),
			})
		}
	}

	const handleExportWithToast = (record: NonNullable<typeof selectedRecord>) => {
		try {
			handleExport(record)
		} catch (error) {
			toast.error("Failed to export RSMI PDF", {
				description: getErrorMessage(error, "Please try again."),
			})
		}
	}

	const handleExportXlsxWithToast = (record: NonNullable<typeof selectedRecord>) => {
		try {
			handleExportXlsx(record)
		} catch (error) {
			toast.error("Failed to export RSMI XLSX", {
				description: getErrorMessage(error, "Please try again."),
			})
		}
	}

	const handleOpenCreate = () => {
		setSelectedRecord(null)
		resetForm()
		setIsCreateOpen(true)
	}

	if (isHydrating) return <ModuleLoadingSkeleton contentOnly={false} />

	return (
		<PsmsModulePage
			title="Report of Supplies and Materials Issued (RSMI)"
			description="Manage and track RSMI records."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create RSMI"
					onCreate={handleOpenCreate}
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
				handleView={record => {
					void handleViewWithToast(record)
				}}
				handleEdit={record => {
					void handleEditWithToast(record)
				}}
				handleDelete={record => {
					void handleDeleteWithToast(record)
				}}
				handleSubmit={record => {
					if (!record) return
					void handleSubmitWithToast(record)
				}}
				handleApprove={record => {
					if (!record) return
					void handleApproveWithToast(record)
				}}
				handleExport={record => {
					if (!record) return
					handleExportWithToast(record)
				}}
				handleExportXlsx={record => {
					if (!record) return
					handleExportXlsxWithToast(record)
				}}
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
				handleCreateRsmi={() => {
					void handleCreateRsmiWithToast()
				}}
				handleSaveDraftRsmi={() => {
					void handleSaveDraftRsmiWithToast()
				}}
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
				onOpenChange={open => {
					setIsPreviewOpen(open)
					if (!open) {
						setSelectedRecord(null)
						resetForm()
					}
				}}
				selectedRecord={selectedRecord}
				onExportPdf={record => {
					if (!record) return
					handleExportWithToast(record)
				}}
				onExportXlsx={record => {
					if (!record) return
					handleExportXlsxWithToast(record)
				}}
				onApprove={record => {
					if (!record) return
					void handleApproveWithToast(record)
				}}
				onEdit={record => {
					void handleEditWithToast(record)
				}}
			/>
		</PsmsModulePage>
	)
}
