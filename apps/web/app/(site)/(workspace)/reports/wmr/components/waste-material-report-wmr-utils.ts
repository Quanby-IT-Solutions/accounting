import type { WmrBasicForm } from "./waste-material-report-wmr-types"

export function generateWmrNo(index: number) {
	return `REPORTS-WMR-${String(index).padStart(4, "0")}`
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

export function formatDate(value: string) {
	if (!value) return "-"
	return new Date(value).toLocaleDateString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
	})
}

export const EMPTY_BASIC_FORM: WmrBasicForm = {
	schoolStorageName: "",
	reportDate: "",
	item: "",
	quantity: "",
	description: "",
	recordOfSales: "",
	officialReceiptNo: "",
	saleDate: "",
	amount: "",
	sourceProcess: "",
	wasteType: "",
	assessedValue: "",
	disposition: "",
	referenceDoc: "",
}

export const WASTE_TYPE_OPTIONS = [
	"Condemned Equipment",
	"Scrap Materials",
	"Unserviceable Property",
	"Expired Supplies",
	"Damaged Goods",
	"Other Waste",
] as const

export const DISPOSITION_OPTIONS = [
	"Sale",
	"Disposal",
	"Transfer",
	"Destruction",
	"Auction",
	"Other",
] as const

export const SOURCE_PROCESS_OPTIONS = [
	"Annual Inventory",
	"Property Inspection",
	"Disposal Committee",
	"Condemnation",
	"Other",
] as const
