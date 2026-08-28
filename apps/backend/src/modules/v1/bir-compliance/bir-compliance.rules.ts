export type BirBookSnapshot = {
	journalKind: "sales_book" | "cash_receipts" | "purchases_book" | "cash_disbursements"
	taxTreatment: "vatable" | "tax_exempt" | "zero_rated"
	grossAmount: string | number
	vatRate: string | number
}

export type BirRecordStatus =
	| "draft"
	| "generated"
	| "reviewed"
	| "finalized"
	| "submitted"
	| "voided"

export type BusinessTaxRegime = "unconfigured" | "vat" | "non_vat"
export type AutomatedBirReturnType = "2550Q" | "2551Q"
export type StatutorySalesStatus = "posted" | "paid" | "partially_paid" | "voided" | "refunded"

export function isEligibleStatutorySalesStatus(status: string | null | undefined) {
	return new Set<StatutorySalesStatus>([
		"posted",
		"paid",
		"partially_paid",
		"voided",
		"refunded",
	]).has(status as StatutorySalesStatus)
}

export function automatedBirReturnEligibility(
	regime: BusinessTaxRegime,
	reportType: AutomatedBirReturnType
) {
	if (regime === "unconfigured") {
		return {
			eligible: false,
			reason:
				"Set Business Tax Registration to VAT registered or Non-VAT in Company Profile before generating BIR returns.",
		}
	}
	const expectedRegime = reportType === "2550Q" ? "vat" : "non_vat"
	return {
		eligible: regime === expectedRegime,
		reason:
			regime === expectedRegime
				? null
				: reportType === "2550Q"
					? "Form 2550Q is available only to companies configured as VAT registered."
					: "Form 2551Q is available only to companies configured as Non-VAT.",
	}
}

export function hasBir0605PaymentMapping(mapping: {
	taxTypeCode: string | null | undefined
	atc: string | null | undefined
}) {
	return Boolean(mapping.taxTypeCode?.trim() && mapping.atc?.trim())
}

const STATUS_TRANSITIONS: Record<BirRecordStatus, readonly BirRecordStatus[]> = {
	draft: ["generated", "voided"],
	generated: ["reviewed", "voided"],
	reviewed: ["finalized", "voided"],
	finalized: ["submitted", "voided"],
	submitted: ["voided"],
	voided: [],
}

export function canTransitionBirStatus(from: BirRecordStatus, to: BirRecordStatus) {
	return from === to || STATUS_TRANSITIONS[from].includes(to)
}

function numberValue(value: string | number) {
	const parsed = Number(value)
	return Number.isFinite(parsed) ? parsed : 0
}

function money(value: number) {
	return (Math.round((value + Number.EPSILON) * 100) / 100).toFixed(2)
}

function projectSigned(row: BirBookSnapshot) {
	const gross = numberValue(row.grossAmount)
	const rate = Math.max(0, numberValue(row.vatRate))
	const vatable = row.taxTreatment === "vatable"
	const net = vatable ? gross / (1 + rate) : gross
	return { gross, net, vat: vatable ? gross - net : 0 }
}

export function compute2550QSummary(rows: BirBookSnapshot[]) {
	let vatableSales = 0
	let exemptSales = 0
	let zeroRatedSales = 0
	let outputVat = 0
	let vatablePurchases = 0
	let exemptPurchases = 0
	let zeroRatedPurchases = 0
	let inputVat = 0

	for (const row of rows) {
		if (row.journalKind !== "sales_book" && row.journalKind !== "purchases_book") continue
		const projected = projectSigned(row)
		const isSale = row.journalKind === "sales_book"
		if (row.taxTreatment === "vatable") {
			if (isSale) {
				vatableSales += projected.net
				outputVat += projected.vat
			} else {
				vatablePurchases += projected.net
				inputVat += projected.vat
			}
		} else if (row.taxTreatment === "tax_exempt") {
			if (isSale) exemptSales += projected.gross
			else exemptPurchases += projected.gross
		} else {
			if (isSale) zeroRatedSales += projected.gross
			else zeroRatedPurchases += projected.gross
		}
	}

	const vatAdjustments = 0
	return {
		vatableSales: money(vatableSales),
		exemptSales: money(exemptSales),
		zeroRatedSales: money(zeroRatedSales),
		outputVat: money(outputVat),
		vatablePurchases: money(vatablePurchases),
		exemptPurchases: money(exemptPurchases),
		zeroRatedPurchases: money(zeroRatedPurchases),
		inputVat: money(inputVat),
		vatAdjustments: money(vatAdjustments),
		vatPayable: money(outputVat - inputVat + vatAdjustments),
	}
}

export function compute2551QSummary(rows: BirBookSnapshot[], configuredRate: string | number) {
	const rate = Math.max(0, numberValue(configuredRate))
	const grossTaxableSales = rows
		.filter(row => row.journalKind === "sales_book" && row.taxTreatment === "vatable")
		.reduce((total, row) => total + numberValue(row.grossAmount), 0)
	return {
		grossTaxableSales: money(grossTaxableSales),
		percentageTaxRate: (rate * 100).toFixed(4),
		percentageTaxDue: money(grossTaxableSales * rate),
	}
}
