export type RsmiBasicForm = {
	rsmiNo: string
	entityName: string
	fundCluster: string
	serialNo: string
	reportDate: string
	supplyCustodianName: string
	accountingStaffName: string
	totalIssuedQty: string
	totalIssuedValue: string
}

export type RsmiLine = {
	id: string
	risNo: string
	responsibilityCenterCode: string
	stockNo: string
	item: string
	unit: string
	quantityIssued: string
	unitCost: string
	amount: string
	recapitulationId?: string
}

export type RsmiRecapLine = {
	id: string
	stockNo: string
	quantity: string
	uacsCode: string
	unitCost: string
	totalCost: string
	lineId?: string
}

export type RsmiStatus = "Draft" | "Submitted" | "Approved"

export type RsmiRecord = RsmiBasicForm & {
	id: string
	backendId?: number
	lines: RsmiLine[]
	recapitulation: RsmiRecapLine[]
	status: RsmiStatus
	createdAt: string
	// Backward-compatible fields for previously saved payloads.
	supplyCustodian?: string
	designatedAccountingStaff?: string
}

export type RsmiRecapLineDraft = Omit<RsmiRecapLine, "id">

export type RsmiLineDraft = Omit<RsmiLine, "id">

