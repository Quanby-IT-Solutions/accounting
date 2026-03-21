export type BatchAllocation = {
	batchNo: string
	qty: number
	expiryDate?: string
}

export type IssuedItemLog = {
	id: string
	risNo: string
	risRecordId: string
	stockNo: string
	description: string
	category: string
	unit: string
	issuedQty: number
	issuedAt: string
	issuedBy: string
	requestedById?: string | null
	requestedByEmail?: string | null
	requestedByRole?: string
	requestedByName: string
	division: string
	officeName: string
	fundCluster: string
	barcode: string
	status: "Issued" | "Returned"
	endUserActionStatus?:
		| "Return Requested"
		| "Disposal Requested"
		| "Loss Reported"
		| "Damage Reported"
	endUserActionAt?: string
	endUserActionNote?: string
	batchAllocations: BatchAllocation[]
}

export type ExpiryRisk = "No Expiry" | "Healthy" | "Near Expiry" | "Expired"

export type IssuedItemWithExpiry = IssuedItemLog & {
	expirySummary: {
		risk: ExpiryRisk
		nextExpiryDate: string | null
		daysRemaining: number | null
		guidance: string
	}
}
