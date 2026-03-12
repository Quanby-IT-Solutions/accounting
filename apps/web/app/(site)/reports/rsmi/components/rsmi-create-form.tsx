"use client"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { formatCurrency } from "./rsmi-utils"
import type { RsmiBasicForm, RsmiLine, RsmiRecapLine, RsmiCombinedDraft } from "./rsmi-types"

type RsmiCreateFormProps = {
	activeTab: string
	onActiveTabChange: (tab: string) => void
	rsmiNo: string
	onRefreshRsmiNo: () => void
	basicForm: RsmiBasicForm
	onBasicFieldChange: <K extends keyof RsmiBasicForm>(field: K, value: RsmiBasicForm[K]) => void
	items: RsmiLine[]
	onRemoveItem: (id: string) => void
	recapItems: RsmiRecapLine[]
	onRemoveRecap: (id: string) => void
	combinedDraft: RsmiCombinedDraft
	onDraftChange: <K extends keyof RsmiCombinedDraft>(field: K, value: RsmiCombinedDraft[K]) => void
	onAddCombined: () => void
}

export function RsmiCreateForm({
	activeTab,
	onActiveTabChange,
	rsmiNo,
	onRefreshRsmiNo,
	basicForm,
	onBasicFieldChange,
	items,
	onRemoveItem,
	recapItems,
	onRemoveRecap,
	combinedDraft,
	onDraftChange,
	onAddCombined,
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
			</TabsContent>

			<TabsContent value="items" className="mt-4 space-y-6">
				<div className="rounded-md border p-4 bg-muted/20 space-y-4 shadow-sm">
					<p className="text-sm font-semibold uppercase tracking-wider text-slate-700">Add Entry (Issuance & Recap)</p>
					<div className="grid gap-3 md:grid-cols-4">
						<div className="space-y-1">
							<label className="text-[10px] font-medium text-muted-foreground uppercase">RIS No.</label>
							<input value={combinedDraft.risNo} onChange={e => onDraftChange("risNo", e.target.value)} placeholder="000-00-000" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
						</div>
						<div className="space-y-1">
							<label className="text-[10px] font-medium text-muted-foreground uppercase">RCC</label>
							<input value={combinedDraft.responsibilityCenterCode} onChange={e => onDraftChange("responsibilityCenterCode", e.target.value)} placeholder="00-00-000" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
						</div>
						<div className="space-y-1">
							<label className="text-[10px] font-medium text-muted-foreground uppercase">Stock No.</label>
							<input value={combinedDraft.stockNo} onChange={e => onDraftChange("stockNo", e.target.value)} placeholder="SN-000" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
						</div>
						<div className="space-y-1">
							<label className="text-[10px] font-medium text-muted-foreground uppercase">Item Description</label>
							<input value={combinedDraft.item} onChange={e => onDraftChange("item", e.target.value)} placeholder="Item" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
						</div>
					</div>
					<div className="grid gap-3 md:grid-cols-5">
						<div className="space-y-1">
							<label className="text-[10px] font-medium text-muted-foreground uppercase">Unit</label>
							<input value={combinedDraft.unit} onChange={e => onDraftChange("unit", e.target.value)} placeholder="Piece" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
						</div>
						<div className="space-y-1">
							<label className="text-[10px] font-medium text-muted-foreground uppercase">Quantity</label>
							<input type="number" value={combinedDraft.quantity} onChange={e => onDraftChange("quantity", e.target.value)} placeholder="0" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
						</div>
						<div className="space-y-1">
							<label className="text-[10px] font-medium text-muted-foreground uppercase">Unit Cost</label>
							<input type="number" value={combinedDraft.unitCost} onChange={e => onDraftChange("unitCost", e.target.value)} placeholder="0.00" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
						</div>
						<div className="space-y-1">
							<label className="text-[10px] font-medium text-muted-foreground uppercase">UACS Object Code</label>
							<input value={combinedDraft.uacsCode} onChange={e => onDraftChange("uacsCode", e.target.value)} placeholder="000-00-000" className="w-full rounded-md border px-2 py-1.5 text-xs shadow-sm" />
						</div>
						<div className="flex items-end">
							<button onClick={onAddCombined} className="w-full rounded-md bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700 transition-colors">Add to Report</button>
						</div>
					</div>
				</div>

				
			</TabsContent>
		</Tabs>
	)
}

