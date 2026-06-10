export type InventoryStatus = "In Stock" | "Out of Stock" | "Low Stock"

export type Inventory = {
	id: string
	product: string
	propertyCode?: string
	category?: string
	warehouse?: string
	quantity: number
	status?: InventoryStatus
	dateAdded?: string
}
