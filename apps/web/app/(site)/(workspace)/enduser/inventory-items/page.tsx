"use client"

import { useMemo, useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

import { InventoryItemForm } from "./components/inventory-item-form"
import { InventoryItemPreview } from "./components/inventory-item-preview"
import { InventoryItemsTable } from "./components/inventory-items-table"
import { InventoryItemsToolbar } from "./components/inventory-items-toolbar"
import type { Inventory } from "./types"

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
			const haystack =
				`${item.product} ${item.propertyCode ?? ""} ${item.category ?? ""} ${item.warehouse ?? ""}`.toLowerCase()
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
						: item
				)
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
		<PsmsModulePage
			title="Inventory Items"
			description="Browse and check available inventory items."
		>
			<div className="bg-background mt-4 rounded-lg border">
				<div className="p-4">
					<InventoryItemsToolbar search={search} onSearchChange={setSearch} onCreate={openCreate} />

					<InventoryItemsTable
						rows={filteredRows}
						page={page}
						perPage={perPage}
						onEdit={openEdit}
						onDelete={removeRow}
					/>

					<div className="mt-4 flex items-center justify-between text-sm text-gray-600 dark:text-slate-300">
						<div>
							Showing 1 to {filteredRows.length} of {filteredRows.length} entries
						</div>
						<div className="flex items-center gap-2">
							<button className="rounded-md border px-2 py-1">«</button>
							<button className="rounded-md border px-2 py-1">‹</button>
							<div className="bg-primary/10 rounded-full px-3 py-1">1</div>
							<button className="rounded-md border px-2 py-1">›</button>
							<button className="rounded-md border px-2 py-1">»</button>
							<select className="ml-4 rounded-md border px-2 py-1">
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
				form={<InventoryItemForm form={form} onChange={setForm} />}
				preview={<InventoryItemPreview form={form} />}
			/>
		</PsmsModulePage>
	)
}
