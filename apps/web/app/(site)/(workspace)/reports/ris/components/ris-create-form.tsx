"use client"

import type { ReactNode } from "react"
import { Delete02Icon, PlusSignIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Switch } from "@/core/components/ui/switch"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"

import type { RisBasicForm, RisItem, RisItemDraft } from "../types"

type InventoryOption = {
	id: string
	itemCode: string
	description: string
	category: string
	uom: string
	quantity: number
	stockStatus: string
}

type StockCardDoc = {
	id: number
	stockCardNo: string
	itemCode: string
	warehouse: string
	receiptQty: string | number
	issueQty: string | number
	balanceQty: string | number
	referenceDoc?: string | null
	transactionDate?: string | null
	status?: string | null
	updatedAt?: string | null
}

type RelatedDoc = {
	id: string
	docNo: string
	itemCode: string
	description: string
	status: string
	updatedAt: string
}

type SpcDoc = {
	id: string
	spcNo: string
	itemCode: string
	itemName: string
	description: string
	status: string
	updatedAt: string
}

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
	inventoryItems?: InventoryOption[]
	stockCardDocs?: StockCardDoc[]
	spcDocs?: SpcDoc[]
	splcDocs?: RelatedDoc[]
	propertyCardDocs?: RelatedDoc[]
	ppelcDocs?: RelatedDoc[]
	pickingPlanPanel?: ReactNode
	role?: "enduser" | "supply" | "superadmin"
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
	inventoryItems,
	stockCardDocs,
	spcDocs,
	splcDocs,
	propertyCardDocs,
	ppelcDocs,
	pickingPlanPanel,
	role,
}: RisCreateFormProps) {
	const hasInventory = inventoryItems && inventoryItems.length > 0
	const isEnduser = role === "enduser"
	const selectedInventoryItem =
		inventoryItems?.find(item => item.itemCode === itemDraft.stockNo) ?? null
	const selectedCategory = selectedInventoryItem?.category ?? ""
	const relatedStockCards = (stockCardDocs ?? [])
		.filter(doc => doc.itemCode === itemDraft.stockNo)
		.sort((a, b) => {
			const left = new Date(a.transactionDate ?? a.updatedAt ?? "").getTime()
			const right = new Date(b.transactionDate ?? b.updatedAt ?? "").getTime()
			return right - left
		})
		.slice(0, 5)
	const sortByUpdatedDesc = (left: { updatedAt: string }, right: { updatedAt: string }) =>
		new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime()
	const relatedSpcDocs = (spcDocs ?? [])
		.filter(doc => doc.itemCode === itemDraft.stockNo)
		.sort(sortByUpdatedDesc)
		.slice(0, 5)
	const relatedSplcDocs = (splcDocs ?? [])
		.filter(doc => doc.itemCode === itemDraft.stockNo)
		.sort(sortByUpdatedDesc)
		.slice(0, 5)
	const relatedPropertyCardDocs = (propertyCardDocs ?? [])
		.filter(doc => doc.itemCode === itemDraft.stockNo)
		.sort(sortByUpdatedDesc)
		.slice(0, 5)
	const relatedPpelcDocs = (ppelcDocs ?? [])
		.filter(doc => doc.itemCode === itemDraft.stockNo)
		.sort(sortByUpdatedDesc)
		.slice(0, 5)

	const renderGenericDocsTable = (
		title: string,
		docs: Array<{
			id: string
			docNo: string
			description: string
			status: string
			updatedAt: string
		}>,
		emptyMessage: string,
		pageHref: string
	) => (
		<div className="space-y-2">
			<div className="flex items-center justify-between gap-2">
				<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">{title}</p>
				<a
					href={pageHref}
					target="_blank"
					rel="noreferrer"
					className="text-[11px] font-medium text-blue-600 underline dark:text-blue-400"
				>
					View All
				</a>
			</div>
			<div className="bg-background overflow-x-auto rounded-md border">
				<Table sizing="natural">
					<TableHeader>
						<TableRow className="bg-muted">
							<TableHead className="text-[11px]">Doc No.</TableHead>
							<TableHead className="text-[11px]">Description</TableHead>
							<TableHead className="text-[11px]">Status</TableHead>
							<TableHead className="text-[11px]">Updated</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{docs.length > 0 ? (
							docs.map(doc => (
								<TableRow key={doc.id}>
									<TableCell className="text-[11px]">{doc.docNo}</TableCell>
									<TableCell className="text-[11px]">{doc.description || "—"}</TableCell>
									<TableCell className="text-[11px]">{doc.status || "—"}</TableCell>
									<TableCell className="text-[11px]">
										{doc.updatedAt ? new Date(doc.updatedAt).toLocaleDateString("en-PH") : "—"}
									</TableCell>
								</TableRow>
							))
						) : (
							<TableRow>
								<TableCell
									colSpan={4}
									className="text-muted-foreground h-10 text-center text-[11px]"
								>
									{emptyMessage}
								</TableCell>
							</TableRow>
						)}
					</TableBody>
				</Table>
			</div>
		</div>
	)

	function handleInventorySelect(itemCode: string) {
		if (!inventoryItems) return
		const selected = inventoryItems.find(item => item.itemCode === itemCode)
		if (!selected) {
			onItemDraftFieldChange("stockNo", itemCode)
			return
		}
		onItemDraftFieldChange("stockNo", selected.itemCode)
		onItemDraftFieldChange("unit", selected.uom)
		onItemDraftFieldChange("description", selected.description)
		onItemDraftFieldChange("stockAvailable", selected.quantity > 0)
	}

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
							<p className="text-muted-foreground text-xs font-medium">Auto-Generated RIS Number</p>
							<p className="text-3xl font-semibold text-slate-700 dark:text-slate-300">{risNo}</p>
						</div>
						{!isEnduser && (
							<button
								onClick={onRefreshRisNo}
								className="bg-background rounded-md border px-3 py-1 text-xs"
							>
								Refresh
							</button>
						)}
					</div>
				</div>

				<div className="grid gap-2 md:grid-cols-2">
					<div className="space-y-1">
						<Label className="text-muted-foreground text-xs">RIS Date</Label>
						<input
							type="date"
							value={basicForm.risDate}
							onChange={event => onBasicFieldChange("risDate", event.target.value)}
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
					{!isEnduser && (
						<div className="space-y-1">
							<Label className="text-muted-foreground text-xs">Issue Date</Label>
							<input
								type="date"
								value={basicForm.issueDate}
								onChange={event => onBasicFieldChange("issueDate", event.target.value)}
								placeholder="Issue Date"
								className="w-full rounded-md border px-3 py-2 text-sm"
							/>
						</div>
					)}
				</div>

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
					<input
						value={basicForm.division}
						onChange={event => onBasicFieldChange("division", event.target.value)}
						placeholder="Division"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
					<input
						value={basicForm.responsibilityCenterCode}
						onChange={event => onBasicFieldChange("responsibilityCenterCode", event.target.value)}
						placeholder="Responsibility Center Code"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
				</div>

				<input
					value={basicForm.officeName}
					onChange={event => onBasicFieldChange("officeName", event.target.value)}
					placeholder="Office"
					className="w-full rounded-md border px-3 py-2 text-sm"
				/>

				<textarea
					value={basicForm.purpose}
					onChange={event => onBasicFieldChange("purpose", event.target.value)}
					placeholder="Purpose"
					className="w-full rounded-md border px-3 py-2 text-sm"
					rows={3}
				/>

				<div className="bg-muted dark:border-border rounded-md border border-slate-200 p-3">
					<div className="mb-2 flex items-center gap-2">
						<p className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
							{isEnduser ? "Requested By" : "Signatories"}
						</p>
						<span className="dark:bg-muted rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">
							Optional
						</span>
					</div>
					<div className="grid gap-2 md:grid-cols-2">
						<input
							value={basicForm.requestedByName}
							onChange={event => onBasicFieldChange("requestedByName", event.target.value)}
							placeholder="Requested by"
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
						<input
							value={basicForm.requestedByDesignation}
							onChange={event => onBasicFieldChange("requestedByDesignation", event.target.value)}
							placeholder="Designation (Requested by)"
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
						<input
							type="date"
							value={basicForm.requestedByDate || ""}
							onChange={event => onBasicFieldChange("requestedByDate", event.target.value)}
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
					{!isEnduser && (
						<>
							<div className="mt-2 grid gap-2 md:grid-cols-2">
								<input
									value={basicForm.approvedByName}
									onChange={event => onBasicFieldChange("approvedByName", event.target.value)}
									placeholder="Approved by"
									className="w-full rounded-md border px-3 py-2 text-sm"
								/>
								<input
									value={basicForm.approvedByDesignation}
									onChange={event =>
										onBasicFieldChange("approvedByDesignation", event.target.value)
									}
									placeholder="Designation (Approved by)"
									className="w-full rounded-md border px-3 py-2 text-sm"
								/>
								<input
									type="date"
									value={basicForm.approvedByDate || ""}
									onChange={event => onBasicFieldChange("approvedByDate", event.target.value)}
									className="w-full rounded-md border px-3 py-2 text-sm"
								/>
							</div>
							<div className="mt-2 grid gap-2 md:grid-cols-2">
								<input
									value={basicForm.issuedByName}
									onChange={event => onBasicFieldChange("issuedByName", event.target.value)}
									placeholder="Issued by"
									className="w-full rounded-md border px-3 py-2 text-sm"
								/>
								<input
									value={basicForm.issuedByDesignation}
									onChange={event => onBasicFieldChange("issuedByDesignation", event.target.value)}
									placeholder="Designation (Issued by)"
									className="w-full rounded-md border px-3 py-2 text-sm"
								/>
								<input
									type="date"
									value={basicForm.issuedByDate || ""}
									onChange={event => onBasicFieldChange("issuedByDate", event.target.value)}
									className="w-full rounded-md border px-3 py-2 text-sm"
								/>
							</div>
							<div className="mt-2 grid gap-2 md:grid-cols-2">
								<input
									value={basicForm.receivedByName}
									onChange={event => onBasicFieldChange("receivedByName", event.target.value)}
									placeholder="Received by"
									className="w-full rounded-md border px-3 py-2 text-sm"
								/>
								<input
									value={basicForm.receivedByDesignation}
									onChange={event =>
										onBasicFieldChange("receivedByDesignation", event.target.value)
									}
									placeholder="Designation (Received by)"
									className="w-full rounded-md border px-3 py-2 text-sm"
								/>
								<input
									type="date"
									value={basicForm.receivedByDate || ""}
									onChange={event => onBasicFieldChange("receivedByDate", event.target.value)}
									className="w-full rounded-md border px-3 py-2 text-sm"
								/>
							</div>
						</>
					)}
				</div>
			</TabsContent>

			<TabsContent value="items" className="mt-4 space-y-4">
				<div className="border-border overflow-hidden rounded-lg border">
					<Table sizing="natural">
						<TableHeader>
							{isEnduser ? (
								<TableRow className="bg-muted/50">
									<TableHead colSpan={5} className="border-border border-r text-xs font-semibold">
										Requisition
									</TableHead>
									<TableHead className="text-xs font-semibold">Action</TableHead>
								</TableRow>
							) : (
								<TableRow className="bg-muted/50">
									<TableHead colSpan={5} className="border-border border-r text-xs font-semibold">
										Requisition
									</TableHead>
									<TableHead className="border-border border-r text-center text-xs font-semibold">
										Stock Available?
									</TableHead>
									<TableHead colSpan={2} className="border-border border-r text-xs font-semibold">
										Issue
									</TableHead>
									<TableHead className="border-border border-r text-center text-xs font-semibold">
										Picking
									</TableHead>
									<TableHead className="text-xs font-semibold">Action</TableHead>
								</TableRow>
							)}
							{isEnduser ? (
								<TableRow className="bg-muted/30">
									<TableHead className="text-xs">Line</TableHead>
									<TableHead className="text-xs">Stock No.</TableHead>
									<TableHead className="text-xs">Unit</TableHead>
									<TableHead className="text-xs">Description</TableHead>
									<TableHead className="border-border border-r text-right text-xs">Qty</TableHead>
									<TableHead className="w-17.5 text-xs" />
								</TableRow>
							) : (
								<TableRow className="bg-muted/30">
									<TableHead className="text-xs">Line</TableHead>
									<TableHead className="text-xs">Stock No.</TableHead>
									<TableHead className="text-xs">Unit</TableHead>
									<TableHead className="text-xs">Description</TableHead>
									<TableHead className="border-border border-r text-right text-xs">Qty</TableHead>
									<TableHead className="border-border border-r text-center text-xs">
										Yes / No
									</TableHead>
									<TableHead className="text-right text-xs">Qty</TableHead>
									<TableHead className="border-border border-r text-xs">Remarks</TableHead>
									<TableHead className="border-border border-r text-center text-xs">
										Criteria
									</TableHead>
									<TableHead className="w-17.5 text-xs" />
								</TableRow>
							)}
						</TableHeader>
						<TableBody>
							{items.map(item => (
								<TableRow key={item.id}>
									<TableCell className="text-xs">{item.lineNo}</TableCell>
									<TableCell className="text-xs">{item.stockNo}</TableCell>
									<TableCell className="text-xs">{item.unit}</TableCell>
									<TableCell className="text-xs">{item.description}</TableCell>
									<TableCell className="border-border border-r text-right text-xs">
										{item.requestedQty}
									</TableCell>
									{!isEnduser && (
										<>
											<TableCell className="border-border border-r text-center">
												<Badge
													variant={item.stockAvailable ? "default" : "secondary"}
													className="text-[10px]"
												>
													{item.stockAvailable ? "Yes" : "No"}
												</Badge>
											</TableCell>
											<TableCell className="text-right text-xs">{item.issuedQty}</TableCell>
											<TableCell className="border-border border-r text-xs">
												{item.remarks || "—"}
											</TableCell>
											<TableCell className="border-border border-r text-center">
												{item.pickingCriteria ? (
													<span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-medium text-violet-800 dark:bg-violet-950/40 dark:text-violet-300">
														{item.pickingCriteria}
													</span>
												) : (
													<span className="text-[10px] text-slate-400">Auto</span>
												)}
											</TableCell>
										</>
									)}
									<TableCell>
										<Button variant="ghost" size="icon-xs" onClick={() => onRemoveItem(item.id)}>
											<HugeiconsIcon icon={Delete02Icon} size={14} className="text-destructive" />
										</Button>
									</TableCell>
								</TableRow>
							))}
							{items.length === 0 && (
								<TableRow>
									<TableCell
										colSpan={isEnduser ? 6 : 10}
										className="text-muted-foreground h-16 text-center text-xs"
									>
										No items added yet. Use the form below to add line items.
									</TableCell>
								</TableRow>
							)}
						</TableBody>
					</Table>
				</div>

				<div className="space-y-3 rounded-lg border border-dashed p-4">
					<div className="flex items-center justify-between">
						<p className="text-muted-foreground text-xs font-medium">Add New Item</p>
						<p className="text-[10px] text-blue-600 dark:text-blue-400">
							💡 Items with batches will use picking criteria
						</p>
					</div>
					<div className="space-y-1">
						<Label className="text-muted-foreground text-xs">
							{hasInventory ? "Select Item from Inventory" : "Stock No."}
						</Label>
						{hasInventory ? (
							<select
								value={itemDraft.stockNo}
								onChange={event => handleInventorySelect(event.target.value)}
								className="w-full rounded-md border px-3 py-2 text-sm"
							>
								<option value="">— Select an inventory item —</option>
								{inventoryItems.map(item => (
									<option key={item.id} value={item.itemCode} disabled={item.quantity <= 0}>
										{item.itemCode} — {item.description} ({item.quantity} {item.uom}
										{item.quantity <= 0
											? " · Out of Stock"
											: item.stockStatus === "Low Stock"
												? " · Low Stock"
												: ""}
										)
									</option>
								))}
							</select>
						) : (
							<Input
								value={itemDraft.stockNo}
								onChange={event => onItemDraftFieldChange("stockNo", event.target.value)}
								placeholder="e.g. 101-01"
							/>
						)}
					</div>

					{isEnduser && itemDraft.stockNo.trim().length > 0 && (
						<div className="bg-muted dark:border-border space-y-2 rounded-md border border-slate-200 p-3">
							<div className="space-y-0.5">
								<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
									Related Item Documents
								</p>
								<p className="text-[11px] text-slate-500 dark:text-slate-400">
									Item: {itemDraft.stockNo}
									{selectedInventoryItem ? ` — ${selectedInventoryItem.description}` : ""}
									{selectedCategory ? ` · ${selectedCategory}` : ""}
								</p>
							</div>

							{(selectedCategory === "Supplies" || selectedCategory.length === 0) && (
								<div className="space-y-2">
									<div className="flex items-center justify-between gap-2">
										<p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
											Stock Card Documents
										</p>
										<a
											href="/reports/stock-card"
											target="_blank"
											rel="noreferrer"
											className="text-[11px] font-medium text-blue-600 underline dark:text-blue-400"
										>
											View All
										</a>
									</div>
									<div className="bg-background overflow-x-auto rounded-md border">
										<Table sizing="natural">
											<TableHeader>
												<TableRow className="bg-muted">
													<TableHead className="text-[11px]">Stock Card No.</TableHead>
													<TableHead className="text-[11px]">Date</TableHead>
													<TableHead className="text-[11px]">Reference</TableHead>
													<TableHead className="text-right text-[11px]">Receipt</TableHead>
													<TableHead className="text-right text-[11px]">Issue</TableHead>
													<TableHead className="text-right text-[11px]">Balance</TableHead>
												</TableRow>
											</TableHeader>
											<TableBody>
												{relatedStockCards.length > 0 ? (
													relatedStockCards.map(doc => (
														<TableRow key={doc.id}>
															<TableCell className="text-[11px]">{doc.stockCardNo}</TableCell>
															<TableCell className="text-[11px]">
																{doc.transactionDate
																	? new Date(doc.transactionDate).toLocaleDateString("en-PH")
																	: "—"}
															</TableCell>
															<TableCell className="text-[11px]">
																{doc.referenceDoc || "—"}
															</TableCell>
															<TableCell className="text-right text-[11px]">
																{doc.receiptQty}
															</TableCell>
															<TableCell className="text-right text-[11px]">
																{doc.issueQty}
															</TableCell>
															<TableCell className="text-right text-[11px]">
																{doc.balanceQty}
															</TableCell>
														</TableRow>
													))
												) : (
													<TableRow>
														<TableCell
															colSpan={6}
															className="text-muted-foreground h-10 text-center text-[11px]"
														>
															No Stock Card documents yet for this item.
														</TableCell>
													</TableRow>
												)}
											</TableBody>
										</Table>
									</div>
								</div>
							)}

							{selectedCategory === "Semi-Expendable" && (
								<>
									{renderGenericDocsTable(
										"Semi-Expendable Property Card (SPC)",
										relatedSpcDocs.map(doc => ({
											id: doc.id,
											docNo: doc.spcNo,
											description: doc.description || doc.itemName,
											status: doc.status,
											updatedAt: doc.updatedAt,
										})),
										"No SPC documents yet for this item.",
										"/reports/spc"
									)}
									{renderGenericDocsTable(
										"Semi-Expendable Property Ledger Card (SPLC)",
										relatedSplcDocs,
										"No SPLC documents yet for this item.",
										"/reports/splc"
									)}
								</>
							)}

							{selectedCategory === "PPE" && (
								<>
									{renderGenericDocsTable(
										"Property Card",
										relatedPropertyCardDocs,
										"No Property Card documents yet for this item.",
										"/reports/property-card"
									)}
									{renderGenericDocsTable(
										"PPE Ledger Card (PPELC)",
										relatedPpelcDocs,
										"No PPELC documents yet for this item.",
										"/reports/ppelc"
									)}
								</>
							)}
						</div>
					)}

					<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
						<div className="space-y-1">
							<Label htmlFor="ris-unit" className="text-muted-foreground text-xs">
								Unit
							</Label>
							<Input
								id="ris-unit"
								value={itemDraft.unit}
								onChange={event => onItemDraftFieldChange("unit", event.target.value)}
								placeholder="e.g. pcs, box"
								readOnly={hasInventory && itemDraft.stockNo.length > 0}
								className={hasInventory && itemDraft.stockNo.length > 0 ? "bg-muted/40" : ""}
							/>
						</div>
						<div className="space-y-1 sm:col-span-2">
							<Label htmlFor="ris-desc" className="text-muted-foreground text-xs">
								Description
							</Label>
							<Input
								id="ris-desc"
								value={itemDraft.description}
								onChange={event => onItemDraftFieldChange("description", event.target.value)}
								placeholder="Item description"
								readOnly={hasInventory && itemDraft.stockNo.length > 0}
								className={hasInventory && itemDraft.stockNo.length > 0 ? "bg-muted/40" : ""}
							/>
						</div>
					</div>

					{isEnduser ? (
						<div className="grid gap-3 sm:grid-cols-2">
							<div className="space-y-1">
								<Label htmlFor="ris-reqQty" className="text-muted-foreground text-xs">
									Requested Qty
								</Label>
								<Input
									id="ris-reqQty"
									type="number"
									min={1}
									value={itemDraft.requestedQty}
									onChange={event => onItemDraftFieldChange("requestedQty", event.target.value)}
									placeholder="1"
								/>
							</div>
						</div>
					) : (
						<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
							<div className="space-y-1">
								<Label htmlFor="ris-reqQty" className="text-muted-foreground text-xs">
									Requested Qty
								</Label>
								<Input
									id="ris-reqQty"
									type="number"
									min={1}
									value={itemDraft.requestedQty}
									onChange={event => onItemDraftFieldChange("requestedQty", event.target.value)}
									placeholder="1"
								/>
							</div>
							<div className="flex items-end gap-3 pb-0.5">
								<div className="flex items-center gap-2">
									<Switch
										id="ris-stockAvail"
										checked={itemDraft.stockAvailable}
										onCheckedChange={checked =>
											onItemDraftFieldChange("stockAvailable", checked as boolean)
										}
									/>
									<Label htmlFor="ris-stockAvail" className="text-xs">
										Stock Available
									</Label>
								</div>
							</div>
							<div className="space-y-1">
								<Label htmlFor="ris-issQty" className="text-muted-foreground text-xs">
									Issued Qty
								</Label>
								<Input
									id="ris-issQty"
									type="number"
									min={0}
									value={itemDraft.issuedQty}
									onChange={event => onItemDraftFieldChange("issuedQty", event.target.value)}
									placeholder="0"
								/>
							</div>
							<div className="space-y-1">
								<Label htmlFor="ris-remarks" className="text-muted-foreground text-xs">
									Remarks
								</Label>
								<Input
									id="ris-remarks"
									value={itemDraft.remarks}
									onChange={event => onItemDraftFieldChange("remarks", event.target.value)}
									placeholder="Optional"
								/>
							</div>
							<div className="space-y-1">
								<Label htmlFor="ris-picking" className="text-muted-foreground text-xs">
									Picking Criteria
									<span className="ml-1 text-[10px] text-blue-600 dark:text-blue-400">
										(batch allocation)
									</span>
								</Label>
								<select
									id="ris-picking"
									value={itemDraft.pickingCriteria}
									onChange={event => onItemDraftFieldChange("pickingCriteria", event.target.value)}
									className="w-full rounded-md border px-3 py-2 text-sm"
								>
									<option value="">Auto (item/rule-based)</option>
									<option value="FIFO">FIFO — Oldest first</option>
									<option value="LIFO">LIFO — Newest first</option>
									<option value="FEFO">FEFO — Expires soonest</option>
								</select>
								<p className="mt-0.5 text-[9px] text-slate-500 dark:text-slate-400">
									{itemDraft.pickingCriteria
										? "Override: uses selected policy"
										: "Auto: uses item or warehouse rule"}
								</p>
							</div>
						</div>
					)}

					<Button onClick={onAddItem} size="sm" className="mt-1">
						<HugeiconsIcon icon={PlusSignIcon} data-icon="inline-start" size={14} />
						Add Item
					</Button>
				</div>

				{!isEnduser && pickingPlanPanel}
			</TabsContent>
		</Tabs>
	)
}
