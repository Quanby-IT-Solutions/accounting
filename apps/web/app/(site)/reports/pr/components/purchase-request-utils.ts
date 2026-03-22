import type { PrBasicForm, PrItemDraft } from "./purchase-request-types"

export function generatePrNo(index: number) {
	return `PR-2026-03-${String(index).padStart(3, "0")}`
}

export function formatCurrency(value: number) {
	return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(value)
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

export const EMPTY_BASIC_FORM: PrBasicForm = {
	projectTitle: "",
	purpose: "",
	entityName: "",
	fundCluster: "",
	fundSource: "",
	fundType: "",
	officeSection: "General Services",
	responsibilityCenterCode: "",
	requestedBy: "END USER",
	designation: "Admin Aide II",
	approvedBy: "",
}

export const EMPTY_ITEM_DRAFT: PrItemDraft = {
	useManualEntry: false,
	itemId: "",
	stockNo: "",
	unit: "",
	description: "",
	quantity: "1",
	unitCost: "0",
}
