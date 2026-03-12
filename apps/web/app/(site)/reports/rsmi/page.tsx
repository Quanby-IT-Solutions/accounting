"use client"

import { CheckmarkCircle02Icon, File01Icon, NoteIcon, TimeQuarterPassIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"

import { RsmiCreateForm } from "./components/rsmi-create-form"
import { formatCurrency, formatDate } from "./components/rsmi-utils"
import { useRsmi, generateRsmiNo } from "./hooks/use-rsmi"

export default function Page() {
	const {
		records,
		isHydrating,
		search,
		setSearch,
		statusFilter,
		setStatusFilter,
		isCreateOpen,
		setIsCreateOpen,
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
		combinedDraft,
		setCombinedDraft,
		summary,
		filteredRecords,
		pageSize,
		paginatedRecords,
		handleCreateRsmi,
		resetForm,
		handleAddCombined,
		handleView,
		handleEdit,
		handleDelete,
		handleApprove,
		handleSubmit,
		handleExport,
		handleExportXlsx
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
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total Records"
						value={summary.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
						onClick={() => setStatusFilter("All")}
						active={statusFilter === "All"}
					/>
					<ModuleMetricCard
						label="Draft"
						value={summary.draft}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
						onClick={() => setStatusFilter("Draft")}
						active={statusFilter === "Draft"}
					/>
					<ModuleMetricCard
						label="Submitted"
						value={summary.submitted}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
						onClick={() => setStatusFilter("Submitted")}
						active={statusFilter === "Submitted"}
					/>
					<ModuleMetricCard
						label="Approved"
						value={summary.approved}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
						onClick={() => setStatusFilter("Approved")}
						active={statusFilter === "Approved"}
					/>
				</div>

				<div className="rounded-md border bg-white">
					<div className="flex items-center justify-between border-b p-4">
						<input
							placeholder="Search RSMI Number or Entity..."
							className="h-9 w-[300px] rounded-md border px-3 text-sm focus:outline-none focus:ring-1 focus:ring-slate-400"
							value={search}
							onChange={e => setSearch(e.target.value)}
						/>
					</div>
					<div className="overflow-x-auto">
						<table className="w-full text-left text-sm">
							<thead className="bg-slate-50 text-xs font-medium uppercase text-slate-500">
								<tr>
									<th className="px-4 py-3">RIS Number</th>
									<th className="px-4 py-3">Entity Name</th>
									<th className="px-4 py-3">Fund Cluster</th>
									<th className="px-4 py-3">Serial Number</th>
									<th className="px-4 py-3">Date</th>
									<th className="px-4 py-3">Status</th>
									<th className={`px-4 py-3 text-right`}>Action</th>
								</tr>
							</thead>
							<tbody className="divide-y">
								{paginatedRecords.map(record => (
									<tr key={record.id} className="hover:bg-slate-50">
										<td className="px-4 py-3 font-medium">{record.rsmiNo}</td>
										<td className="px-4 py-3">{record.entityName}</td>
										<td className="px-4 py-3">{record.fundCluster}</td>
										<td className="px-4 py-3">{record.serialNo}</td>
										<td className="px-4 py-3">{formatDate(record.reportDate)}</td>
										<td className="px-4 py-3">
											<span className={`inline-flex rounded-full px-2 py-1 text-[10px] font-semibold ${
												record.status === "Approved" ? "bg-emerald-100 text-emerald-700" :
												record.status === "Submitted" ? "bg-blue-100 text-blue-700" :
												"bg-slate-100 text-slate-700"
											}`}>
												{record.status}
											</span>
										</td>
										<td className="px-4 py-3 text-right">
											<DataTableRowActions
												row={record}
												onView={handleView}
												onEdit={handleEdit}
												onDelete={handleDelete}
												customActions={[
													...(record.status === "Draft"
														? [
																{
																	label: "Submit",
																	onClick: handleSubmit,
																},
															]
														: []),
													...(record.status === "Submitted"
														? [
																{
																	label: "Approve",
																	onClick: handleApprove,
																},
															]
														: []),
													{
														label: "Export PDF",
														onClick: handleExport,
													},
													{
														label: "Export XLSX",
														onClick: handleExportXlsx,
													},
												]}
											/>
										</td>
									</tr>
								))}
								{paginatedRecords.length === 0 && (
									<tr>
										<td colSpan={7} className="px-4 py-8 text-center text-slate-500 italic">No records found.</td>
									</tr>
								)}
							</tbody>
						</table>
					</div>
					<div className="border-t p-4">
						<ModulePagination
							page={page}
							totalPages={Math.ceil(filteredRecords.length / pageSize)}
							pageSize={pageSize}
							onPageChange={setPage}
						/>
					</div>
				</div>
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Add Report of Supplies and Materials Issued"
				description="Left is form input, right is live document preview."
				createLabel="Create RSMI"
				onSaveDraft={handleCreateRsmi}
				onReset={resetForm}
				onCreate={handleCreateRsmi}
				form={
					<RsmiCreateForm
						activeTab={activeTab}
						onActiveTabChange={setActiveTab}
						rsmiNo={rsmiNo}
						onRefreshRsmiNo={() => setRsmiNo(generateRsmiNo(records.length + 1))}
						basicForm={basicForm}
						onBasicFieldChange={(field, value) => setBasicForm(prev => ({ ...prev, [field]: value }))}
						items={lines}
						onRemoveItem={id => setLines(lines.filter(l => l.id !== id))}
						recapItems={recapitulation}
						onRemoveRecap={id => setRecapitulation(recapitulation.filter(r => r.id !== id))}
						combinedDraft={combinedDraft}
						onDraftChange={(field, value) => setCombinedDraft(prev => ({ ...prev, [field]: value }))}
						onAddCombined={handleAddCombined}
					/>
				}
				preview={
					<div className="rounded-lg border bg-slate-50 p-6">
						<h3 className="mb-4 text-lg font-semibold text-slate-900">Document Preview</h3>
						<div className="aspect-[1/1.41] w-full rounded border bg-white p-8 shadow-sm">
							<div className="text-center">
								<h2 className="text-2xl font-bold uppercase tracking-widest text-slate-800">RSMI</h2>
								<p className="text-xs text-muted-foreground mt-1">REPORT OF SUPPLIES AND MATERIALS ISSUED</p>
							</div>
							
							<div className="mt-8 grid grid-cols-2 gap-4 text-[10px]">
								<div className="space-y-1">
									<p><span className="font-semibold uppercase">Entity Name:</span> {basicForm.entityName || "-"}</p>
									<p><span className="font-semibold uppercase">Fund Cluster:</span> {basicForm.fundCluster || "-"}</p>
								</div>
								<div className="space-y-1 text-right text-slate-700">
									<p><span className="font-semibold uppercase">Serial No:</span> {basicForm.serialNo || "-"}</p>
									<p><span className="font-semibold uppercase">Date:</span> {formatDate(basicForm.reportDate)}</p>
								</div>
							</div>

							<div className="mt-6 border border-slate-300 rounded-sm">
								<table className="w-full border-collapse text-[8px] text-slate-700">
									<thead>
										<tr className="bg-slate-50 uppercase text-slate-600 border-b border-slate-300">
											<th rowSpan={2} className="border-r border-slate-300 p-1 font-bold">RIS NO.</th>
											<th rowSpan={2} className="border-r border-slate-300 p-1 font-bold">STOCK NO.</th>
											<th rowSpan={2} className="border-r border-slate-300 p-1 font-bold text-left">ITEM</th>
											<th rowSpan={2} className="border-r border-slate-300 p-1 font-bold text-left">UNIT</th>
											<th rowSpan={2} className="border-r border-slate-300 p-1 font-bold text-right">QTY</th>
											<th rowSpan={2} className="border-r border-slate-300 p-1 font-bold text-right">AMOUNT</th>
											<th colSpan={5} className="p-1 font-bold text-center border-b border-slate-300">RECAPITULATION</th>
										</tr>
										<tr className="bg-slate-50 uppercase text-slate-600 border-b border-slate-300">
											<th className="border-r border-slate-300 p-1 font-bold">STOCK NO.</th>
											<th className="border-r border-slate-300 p-1 font-bold text-right">QTY</th>
											<th className="border-r border-slate-300 p-1 font-bold text-right">UNIT COST</th>
											<th className="border-r border-slate-300 p-1 font-bold text-right">TOTAL COST</th>
											<th className="p-1 font-bold text-right">UACS</th>
										</tr>
									</thead>
									<tbody>
										{lines.length > 0 ? lines.map((line, idx) => {
											const recap = recapitulation[idx]
											return (
												<tr key={line.id} className="border-b border-slate-300">
													<td className="border-r border-slate-300 p-1">{line.risNo}</td>
													<td className="border-r border-slate-300 p-1">{line.stockNo}</td>
													<td className="border-r border-slate-300 p-1">{line.item}</td>
													<td className="border-r border-slate-300 p-1">{line.unit}</td>
													<td className="border-r border-slate-300 p-1 text-right">{line.quantityIssued}</td>
													<td className="border-r border-slate-300 p-1 text-right">{formatCurrency(line.amount)}</td>
													{recap ? (
														<>
															<td className="border-r border-slate-300 p-1">{recap.stockNo}</td>
															<td className="border-r border-slate-300 p-1 text-right">{recap.quantity}</td>
															<td className="border-r border-slate-300 p-1 text-right">{formatCurrency(recap.unitCost)}</td>
															<td className="border-r border-slate-300 p-1 text-right">{formatCurrency(recap.totalCost)}</td>
															<td className="p-1 text-right">{recap.uacsCode}</td>
														</>
													) : (
														<>
															<td className="border-r border-slate-300 p-1"></td>
															<td className="border-r border-slate-300 p-1"></td>
															<td className="border-r border-slate-300 p-1"></td>
															<td className="border-r border-slate-300 p-1"></td>
															<td className="p-1"></td>
														</>
													)}
												</tr>
											)
										}) : (
											<tr>
												<td colSpan={11} className="p-4 text-center italic text-slate-400">No items</td>
											</tr>
										)}
									</tbody>
									<tfoot>
										<tr className="bg-slate-50 font-bold">
											<td colSpan={5} className="border-r border-slate-300 p-1 text-right uppercase">Total</td>
											<td className="border-r border-slate-300 p-1 text-right">
												{formatCurrency(lines.reduce((sum, l) => sum + Number(l.amount), 0))}
											</td>
											<td colSpan={5} className="p-1 font-bold text-center"></td>
										</tr>
									</tfoot>
								</table>
							</div>
						</div>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
