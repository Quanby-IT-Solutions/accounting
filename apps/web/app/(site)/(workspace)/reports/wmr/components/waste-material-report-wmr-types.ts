export type WmrStatus = "Draft" | "Submitted" | "Approved" | "Closed" | "Returned" | "Cancelled"

export type WmrRecord = {
	id: string
	wmrNo: string
	schoolStorageName: string
	reportDate: string
	item: string
	quantity: number
	description: string
	recordOfSales: string
	officialReceiptNo: string
	saleDate: string
	amount: number
	sourceProcess: string
	wasteType: string
	assessedValue: number
	disposition: string
	referenceDoc: string
	status: WmrStatus
	note?: string
	updatedAt: string
	updatedBy: string
}

export type WmrBasicForm = {
	schoolStorageName: string
	reportDate: string
	item: string
	quantity: string
	description: string
	recordOfSales: string
	officialReceiptNo: string
	saleDate: string
	amount: string
	sourceProcess: string
	wasteType: string
	assessedValue: string
	disposition: string
	referenceDoc: string
}
