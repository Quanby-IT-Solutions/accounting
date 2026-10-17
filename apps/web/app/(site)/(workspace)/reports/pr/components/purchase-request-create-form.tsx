"use client"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { useItemsQuery } from "@/features/gam/items/api/use-items"

import type { PrBasicForm, PrItem, PrItemDraft } from "./purchase-request-types"
import { formatCurrency } from "./purchase-request-utils"

type PurchaseRequestCreateFormProps = {
	activeTab: string
	onActiveTabChange: (tab: string) => void
	prNo: string
	onRefreshPrNo: () => void
	basicForm: PrBasicForm
	onBasicFieldChange: <K extends keyof PrBasicForm>(field: K, value: PrBasicForm[K]) => void
	items: PrItem[]
	itemDraft: PrItemDraft
	onItemDraftFieldChange: <K extends keyof PrItemDraft>(field: K, value: PrItemDraft[K]) => void
	onAddItem: () => void
	onRemoveItem: (id: string) => void
}

export function PurchaseRequestCreateForm({
	activeTab,
	onActiveTabChange,
	prNo,
	onRefreshPrNo,
	basicForm,
	onBasicFieldChange,
	items,
	itemDraft,
	onItemDraftFieldChange,
	onAddItem,
	onRemoveItem,
}: PurchaseRequestCreateFormProps) {
	const { data: catalogItems = [], isLoading: itemsLoading } = useItemsQuery()

	return (
		<Tabs value={activeTab} onValueChange={onActiveTabChange}>
			<TabsList className="grid w-full grid-cols-2">
				<TabsTrigger value="basic">Basic Info</TabsTrigger>
				<TabsTrigger value="items">Items</TabsTrigger>
			</TabsList>

			<TabsContent value="basic" className="mt-4 space-y-3">
				<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-800 dark:bg-indigo-950/40">
					<div className="flex items-center justify-between">
						<div>
							<p className="text-muted-foreground text-xs font-medium">Auto-Generated PR Number</p>
							<p className="text-3xl font-semibold text-slate-700 dark:text-slate-300">{prNo}</p>
						</div>
						<button
							onClick={onRefreshPrNo}
							className="bg-background rounded-md border px-3 py-1 text-xs"
						>
							Refresh
						</button>
					</div>
				</div>

				<input
					value={basicForm.projectTitle}
					onChange={event => onBasicFieldChange("projectTitle", event.target.value)}
					placeholder="Project Title"
					className="w-full rounded-md border px-3 py-2 text-sm"
				/>
				<textarea
					value={basicForm.purpose}
					onChange={event => onBasicFieldChange("purpose", event.target.value)}
					placeholder="Purpose"
					className="w-full rounded-md border px-3 py-2 text-sm"
					rows={3}
				/>
				<input
					value={basicForm.entityName}
					onChange={event => onBasicFieldChange("entityName", event.target.value)}
					placeholder="Entity Name"
					className="w-full rounded-md border px-3 py-2 text-sm"
				/>
				<select
					value={basicForm.fundCluster}
					onChange={event => onBasicFieldChange("fundCluster", event.target.value)}
					className="w-full rounded-md border px-3 py-2 text-sm"
				>
					<option value="">Select fund cluster (required)</option>
					<option>Regular Agency Fund</option>
					<option>Trust Fund</option>
					<option>Special Account</option>
				</select>
				<div className="grid gap-2 md:grid-cols-2">
					<select
						value={basicForm.fundSource}
						onChange={event => onBasicFieldChange("fundSource", event.target.value)}
						className="w-full rounded-md border px-3 py-2 text-sm"
					>
						<option value="">Select fund source (required)</option>
						<option>MOOE</option>
						<option>Capital Outlay</option>
					</select>
					<select
						value={basicForm.fundType}
						onChange={event => onBasicFieldChange("fundType", event.target.value)}
						className="w-full rounded-md border px-3 py-2 text-sm"
					>
						<option value="">Select fund type (required)</option>
						<option>General Fund</option>
						<option>Special Purpose Fund</option>
					</select>
				</div>
				<div className="grid gap-2 md:grid-cols-2">
					<input
						value={basicForm.officeSection}
						onChange={event => onBasicFieldChange("officeSection", event.target.value)}
						placeholder="Office/Section"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
					<input
						value={basicForm.responsibilityCenterCode}
						onChange={event => onBasicFieldChange("responsibilityCenterCode", event.target.value)}
						placeholder="Responsibility Center Code"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>
				<div className="grid gap-2 md:grid-cols-2">
					<input
						value={basicForm.requestedBy}
						onChange={event => onBasicFieldChange("requestedBy", event.target.value)}
						placeholder="Requested By"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
					<input
						value={basicForm.designation}
						onChange={event => onBasicFieldChange("designation", event.target.value)}
						placeholder="Designation"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>
				<input
					value={basicForm.approvedBy}
					onChange={event => onBasicFieldChange("approvedBy", event.target.value)}
					placeholder="Approved By"
					className="w-full rounded-md border px-3 py-2 text-sm"
				/>
			</TabsContent>

			<TabsContent value="items" className="mt-4 space-y-3">
				<div className="overflow-x-auto rounded-md border">
					<table className="min-w-full border-collapse text-xs">
						<thead className="dark:bg-muted/35 bg-gray-50">
							<tr>
								<th className="border p-2 text-left">Stock/Property No.</th>
								<th className="border p-2 text-left">Unit</th>
								<th className="border p-2 text-left">Description</th>
								<th className="border p-2 text-right">Qty</th>
								<th className="border p-2 text-right">Unit Cost</th>
								<th className="border p-2 text-right">Total</th>
								<th className="border p-2 text-left">Action</th>
							</tr>
						</thead>
						<tbody>
							{items.map(item => (
								<tr key={item.id}>
									<td className="border p-2">{item.stockNo}</td>
									<td className="border p-2">{item.unit}</td>
									<td className="border p-2">{item.description}</td>
									<td className="border p-2 text-right">{item.quantity}</td>
									<td className="border p-2 text-right">
										{formatCurrency(Number(item.unitCost) || 0)}
									</td>
									<td className="border p-2 text-right">
										{formatCurrency((Number(item.quantity) || 0) * (Number(item.unitCost) || 0))}
									</td>
									<td className="border p-2">
										<button
											onClick={() => onRemoveItem(item.id)}
											className="rounded border px-2 py-1 text-xs"
										>
											Remove
										</button>
									</td>
								</tr>
							))}
							{items.length === 0 && (
								<tr>
									<td className="text-muted-foreground border p-3 text-center" colSpan={7}>
										No items added yet.
									</td>
								</tr>
							)}
						</tbody>
					</table>
				</div>

				<div className="mb-3 flex items-center gap-2">
					<label className="flex items-center gap-2 text-sm">
						<input
							type="checkbox"
							checked={itemDraft.useManualEntry}
							onChange={e => onItemDraftFieldChange("useManualEntry", e.target.checked)}
							className="h-4 w-4"
						/>
						<span className="text-muted-foreground font-medium">Manual Entry (Skip Catalog)</span>
					</label>
				</div>

				{!itemDraft.useManualEntry ? (
					<div className="grid gap-2 md:grid-cols-3">
						<select
							value={itemDraft.itemId}
							onChange={event => onItemDraftFieldChange("itemId", event.target.value)}
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
							disabled={itemsLoading}
						>
							<option value="">
								{itemsLoading ? "Loading items..." : "-- Select Item from Catalog --"}
							</option>
							{catalogItems.map(item => (
								<option key={item.id} value={item.id}>
									{item.stockNo} - {item.description} ({item.unit}) [{item.category}]
								</option>
							))}
						</select>
						<input
							type="number"
							min={1}
							value={itemDraft.quantity}
							onChange={event => onItemDraftFieldChange("quantity", event.target.value)}
							placeholder="Qty"
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>
				) : (
					<div className="grid gap-2 md:grid-cols-5">
						<input
							value={itemDraft.stockNo}
							onChange={event => onItemDraftFieldChange("stockNo", event.target.value)}
							placeholder="Stock/Property No."
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<input
							value={itemDraft.unit}
							onChange={event => onItemDraftFieldChange("unit", event.target.value)}
							placeholder="Unit"
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<input
							value={itemDraft.description}
							onChange={event => onItemDraftFieldChange("description", event.target.value)}
							placeholder="Description"
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<input
							type="number"
							min={1}
							value={itemDraft.quantity}
							onChange={event => onItemDraftFieldChange("quantity", event.target.value)}
							placeholder="Qty"
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<input
							type="number"
							min={0}
							value={itemDraft.unitCost}
							onChange={event => onItemDraftFieldChange("unitCost", event.target.value)}
							placeholder="Unit Cost"
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>
				)}
				<button onClick={onAddItem} className="bg-primary rounded-md px-3 py-2 text-sm text-white">
					Add Item
				</button>
			</TabsContent>
		</Tabs>
	)
}
