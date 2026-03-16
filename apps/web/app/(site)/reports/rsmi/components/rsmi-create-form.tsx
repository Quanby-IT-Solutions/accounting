"use client"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { formatCurrency } from "./rsmi-utils"
import type { RsmiBasicForm, RsmiLine, RsmiLineDraft, RsmiRecapLine, RsmiRecapLineDraft } from "./rsmi-types"

type RsmiCreateFormProps = {
	activeTab: string
	onActiveTabChange: (tab: string) => void
	rsmiNo: string
	onRefreshRsmiNo: () => void
	basicForm: RsmiBasicForm
	onBasicFieldChange: <K extends keyof RsmiBasicForm>(field: K, value: RsmiBasicForm[K]) => void
	lineDraft: RsmiLineDraft
	onLineDraftChange: <K extends keyof RsmiLineDraft>(field: K, value: RsmiLineDraft[K]) => void
	onAddLine: () => void
	editingLineId?: string | null
	recapItems: RsmiRecapLine[]
	onRemoveRecap: (id: string) => void
	recapDraft: RsmiRecapLineDraft
	onRecapDraftChange: <K extends keyof RsmiRecapLineDraft>(field: K, value: RsmiRecapLineDraft[K]) => void
	onAddRecap: () => void
}

export function RsmiCreateForm({
	activeTab,
	onActiveTabChange,
	rsmiNo,
	onRefreshRsmiNo,
	basicForm,
	onBasicFieldChange,
	lineDraft,
	onLineDraftChange,
	onAddLine,
	editingLineId,
	recapItems,
	onRemoveRecap,
	recapDraft,
	onRecapDraftChange,
	onAddRecap,
}: RsmiCreateFormProps) {
	return (
		<Tabs value={activeTab} onValueChange={onActiveTabChange}>
			<TabsList className="grid w-full grid-cols-2">
				<TabsTrigger value="basic">Basic Info</TabsTrigger>
				<TabsTrigger value="items">Lines & Recapitulation</TabsTrigger>
			</TabsList>

			<TabsContent value="basic" className="mt-4 space-y-3">
				<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4">
					<div className="flex items-center justify-between">
						<div>
							<p className="text-xs font-medium text-muted-foreground">Serial Number</p>
							<p className="text-3xl font-semibold text-slate-700">{basicForm.serialNo || "---"}</p>
						</div>
					</div>
				</div>

				<div className="grid gap-2 md:grid-cols-2">
					<input value={basicForm.entityName} onChange={e => onBasicFieldChange("entityName", e.target.value)} placeholder="Entity Name" className="w-full rounded-md border px-3 py-2 text-sm" />
					<input value={basicForm.fundCluster} onChange={e => onBasicFieldChange("fundCluster", e.target.value)} placeholder="Fund Cluster" className="w-full rounded-md border px-3 py-2 text-sm" />
				</div>
				<div className="grid gap-2 md:grid-cols-2">
					<input value={basicForm.serialNo} onChange={e => onBasicFieldChange("serialNo", e.target.value)} placeholder="Serial No." className="w-full rounded-md border px-3 py-2 text-sm" />
					<input type="date" value={basicForm.reportDate} onChange={e => onBasicFieldChange("reportDate", e.target.value)} className="w-full rounded-md border px-3 py-2 text-sm" />
				</div>
				<div className="grid gap-2 md:grid-cols-2">
					<input value={basicForm.supplyCustodianName} onChange={e => onBasicFieldChange("supplyCustodianName", e.target.value)} placeholder="Supply and/or Property Custodian" className="w-full rounded-md border px-3 py-2 text-sm" />
					<input value={basicForm.accountingStaffName} onChange={e => onBasicFieldChange("accountingStaffName", e.target.value)} placeholder="Designated Accounting Staff" className="w-full rounded-md border px-3 py-2 text-sm" />
				</div>
			</TabsContent>

			<TabsContent value="items" className="mt-4 space-y-6">
				<div className="rounded-md border p-4 bg-muted/20 space-y-4 shadow-sm">
					<div className="flex items-center justify-between border-b pb-2">
						<p className="text-sm font-semibold uppercase tracking-wider text-slate-700">Line Columns</p>
						{editingLineId && (
							<span className="text-[10px] bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full font-bold">
								EDITING ROW
							</span>
						)}
					</div>
					<div className="grid gap-3 md:grid-cols-4">
						<div className="space-y-1">
							<label className="text-[10px] font-medium text-muted-foreground uppercase">RIS No.</label>
							<input value={lineDraft.risNo} onChange={e => onLineDraftChange("risNo", e.target.value)} placeholder="000-00-000" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
						</div>
						<div className="space-y-1">
							<label className="text-[10px] font-medium text-muted-foreground uppercase">RCC</label>
							<input value={lineDraft.responsibilityCenterCode} onChange={e => onLineDraftChange("responsibilityCenterCode", e.target.value)} placeholder="00-00-000" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
						</div>
						<div className="space-y-1">
							<label className="text-[10px] font-medium text-muted-foreground uppercase">Stock No.</label>
							<input value={lineDraft.stockNo} onChange={e => onLineDraftChange("stockNo", e.target.value)} placeholder="SN-000" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
						</div>
						<div className="space-y-1">
							<label className="text-[10px] font-medium text-muted-foreground uppercase">Item Description</label>
							<input value={lineDraft.item} onChange={e => onLineDraftChange("item", e.target.value)} placeholder="Item" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
						</div>
					</div>
					<div className="grid gap-3 md:grid-cols-4">
						<div className="space-y-1">
							<label className="text-[10px] font-medium text-muted-foreground uppercase">Unit</label>
							<input value={lineDraft.unit} onChange={e => onLineDraftChange("unit", e.target.value)} placeholder="Piece" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
						</div>
						<div className="space-y-1">
							<label className="text-[10px] font-medium text-muted-foreground uppercase">Quantity</label>
							<input type="number" value={lineDraft.quantityIssued} onChange={e => onLineDraftChange("quantityIssued", e.target.value)} placeholder="0" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
						</div>
						<div className="space-y-1">
							<label className="text-[10px] font-medium text-muted-foreground uppercase">Unit Cost</label>
							<input type="number" value={lineDraft.unitCost} onChange={e => onLineDraftChange("unitCost", e.target.value)} placeholder="0.00" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
						</div>
						<div className="space-y-1">
							<label className="text-[10px] font-medium text-muted-foreground uppercase">Amount</label>
							<input value={formatCurrency(Number(lineDraft.quantityIssued || 0) * Number(lineDraft.unitCost || 0))} readOnly className="w-full rounded-md border bg-slate-50 px-2 py-1.5 text-xs shadow-sm" />
						</div>
					</div>
					<div className="flex justify-end">
						<button onClick={onAddLine} className="rounded-md bg-slate-800 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-700">
							{editingLineId ? "Update Line" : "Add Line"}
						</button>
					</div>

					<div className="mt-6 pt-4 border-t space-y-4">
						<div className="flex items-center justify-between border-b pb-2">
							<p className="text-sm font-semibold uppercase tracking-wider text-slate-700">Recapitulation Columns</p>
							{editingLineId && recapItems.find(r => r.lineId === editingLineId) && (
								<span className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-full font-bold">
									UPDATING LINKED RECAP
								</span>
							)}
						</div>
						<div className="grid gap-3 md:grid-cols-5">
							<div className="space-y-1">
								<label className="text-[10px] font-medium text-muted-foreground uppercase">Stock No.</label>
								<input value={recapDraft.stockNo} onChange={e => onRecapDraftChange("stockNo", e.target.value)} placeholder="SN-000" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
							</div>
							<div className="space-y-1">
								<label className="text-[10px] font-medium text-muted-foreground uppercase">Quantity</label>
								<input type="number" value={recapDraft.quantity} onChange={e => onRecapDraftChange("quantity", e.target.value)} placeholder="0" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
							</div>
							<div className="space-y-1">
								<label className="text-[10px] font-medium text-muted-foreground uppercase">Unit Cost</label>
								<input type="number" value={recapDraft.unitCost} onChange={e => onRecapDraftChange("unitCost", e.target.value)} placeholder="0.00" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
							</div>
							<div className="space-y-1">
								<label className="text-[10px] font-medium text-muted-foreground uppercase">Total Cost</label>
								<input value={formatCurrency(Number(recapDraft.quantity || 0) * Number(recapDraft.unitCost || 0))} readOnly className="w-full rounded-md border bg-slate-50 px-2 py-1.5 text-xs shadow-sm" />
							</div>
							<div className="space-y-1">
								<label className="text-[10px] font-medium text-muted-foreground uppercase">UACS Object Code</label>
								<input value={recapDraft.uacsCode} onChange={e => onRecapDraftChange("uacsCode", e.target.value)} placeholder="000-00-000" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
							</div>
						</div>
						<div className="flex justify-end">
							<button onClick={onAddRecap} className="rounded-md bg-slate-800 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-700">
								{editingLineId && recapItems.find(r => r.lineId === editingLineId) ? "Update Recapitulation" : "Add Recapitulation"}
							</button>
						</div>

					
					</div>
				</div>
			</TabsContent>
		</Tabs>
	)
}

