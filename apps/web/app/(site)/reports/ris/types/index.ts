export type RisStatus = "Draft" | "Submitted" | "Approved" | "Returned"

export type RisItem = {
	id: string
	lineNo: number
	stockNo: string
	unit: string
	description: string
	requestedQty: number
	stockAvailable: boolean
	issuedQty: number
	remarks: string
	pickingCriteria?: "FIFO" | "LIFO" | "FEFO"
}

export type RisRecord = {
	id: string
	risNo: string
	entityName: string
	fundCluster: string
	division: string
	responsibilityCenterCode: string
	officeName: string
	risDate: string
	issueDate: string
	purpose: string
	requestedById?: string
	requestedByEmail?: string
	requestedByRole?: string
	requestedByName: string
	requestedByDesignation: string
	requestedByDate?: string
	approvedByName: string
	approvedByDesignation: string
	approvedByDate?: string
	issuedByName: string
	issuedByDesignation: string
	issuedByDate?: string
	receivedByName: string
	receivedByDesignation: string
	receivedByDate?: string
	items: RisItem[]
	status: RisStatus
	createdAt: string
}

export type RisBasicForm = {
	entityName: string
	fundCluster: string
	division: string
	responsibilityCenterCode: string
	officeName: string
	risDate: string
	issueDate: string
	purpose: string
	requestedByName: string
	requestedByDesignation: string
	requestedByDate?: string
	approvedByName: string
	approvedByDesignation: string
	approvedByDate?: string
	issuedByName: string
	issuedByDesignation: string
	issuedByDate?: string
	receivedByName: string
	receivedByDesignation: string
	receivedByDate?: string
}

export type RisItemDraft = {
	stockNo: string
	unit: string
	description: string
	requestedQty: string
	stockAvailable: boolean
	issuedQty: string
	remarks: string
	pickingCriteria: string
}
