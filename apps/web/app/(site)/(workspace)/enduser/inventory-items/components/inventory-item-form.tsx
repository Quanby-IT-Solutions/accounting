import type { Inventory } from "../types"

type InventoryItemFormProps = {
	form: Inventory
	onChange: (next: Inventory) => void
}

export function InventoryItemForm({ form, onChange }: InventoryItemFormProps) {
	return (
		<div className="grid gap-3">
			<input
				value={form.product}
				onChange={event => onChange({ ...form, product: event.target.value })}
				placeholder="Product"
				className="rounded-md border px-3 py-2 text-sm"
			/>
			<input
				value={form.propertyCode ?? ""}
				onChange={event => onChange({ ...form, propertyCode: event.target.value })}
				placeholder="Property Code"
				className="rounded-md border px-3 py-2 text-sm"
			/>
			<input
				value={form.category ?? ""}
				onChange={event => onChange({ ...form, category: event.target.value })}
				placeholder="Category"
				className="rounded-md border px-3 py-2 text-sm"
			/>
			<input
				value={form.warehouse ?? ""}
				onChange={event => onChange({ ...form, warehouse: event.target.value })}
				placeholder="Warehouse"
				className="rounded-md border px-3 py-2 text-sm"
			/>
			<input
				type="number"
				min={0}
				value={form.quantity}
				onChange={event => onChange({ ...form, quantity: Number(event.target.value) })}
				placeholder="Quantity"
				className="rounded-md border px-3 py-2 text-sm"
			/>
			<select
				value={form.status ?? "In Stock"}
				onChange={event => onChange({ ...form, status: event.target.value as Inventory["status"] })}
				className="rounded-md border px-3 py-2 text-sm"
			>
				<option value="In Stock">In Stock</option>
				<option value="Out of Stock">Out of Stock</option>
				<option value="Low Stock">Low Stock</option>
			</select>
		</div>
	)
}
