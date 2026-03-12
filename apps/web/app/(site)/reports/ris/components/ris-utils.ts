import type { RisBasicForm, RisItemDraft } from "./ris-types"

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

export const EMPTY_BASIC_FORM: RisBasicForm = {
	entityName: "",
	fundCluster: "",
	division: "",
	responsibilityCenterCode: "",
	office: "General Services",
	purpose: "",
	requestedBy: "END USER",
	requestedByDesignation: "Admin Aide II",
	approvedBy: "",
	approvedByDesignation: "",
	issuedBy: "",
	issuedByDesignation: "",
	receivedBy: "",
	receivedByDesignation: "",
}

export const EMPTY_ITEM_DRAFT: RisItemDraft = {
	stockNo: "",
	unit: "",
	description: "",
	requestedQty: "1",
	stockAvailable: true,
	issuedQty: "0",
	remarks: "",
}
