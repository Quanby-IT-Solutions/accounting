import type { Inventory } from "../types"

type InventoryItemPreviewProps = {
	form: Inventory
}

export function InventoryItemPreview({ form }: InventoryItemPreviewProps) {
	return (
		<div className="bg-background space-y-2 rounded-lg border p-4 text-sm">
			<p className="font-semibold">{form.product || "Product Name"}</p>
			<p>Property Code: {form.propertyCode || "-"}</p>
			<p>Category: {form.category || "-"}</p>
			<p>Warehouse: {form.warehouse || "-"}</p>
			<p>Quantity: {form.quantity}</p>
			<p>Status: {form.status || "-"}</p>
		</div>
	)
}
