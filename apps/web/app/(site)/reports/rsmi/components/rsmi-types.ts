export type RsmiBasicForm = {
	rsmiNo: string
	entityName: string
	fundCluster: string
	serialNo: string
	reportDate: string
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
}

export type RsmiRecapLine = {
	id: string
	stockNo: string
	quantity: string
	uacsCode: string
	unitCost: string
	totalCost: string
}

export type RsmiRecapLineDraft = Omit<RsmiRecapLine, "id">

export type RsmiLineDraft = Omit<RsmiLine, "id">

export type RsmiCombinedDraft = {
	risNo: string
	responsibilityCenterCode: string
	stockNo: string
	item: string
	unit: string
	quantity: string
	unitCost: string
	uacsCode: string
}
