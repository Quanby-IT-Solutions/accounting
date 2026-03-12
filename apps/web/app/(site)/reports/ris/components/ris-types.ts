export type RisStatus = "Draft" | "Submitted" | "Approved"

export type RisItem = {
	id: string
	stockNo: string
	unit: string
	description: string
	requestedQty: number
	stockAvailable: boolean
	issuedQty: number
	remarks: string
}

export type RisRecord = {
	id: string
	risNo: string
	entityName: string
	fundCluster: string
	division: string
	responsibilityCenterCode: string
	office: string
	purpose: string
	requestedBy: string
	requestedByDesignation: string
	approvedBy: string
	approvedByDesignation: string
	issuedBy: string
	issuedByDesignation: string
	receivedBy: string
	receivedByDesignation: string
	items: RisItem[]
	status: RisStatus
	createdAt: string
}

export type RisBasicForm = {
	entityName: string
	fundCluster: string
	division: string
	responsibilityCenterCode: string
	office: string
	purpose: string
	requestedBy: string
	requestedByDesignation: string
	approvedBy: string
	approvedByDesignation: string
	issuedBy: string
	issuedByDesignation: string
	receivedBy: string
	receivedByDesignation: string
}

export type RisItemDraft = {
	stockNo: string
	unit: string
	description: string
	requestedQty: string
	stockAvailable: boolean
	issuedQty: string
	remarks: string
}
