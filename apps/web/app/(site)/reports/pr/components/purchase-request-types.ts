export type PrStatus = "Draft" | "Submitted" | "Approved"

export type PrItem = {
	id: string
	stockNo: string
	unit: string
	description: string
	quantity: number
	unitCost: number
}

export type PrRecord = {
	id: string
	prNo: string
	projectTitle: string
	purpose: string
	entityName: string
	fundCluster: string
	fundSource: string
	fundType: string
	officeSection: string
	responsibilityCenterCode: string
	requestedBy: string
	designation: string
	approvedBy: string
	items: PrItem[]
	status: PrStatus
	createdAt: string
}

export type PrBasicForm = {
	projectTitle: string
	purpose: string
	entityName: string
	fundCluster: string
	fundSource: string
	fundType: string
	officeSection: string
	responsibilityCenterCode: string
	requestedBy: string
	designation: string
	approvedBy: string
}

export type PrItemDraft = {
	stockNo: string
	unit: string
	description: string
	quantity: string
	unitCost: string
}
