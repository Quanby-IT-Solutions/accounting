import type { RisBasicForm, RisItemDraft } from "../types"

export function generateRisNo(index: number) {
	return `RIS-2026-03-${String(index).padStart(3, "0")}`
}

export function formatDateTime(value: string) {
	return new Date(value).toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

const TODAY_ISO = new Date().toISOString().slice(0, 10)

export const EMPTY_BASIC_FORM: RisBasicForm = {
	entityName: "",
	fundCluster: "",
	division: "",
	responsibilityCenterCode: "",
	officeName: "General Services",
	risDate: TODAY_ISO,
	issueDate: "",
	purpose: "",
	requestedByName: "END USER",
	requestedByDesignation: "Admin Aide II",
	requestedByDate: TODAY_ISO,
	approvedByName: "",
	approvedByDesignation: "",
	approvedByDate: "",
	issuedByName: "",
	issuedByDesignation: "",
	issuedByDate: "",
	receivedByName: "",
	receivedByDesignation: "",
	receivedByDate: "",
}

export const EMPTY_ITEM_DRAFT: RisItemDraft = {
	stockNo: "",
	unit: "",
	description: "",
	requestedQty: "1",
	stockAvailable: true,
	issuedQty: "0",
	remarks: "",
	pickingCriteria: "",
}
