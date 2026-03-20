"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useMemo, useState } from "react"

import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type Inventory = {
	id: string
	product: string
	propertyCode?: string
	category?: string
	warehouse?: string
	quantity: number
	status?: "In Stock" | "Out of Stock" | "Low Stock"
	dateAdded?: string
}

const INITIAL_INVENTORY: Inventory[] = []

export default function Page() {
	const { value: rows, setValue: setRows } = useGamCollectionState<Inventory[]>({
		moduleKey: "enduser-inventory-items",
		collectionKey: "rows",
		initialValue: INITIAL_INVENTORY,
	})
	const [page] = useState(1)
	const [perPage] = useState(10)
	const [search, setSearch] = useState("")
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [editingId, setEditingId] = useState<string | null>(null)
	const [formError, setFormError] = useState<string | null>(null)
	const [form, setForm] = useState<Inventory>({
		id: "",
		product: "",
		propertyCode: "",
		category: "",
		warehouse: "",
		quantity: 0,
		status: "In Stock",
		dateAdded: "",
	})

	const filteredRows = useMemo(() => {
		const query = search.trim().toLowerCase()
		if (query.length === 0) return rows
		return rows.filter(item => {
			const haystack = `${item.product} ${item.propertyCode ?? ""} ${item.category ?? ""} ${item.warehouse ?? ""}`.toLowerCase()
			return haystack.includes(query)
		})
	}, [rows, search])

	function openCreate() {
		setEditingId(null)
		setForm({
			id: "",
			product: "",
			propertyCode: "",
			category: "",
			warehouse: "",
			quantity: 0,
			status: "In Stock",
			dateAdded: "",
		})
		setFormError(null)
		setIsCreateOpen(true)
	}

	function openEdit(item: Inventory) {
		setEditingId(item.id)
		setForm({
			...item,
			dateAdded: item.dateAdded ?? "",
		})
		setFormError(null)
		setIsCreateOpen(true)
	}

	function saveRow() {
		if (form.product.trim().length === 0) {
			setFormError("Product is required.")
			return
		}

		if (!Number.isFinite(form.quantity) || form.quantity < 0) {
			setFormError("Quantity must be a non-negative number.")
			return
		}

		const nowText = new Date().toLocaleString("en-PH", {
			year: "2-digit",
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
		})

		if (editingId) {
			setRows(prev =>
				prev.map(item =>
					item.id === editingId
						? {
								...item,
								product: form.product.trim(),
								propertyCode: form.propertyCode?.trim() || undefined,
								category: form.category?.trim() || undefined,
								warehouse: form.warehouse?.trim() || undefined,
								quantity: form.quantity,
								status: form.status,
								dateAdded: nowText,
							}
						: item,
				),
			)
		} else {
			setRows(prev => [
				{
					id: crypto.randomUUID(),
					product: form.product.trim(),
					propertyCode: form.propertyCode?.trim() || undefined,
					category: form.category?.trim() || undefined,
					warehouse: form.warehouse?.trim() || undefined,
					quantity: form.quantity,
					status: form.status,
					dateAdded: nowText,
				},
				...prev,
			])
		}

		setIsCreateOpen(false)
	}

	function removeRow(id: string) {
		setRows(prev => prev.filter(item => item.id !== id))
	}

	return (
		<PsmsModulePage title="Inventory Items" description="Browse and check available inventory items.">
			<div className="mt-4 rounded-lg border bg-white">
				<div className="p-4">
					<div className="flex items-center justify-between mb-4">
						<div className="flex items-center gap-2">
							<select className="border rounded-md px-3 py-2 text-sm">
								<option>Warehouse</option>
								<option>Not Assigned</option>
							</select>
							<input
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder="Search items..."
								className="ml-2 rounded-md border px-3 py-2 text-sm"
							/>
							<button className="ml-2 px-3 py-2 rounded-md border">⟳</button>
						</div>
						<div>
							<button type="button" onClick={openCreate} className="px-3 py-1 rounded-md border">
								Create Item
							</button>
						</div>
					</div>

					<div className="overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Product</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Property Code</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Category</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Warehouse</th>
									<th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Quantity</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
									<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date Added</th>
									<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
								</tr>
							</thead>
							<tbody className="bg-white divide-y divide-gray-200">
								{filteredRows.slice((page - 1) * perPage, page * perPage).map(item => (
									<tr key={item.id}>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.product}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.propertyCode}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.category}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.warehouse}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 text-right">{item.quantity}</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
											{item.status === "In Stock" ? (
												<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-800">In Stock</span>
											) : item.status === "Out of Stock" ? (
												<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-red-100 text-red-800">Out of Stock</span>
											) : (
												<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-yellow-100 text-yellow-800">Low Stock</span>
											)}
										</td>
										<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{item.dateAdded}</td>
										<td className="px-6 py-4 whitespace-nowrap text-center">
											<div className="flex items-center justify-center gap-2">
												<button className="p-2 rounded-full border text-blue-600">👁️</button>
												<button type="button" onClick={() => openEdit(item)} className="p-2 rounded-full border text-gray-600">
													✏️
												</button>
												<button type="button" onClick={() => removeRow(item.id)} className="p-2 rounded-full border text-red-600">
													🗑️
												</button>
											</div>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>

					<div className="mt-4 flex items-center justify-between text-sm text-gray-600">
						<div>Showing 1 to {filteredRows.length} of {filteredRows.length} entries</div>
						<div className="flex items-center gap-2">
							<button className="px-2 py-1 rounded-md border">«</button>
							<button className="px-2 py-1 rounded-md border">‹</button>
							<div className="px-3 py-1 rounded-full bg-primary/10">1</div>
							<button className="px-2 py-1 rounded-md border">›</button>
							<button className="px-2 py-1 rounded-md border">»</button>
							<select className="ml-4 border rounded-md px-2 py-1">
								<option>5</option>
								<option>10</option>
							</select>
						</div>
					</div>
				</div>
			</div>
			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title={editingId ? "Edit Inventory Item" : "Create Inventory Item"}
				description="Manage end-user inventory items with DB-backed CRUD."
				createLabel={editingId ? "Save Changes" : "Create Item"}
				error={formError}
				onCreate={saveRow}
				onReset={openCreate}
				form={
					<div className="grid gap-3">
						<input value={form.product} onChange={event => setForm(prev => ({ ...prev, product: event.target.value }))} placeholder="Product" className="rounded-md border px-3 py-2 text-sm" />
						<input value={form.propertyCode ?? ""} onChange={event => setForm(prev => ({ ...prev, propertyCode: event.target.value }))} placeholder="Property Code" className="rounded-md border px-3 py-2 text-sm" />
						<input value={form.category ?? ""} onChange={event => setForm(prev => ({ ...prev, category: event.target.value }))} placeholder="Category" className="rounded-md border px-3 py-2 text-sm" />
						<input value={form.warehouse ?? ""} onChange={event => setForm(prev => ({ ...prev, warehouse: event.target.value }))} placeholder="Warehouse" className="rounded-md border px-3 py-2 text-sm" />
						<input type="number" min={0} value={form.quantity} onChange={event => setForm(prev => ({ ...prev, quantity: Number(event.target.value) }))} placeholder="Quantity" className="rounded-md border px-3 py-2 text-sm" />
						<select
							value={form.status ?? "In Stock"}
							onChange={event => setForm(prev => ({ ...prev, status: event.target.value as Inventory["status"] }))}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="In Stock">In Stock</option>
							<option value="Out of Stock">Out of Stock</option>
							<option value="Low Stock">Low Stock</option>
						</select>
					</div>
				}
				preview={
					<div className="rounded-lg border bg-white p-4 text-sm space-y-2">
						<p className="font-semibold">{form.product || "Product Name"}</p>
						<p>Property Code: {form.propertyCode || "-"}</p>
						<p>Category: {form.category || "-"}</p>
						<p>Warehouse: {form.warehouse || "-"}</p>
						<p>Quantity: {form.quantity}</p>
						<p>Status: {form.status || "-"}</p>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
