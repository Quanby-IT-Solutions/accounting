"use client"

import { useEffect, useMemo, useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type InventoryStatus = "In Stock" | "Low Stock" | "Out of Stock"

type InventoryItem = {
	id: string
	itemCode: string
	product: string
	category: string
	uom: string
	warehouse: string
	quantity: number
	minStock: number
	status: InventoryStatus
	updatedAt: string
}

type TransactionType = "Receipt" | "Issue" | "Adjustment"
type AdjustmentMode = "Increase" | "Decrease"

type StockTransaction = {
	id: string
	date: string
	itemCode: string
	transactionType: TransactionType
	adjustmentMode?: AdjustmentMode
	quantity: number
	referenceDoc: string
	enteredBy: string
	backdatedOverrideReason?: string
	resultingQty: number
}

const INITIAL_ITEMS: InventoryItem[] = [
	{
		id: "1",
		itemCode: "INV-0004",
		product: "Bond Paper A4",
		category: "Office Supplies",
		uom: "Ream",
		warehouse: "WH-A",
		quantity: 500,
		minStock: 120,
		status: "In Stock",
		updatedAt: "2026-06-12T09:30:00",
	},
	{
		id: "2",
		itemCode: "INV-0010",
		product: "Printer Ink",
		category: "ICT Supplies",
		uom: "Cartridge",
		warehouse: "WH-A",
		quantity: 118,
		minStock: 60,
		status: "In Stock",
		updatedAt: "2026-06-12T09:35:00",
	},
	{
		id: "3",
		itemCode: "INV-0042",
		product: "Stapler Pin #10",
		category: "Office Supplies",
		uom: "Box",
		warehouse: "WH-B",
		quantity: 40,
		minStock: 50,
		status: "Low Stock",
		updatedAt: "2026-06-12T09:40:00",
	},
]

const INITIAL_TRANSACTIONS: StockTransaction[] = [
	{
		id: "TXN-0001",
		date: "2026-06-10",
		itemCode: "INV-0004",
		transactionType: "Receipt",
		quantity: 200,
		referenceDoc: "DR-2026-0041",
		enteredBy: "warehouse.staff",
		resultingQty: 500,
	},
	{
		id: "TXN-0002",
		date: "2026-06-11",
		itemCode: "INV-0042",
		transactionType: "Issue",
		quantity: 10,
		referenceDoc: "RIS-2026-0112",
		enteredBy: "warehouse.staff",
		resultingQty: 40,
	},
]

function computeStatus(quantity: number, minStock: number): InventoryStatus {
	if (quantity <= 0) return "Out of Stock"
	if (quantity <= minStock) return "Low Stock"
	return "In Stock"
}

function statusClassName(status: InventoryStatus) {
	if (status === "In Stock") return "bg-emerald-100 text-emerald-700"
	if (status === "Low Stock") return "bg-amber-100 text-amber-700"
	return "bg-rose-100 text-rose-700"
}

export default function Page() {
	const { value: items, setValue: setItems } = useGamCollectionState<InventoryItem[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "items",
		initialValue: INITIAL_ITEMS,
	})
	const { value: transactions, setValue: setTransactions } = useGamCollectionState<StockTransaction[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "transactions",
		initialValue: INITIAL_TRANSACTIONS,
	})
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [search, setSearch] = useState("")
	const [warehouseFilter, setWarehouseFilter] = useState("All")
	const [transactionFilter, setTransactionFilter] = useState<TransactionType | "All">("All")
	const [itemsPage, setItemsPage] = useState(1)
	const [transactionsPage, setTransactionsPage] = useState(1)
	const { value: exportTrail, setValue: setExportTrail } = useGamCollectionState<string[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "export-trail",
		initialValue: [],
	})
	const [form, setForm] = useState({
		itemCode: INITIAL_ITEMS[0]?.itemCode ?? "",
		transactionType: "Receipt" as TransactionType,
		adjustmentMode: "Increase" as AdjustmentMode,
		quantity: "1",
		date: new Date().toISOString().slice(0, 10),
		referenceDoc: "",
		backdatedOverrideReason: "",
	})

	const visibleItems = useMemo(() => {
		return items.filter(item => {
			const matchedWarehouse = warehouseFilter === "All" || item.warehouse === warehouseFilter
			const text = `${item.itemCode} ${item.product} ${item.category}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedWarehouse && matchedSearch
		})
	}, [items, search, warehouseFilter])

	const visibleTransactions = useMemo(() => {
		return transactions.filter(item => transactionFilter === "All" || item.transactionType === transactionFilter)
	}, [transactions, transactionFilter])
	const pageSize = 8
	const itemsTotalPages = Math.max(1, Math.ceil(visibleItems.length / pageSize))
	const paginatedItems = useMemo(() => {
		const start = (itemsPage - 1) * pageSize
		return visibleItems.slice(start, start + pageSize)
	}, [visibleItems, itemsPage])
	const transactionsTotalPages = Math.max(1, Math.ceil(visibleTransactions.length / pageSize))
	const paginatedTransactions = useMemo(() => {
		const start = (transactionsPage - 1) * pageSize
		return visibleTransactions.slice(start, start + pageSize)
	}, [visibleTransactions, transactionsPage])
	useEffect(() => {
		if (itemsPage > itemsTotalPages) setItemsPage(itemsTotalPages)
	}, [itemsPage, itemsTotalPages])
	useEffect(() => {
		if (transactionsPage > transactionsTotalPages) setTransactionsPage(transactionsTotalPages)
	}, [transactionsPage, transactionsTotalPages])

	const totalStockValue = useMemo(() => items.reduce((sum, item) => sum + item.quantity, 0), [items])
	const selectedItem = useMemo(() => items.find(entry => entry.itemCode === form.itemCode), [items, form.itemCode])

	function postTransaction() {
		setError(null)

		const item = items.find(entry => entry.itemCode === form.itemCode)
		if (!item) {
			setError("Selected item does not exist.")
			return false
		}
		if (form.referenceDoc.trim().length === 0) {
			setError("Reference document is required for posting.")
			return false
		}

		const quantity = Number(form.quantity)
		if (!Number.isFinite(quantity) || quantity <= 0) {
			setError("Quantity must be greater than zero.")
			return false
		}

		const today = new Date().toISOString().slice(0, 10)
		const isBackdated = form.date < today
		if (isBackdated && form.backdatedOverrideReason.trim().length < 5) {
			setError("Backdated entries require an override reason (minimum 5 characters).")
			return false
		}

		let delta = 0
		if (form.transactionType === "Receipt") {
			delta = quantity
		} else if (form.transactionType === "Issue") {
			delta = -quantity
		} else {
			delta = form.adjustmentMode === "Increase" ? quantity : -quantity
		}

		const resultingQty = item.quantity + delta
		if (resultingQty < 0) {
			setError("Posting blocked: negative stock is not allowed.")
			return false
		}

		setItems(prev =>
			prev.map(entry => {
				if (entry.itemCode !== form.itemCode) return entry
				return {
					...entry,
					quantity: resultingQty,
					status: computeStatus(resultingQty, entry.minStock),
					updatedAt: new Date().toISOString(),
				}
			}),
		)

		const transactionId = `TXN-${String(transactions.length + 1).padStart(4, "0")}`
		setTransactions(prev => [
			{
				id: transactionId,
				date: form.date,
				itemCode: form.itemCode,
				transactionType: form.transactionType,
				adjustmentMode: form.transactionType === "Adjustment" ? form.adjustmentMode : undefined,
				quantity,
				referenceDoc: form.referenceDoc.trim(),
				enteredBy: "warehouse.staff",
				backdatedOverrideReason: isBackdated ? form.backdatedOverrideReason.trim() : undefined,
				resultingQty,
			},
			...prev,
		])

		setForm(prev => ({
			...prev,
			quantity: "1",
			referenceDoc: "",
			backdatedOverrideReason: "",
		}))

		return true
	}

	function logExport(format: "PDF" | "XLSX") {
		setExportTrail(prev => [
			`${new Date().toISOString()} | ${format} | items=${visibleItems.length} | txns=${visibleTransactions.length}`,
			...prev,
		])
	}

	return (
		<PsmsModulePage
			title="Inventory Item"
			description="Inventory item registry and stock movement posting with reference-document traceability and policy controls."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create Inventory Transaction"
					onCreate={() => setIsCreateOpen(true)}
					storyTitle="Inventory Item User Stories"
					story="As a Supply Officer, I want to monitor inventory rows with search and warehouse filter so stock records stay report-ready and traceable."
					regulatoryBasis="GAM inventory controls and Stock Card integrity requirements."
					acceptanceChecks={[
						"Search and warehouse filter are displayed above the inventory table.",
						"Inventory list is shown in table format with stock status and update trail.",
						"Create transaction is triggered from the header and modal form preview.",
					]}
				/>
			}
		>
			<div className="space-y-4">
				<div className="rounded-lg border bg-white p-4">
					<div className="mb-3 flex flex-wrap gap-2">
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search item code/product/category"
							className="min-w-72 rounded-md border px-3 py-2 text-sm"
						/>
						<select
							value={warehouseFilter}
							onChange={event => setWarehouseFilter(event.target.value)}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="All">All Warehouses</option>
							<option value="WH-A">WH-A</option>
							<option value="WH-B">WH-B</option>
						</select>
					</div>
					<div className="overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">Item</th>
									<th className="px-3 py-2 text-left">Category</th>
									<th className="px-3 py-2 text-left">Warehouse</th>
									<th className="px-3 py-2 text-right">Quantity</th>
									<th className="px-3 py-2 text-right">Min</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Updated</th>
								</tr>
							</thead>
							<tbody>
								{paginatedItems.map(item => (
									<tr key={item.id} className="border-b">
										<td className="px-3 py-2">
											<p>{item.product}</p>
											<p className="text-xs text-muted-foreground">
												{item.itemCode} • {item.uom}
											</p>
										</td>
										<td className="px-3 py-2">{item.category}</td>
										<td className="px-3 py-2">{item.warehouse}</td>
										<td className="px-3 py-2 text-right">{item.quantity}</td>
										<td className="px-3 py-2 text-right">{item.minStock}</td>
										<td className="px-3 py-2">
											<span className={`inline-flex rounded-full px-2 py-0.5 text-xs ${statusClassName(item.status)}`}>
												{item.status}
											</span>
										</td>
										<td className="px-3 py-2 text-xs text-muted-foreground">{item.updatedAt.slice(0, 16).replace("T", " ")}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
					<ModulePagination page={itemsPage} totalPages={itemsTotalPages} onPageChange={setItemsPage} />
					<p className="mt-3 text-xs text-muted-foreground">Visible stock units total: {totalStockValue}</p>
				</div>

				<div className="grid gap-4 lg:grid-cols-2">
					<div className="rounded-lg border bg-white p-4">
						<div className="mb-3 flex items-center justify-between">
							<h2 className="text-sm font-semibold">Movement History</h2>
							<select
								value={transactionFilter}
								onChange={event => setTransactionFilter(event.target.value as TransactionType | "All")}
								className="rounded-md border px-2 py-1 text-xs"
							>
								<option value="All">All</option>
								<option value="Receipt">Receipt</option>
								<option value="Issue">Issue</option>
								<option value="Adjustment">Adjustment</option>
							</select>
						</div>
						<div className="max-h-72 overflow-y-auto text-xs">
							{paginatedTransactions.map(entry => (
								<div key={entry.id} className="mb-2 rounded-md border p-2">
									<p className="font-medium">
										{entry.id} • {entry.transactionType}
										{entry.adjustmentMode ? ` (${entry.adjustmentMode})` : ""}
									</p>
									<p className="text-muted-foreground">
										{entry.date} • {entry.itemCode} • Qty {entry.quantity} • Result {entry.resultingQty}
									</p>
									<p className="text-muted-foreground">Ref: {entry.referenceDoc}</p>
									<p className="text-muted-foreground">User: {entry.enteredBy}</p>
									{entry.backdatedOverrideReason && (
										<p className="text-amber-700">Backdated reason: {entry.backdatedOverrideReason}</p>
									)}
								</div>
							))}
						</div>
						<ModulePagination
							page={transactionsPage}
							totalPages={transactionsTotalPages}
							onPageChange={setTransactionsPage}
							className="mt-3"
						/>
					</div>

					<div className="rounded-lg border bg-white p-4">
						<h2 className="mb-3 text-sm font-semibold">Export Audit Trail</h2>
						<div className="space-y-2 text-xs">
							{exportTrail.length === 0 && <p className="text-muted-foreground">No exports yet.</p>}
							{exportTrail.map(entry => (
								<div key={entry} className="rounded-md border p-2 text-muted-foreground">
									{entry}
								</div>
							))}
						</div>
					</div>
				</div>
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Create Inventory Transaction"
				description="Left side is transaction form, right side is stock movement preview."
				createLabel="Post Transaction"
				error={error}
				onCreate={() => {
					if (postTransaction()) {
						setIsCreateOpen(false)
					}
				}}
				form={
					<div className="grid gap-2 md:grid-cols-2">
						<select
							value={form.itemCode}
							onChange={event => setForm(prev => ({ ...prev, itemCode: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
						>
							{items.map(item => (
								<option key={item.itemCode} value={item.itemCode}>
									{item.itemCode} - {item.product}
								</option>
							))}
						</select>
						<select
							value={form.transactionType}
							onChange={event => setForm(prev => ({ ...prev, transactionType: event.target.value as TransactionType }))}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="Receipt">Receipt</option>
							<option value="Issue">Issue</option>
							<option value="Adjustment">Adjustment</option>
						</select>
						{form.transactionType === "Adjustment" && (
							<select
								value={form.adjustmentMode}
								onChange={event => setForm(prev => ({ ...prev, adjustmentMode: event.target.value as AdjustmentMode }))}
								className="rounded-md border px-3 py-2 text-sm"
							>
								<option value="Increase">Increase</option>
								<option value="Decrease">Decrease</option>
							</select>
						)}
						<input
							type="number"
							min={1}
							value={form.quantity}
							onChange={event => setForm(prev => ({ ...prev, quantity: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Quantity"
						/>
						<input
							type="date"
							value={form.date}
							onChange={event => setForm(prev => ({ ...prev, date: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<input
							value={form.referenceDoc}
							onChange={event => setForm(prev => ({ ...prev, referenceDoc: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Reference doc (RIS/DR/ADJ)"
						/>
						<input
							value={form.backdatedOverrideReason}
							onChange={event => setForm(prev => ({ ...prev, backdatedOverrideReason: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
							placeholder="Backdated override reason (if date is before today)"
						/>
					</div>
				}
				preview={
					<div className="rounded-md border bg-white p-6">
						<h4 className="text-center text-2xl font-semibold tracking-wide">INVENTORY MOVEMENT</h4>
						<div className="mt-4 grid gap-2 border p-3 text-xs md:grid-cols-2">
							<p>
								<span className="font-semibold">Transaction No:</span> TXN-{String(transactions.length + 1).padStart(4, "0")}
							</p>
							<p>
								<span className="font-semibold">Date:</span> {form.date || "-"}
							</p>
							<p>
								<span className="font-semibold">Item:</span> {selectedItem?.product ?? "-"}
							</p>
							<p>
								<span className="font-semibold">Item Code:</span> {form.itemCode || "-"}
							</p>
							<p>
								<span className="font-semibold">Type:</span> {form.transactionType}
							</p>
							<p>
								<span className="font-semibold">Quantity:</span> {form.quantity || "0"}
							</p>
							<p className="md:col-span-2">
								<span className="font-semibold">Reference:</span> {form.referenceDoc || "-"}
							</p>
							<p className="md:col-span-2 text-muted-foreground">
								Current On-Hand: {selectedItem?.quantity ?? 0} {selectedItem?.uom ?? ""}
							</p>
						</div>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
