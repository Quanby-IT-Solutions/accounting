"use client"

import { Delete02Icon, PlusSignIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Switch } from "@/core/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/core/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"

import type { RisBasicForm, RisItem, RisItemDraft } from "./ris-types"

type RisCreateFormProps = {
	activeTab: string
	onActiveTabChange: (tab: string) => void
	risNo: string
	onRefreshRisNo: () => void
	basicForm: RisBasicForm
	onBasicFieldChange: <K extends keyof RisBasicForm>(field: K, value: RisBasicForm[K]) => void
	items: RisItem[]
	itemDraft: RisItemDraft
	onItemDraftFieldChange: <K extends keyof RisItemDraft>(field: K, value: RisItemDraft[K]) => void
	onAddItem: () => void
	onRemoveItem: (id: string) => void
}

export function RisCreateForm({
	activeTab,
	onActiveTabChange,
	risNo,
	onRefreshRisNo,
	basicForm,
	onBasicFieldChange,
	items,
	itemDraft,
	onItemDraftFieldChange,
	onAddItem,
	onRemoveItem,
}: RisCreateFormProps) {
	return (
		<Tabs value={activeTab} onValueChange={onActiveTabChange}>
			<TabsList className="grid w-full grid-cols-2">
				<TabsTrigger value="basic">Basic Info</TabsTrigger>
				<TabsTrigger value="items">Items</TabsTrigger>
			</TabsList>

			<TabsContent value="basic" className="mt-4 space-y-3">
				<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4">
					<div className="flex items-center justify-between">
						<div>
							<p className="text-xs font-medium text-muted-foreground">Auto-Generated RIS Number</p>
							<p className="text-3xl font-semibold text-slate-700">{risNo}</p>
						</div>
						<button onClick={onRefreshRisNo} className="rounded-md border bg-white px-3 py-1 text-xs">
							Refresh
						</button>
					</div>
				</div>

				<input value={basicForm.entityName} onChange={event => onBasicFieldChange("entityName", event.target.value)} placeholder="Entity Name" className="w-full rounded-md border px-3 py-2 text-sm" />

				<select value={basicForm.fundCluster} onChange={event => onBasicFieldChange("fundCluster", event.target.value)} className="w-full rounded-md border px-3 py-2 text-sm">
					<option value="">Select fund cluster (required)</option>
					<option>Regular Agency Fund</option>
					<option>Trust Fund</option>
					<option>Special Account</option>
				</select>

				<div className="grid gap-2 md:grid-cols-2">
					<input value={basicForm.division} onChange={event => onBasicFieldChange("division", event.target.value)} placeholder="Division" className="w-full rounded-md border px-3 py-2 text-sm" />
					<input value={basicForm.responsibilityCenterCode} onChange={event => onBasicFieldChange("responsibilityCenterCode", event.target.value)} placeholder="Responsibility Center Code" className="w-full rounded-md border px-3 py-2 text-sm" />
				</div>

				<input value={basicForm.office} onChange={event => onBasicFieldChange("office", event.target.value)} placeholder="Office" className="w-full rounded-md border px-3 py-2 text-sm" />

				<textarea value={basicForm.purpose} onChange={event => onBasicFieldChange("purpose", event.target.value)} placeholder="Purpose" className="w-full rounded-md border px-3 py-2 text-sm" rows={3} />

				<div className="rounded-md border border-slate-200 bg-slate-50 p-3">
					<p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Signatories</p>
					<div className="grid gap-2 md:grid-cols-2">
						<input value={basicForm.requestedBy} onChange={event => onBasicFieldChange("requestedBy", event.target.value)} placeholder="Requested by" className="w-full rounded-md border px-3 py-2 text-sm" />
						<input value={basicForm.requestedByDesignation} onChange={event => onBasicFieldChange("requestedByDesignation", event.target.value)} placeholder="Designation (Requested by)" className="w-full rounded-md border px-3 py-2 text-sm" />
					</div>
					<div className="mt-2 grid gap-2 md:grid-cols-2">
						<input value={basicForm.approvedBy} onChange={event => onBasicFieldChange("approvedBy", event.target.value)} placeholder="Approved by" className="w-full rounded-md border px-3 py-2 text-sm" />
						<input value={basicForm.approvedByDesignation} onChange={event => onBasicFieldChange("approvedByDesignation", event.target.value)} placeholder="Designation (Approved by)" className="w-full rounded-md border px-3 py-2 text-sm" />
					</div>
					<div className="mt-2 grid gap-2 md:grid-cols-2">
						<input value={basicForm.issuedBy} onChange={event => onBasicFieldChange("issuedBy", event.target.value)} placeholder="Issued by" className="w-full rounded-md border px-3 py-2 text-sm" />
						<input value={basicForm.issuedByDesignation} onChange={event => onBasicFieldChange("issuedByDesignation", event.target.value)} placeholder="Designation (Issued by)" className="w-full rounded-md border px-3 py-2 text-sm" />
					</div>
					<div className="mt-2 grid gap-2 md:grid-cols-2">
						<input value={basicForm.receivedBy} onChange={event => onBasicFieldChange("receivedBy", event.target.value)} placeholder="Received by" className="w-full rounded-md border px-3 py-2 text-sm" />
						<input value={basicForm.receivedByDesignation} onChange={event => onBasicFieldChange("receivedByDesignation", event.target.value)} placeholder="Designation (Received by)" className="w-full rounded-md border px-3 py-2 text-sm" />
					</div>
				</div>
			</TabsContent>

			<TabsContent value="items" className="mt-4 space-y-4">
				<div className="overflow-hidden rounded-lg border border-border">
					<Table>
						<TableHeader>
							<TableRow className="bg-muted/50">
								<TableHead colSpan={4} className="border-r border-border text-xs font-semibold">Requisition</TableHead>
								<TableHead className="border-r border-border text-center text-xs font-semibold">Stock Available?</TableHead>
								<TableHead colSpan={2} className="border-r border-border text-xs font-semibold">Issue</TableHead>
								<TableHead className="text-xs font-semibold">Action</TableHead>
							</TableRow>
							<TableRow className="bg-muted/30">
								<TableHead className="text-xs">Stock No.</TableHead>
								<TableHead className="text-xs">Unit</TableHead>
								<TableHead className="text-xs">Description</TableHead>
								<TableHead className="border-r border-border text-right text-xs">Qty</TableHead>
								<TableHead className="border-r border-border text-center text-xs">Yes / No</TableHead>
								<TableHead className="text-right text-xs">Qty</TableHead>
								<TableHead className="border-r border-border text-xs">Remarks</TableHead>
								<TableHead className="w-17.5 text-xs" />
							</TableRow>
						</TableHeader>
						<TableBody>
							{items.map(item => (
								<TableRow key={item.id}>
									<TableCell className="text-xs">{item.stockNo}</TableCell>
									<TableCell className="text-xs">{item.unit}</TableCell>
									<TableCell className="text-xs">{item.description}</TableCell>
									<TableCell className="border-r border-border text-right text-xs">{item.requestedQty}</TableCell>
									<TableCell className="border-r border-border text-center">
										<Badge variant={item.stockAvailable ? "default" : "secondary"} className="text-[10px]">
											{item.stockAvailable ? "Yes" : "No"}
										</Badge>
									</TableCell>
									<TableCell className="text-right text-xs">{item.issuedQty}</TableCell>
									<TableCell className="border-r border-border text-xs">{item.remarks || "—"}</TableCell>
									<TableCell>
										<Button variant="ghost" size="icon-xs" onClick={() => onRemoveItem(item.id)}>
											<HugeiconsIcon icon={Delete02Icon} size={14} className="text-destructive" />
										</Button>
									</TableCell>
								</TableRow>
							))}
							{items.length === 0 && (
								<TableRow>
									<TableCell colSpan={8} className="h-16 text-center text-xs text-muted-foreground">
										No items added yet. Use the form below to add line items.
									</TableCell>
								</TableRow>
							)}
						</TableBody>
					</Table>
				</div>

				<div className="space-y-3 rounded-lg border border-dashed p-4">
					<p className="text-xs font-medium text-muted-foreground">Add New Item</p>

					<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
						<div className="space-y-1">
							<Label htmlFor="ris-stockNo" className="text-xs text-muted-foreground">Stock No.</Label>
							<Input id="ris-stockNo" value={itemDraft.stockNo} onChange={event => onItemDraftFieldChange("stockNo", event.target.value)} placeholder="e.g. 101-01" />
						</div>
						<div className="space-y-1">
							<Label htmlFor="ris-unit" className="text-xs text-muted-foreground">Unit</Label>
							<Input id="ris-unit" value={itemDraft.unit} onChange={event => onItemDraftFieldChange("unit", event.target.value)} placeholder="e.g. pcs, box" />
						</div>
						<div className="space-y-1 sm:col-span-2">
							<Label htmlFor="ris-desc" className="text-xs text-muted-foreground">Description</Label>
							<Input id="ris-desc" value={itemDraft.description} onChange={event => onItemDraftFieldChange("description", event.target.value)} placeholder="Item description" />
						</div>
					</div>

					<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
						<div className="space-y-1">
							<Label htmlFor="ris-reqQty" className="text-xs text-muted-foreground">Requested Qty</Label>
							<Input id="ris-reqQty" type="number" min={1} value={itemDraft.requestedQty} onChange={event => onItemDraftFieldChange("requestedQty", event.target.value)} placeholder="1" />
						</div>
						<div className="flex items-end gap-3 pb-0.5">
							<div className="flex items-center gap-2">
								<Switch
									id="ris-stockAvail"
									checked={itemDraft.stockAvailable}
									onCheckedChange={checked => onItemDraftFieldChange("stockAvailable", checked as boolean)}
								/>
								<Label htmlFor="ris-stockAvail" className="text-xs">Stock Available</Label>
							</div>
						</div>
						<div className="space-y-1">
							<Label htmlFor="ris-issQty" className="text-xs text-muted-foreground">Issued Qty</Label>
							<Input id="ris-issQty" type="number" min={0} value={itemDraft.issuedQty} onChange={event => onItemDraftFieldChange("issuedQty", event.target.value)} placeholder="0" />
						</div>
						<div className="space-y-1">
							<Label htmlFor="ris-remarks" className="text-xs text-muted-foreground">Remarks</Label>
							<Input id="ris-remarks" value={itemDraft.remarks} onChange={event => onItemDraftFieldChange("remarks", event.target.value)} placeholder="Optional" />
						</div>
					</div>

					<Button onClick={onAddItem} size="sm" className="mt-1">
						<HugeiconsIcon icon={PlusSignIcon} data-icon="inline-start" size={14} />
						Add Item
					</Button>
				</div>
			</TabsContent>
		</Tabs>
	)
}
