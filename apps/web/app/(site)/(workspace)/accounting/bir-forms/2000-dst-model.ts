import {
	addTaxAmounts,
	birAmountValue,
	blankBirReturn,
	manilaFilingDate,
	MAX_BIR_AMOUNT,
	normalizeBirAmount,
	percentageTax,
	subtractTaxAmounts,
	validateBirAmounts,
	validateBirRelationships,
} from "@/features/bir-compliance/lib/tax-arithmetic"

export type YesNo = "yes" | "no"
export type OtherPartyType = "creditor" | "debtor" | "none"
export type AffixtureMode = "edst" | "constructive" | "loose"

export type TaxDueRow = {
	atc: string
	taxBase: string
	taxRate: string
	taxDue: string
	calculation?: "manual" | "percentage" | "per_unit"
	taxUnit?: string
	unitTaxAmount?: string
}

export type ReceiptRow = {
	date: string
	reference: string
	amount: string
}

export type LooseStampRow = {
	rcoCode: string
	remittanceDate: string
	authorizedAgentBank: string
	amountRemitted: string
	inclusiveFrom: string
	inclusiveTo: string
}

export type Signatory = {
	name: string
	title: string
	tin: string
}

export type PaymentRow = {
	particulars: string
	draweeBank: string
	number: string
	date: string
	amount: string
}

export type Bir2000DstFormData = {
	monthOf: string
	amendedReturn: YesNo
	numberOfSheets: string
	taxpayerTin: string
	rdoCode: string
	taxpayerName: string
	registeredAddress: string
	zipCode: string
	contactNumber: string
	emailAddress: string
	otherPartyType: OtherPartyType
	otherPartyName: string
	otherPartyTin: string
	affixtureMode: AffixtureMode
	balanceCarriedOver: string
	surcharge: string
	interest: string
	compromise: string
	individualSignatory: Signatory
	nonIndividualSignatory: Signatory
	taxAgentAccreditationNo: string
	accreditationDateIssued: string
	accreditationDateExpiry: string
	paymentRows: PaymentRow[]
	machineValidationDetails: string
	receivingOfficeDetails: string
	taxDueRows: TaxDueRow[]
	constructiveAffixtureRows: ReceiptRow[]
	dstPaymentRows: ReceiptRow[]
	looseStampRows: LooseStampRow[]
}

export function amountValue(value: string) {
	return birAmountValue(value, 2)
}

export function normalizeAmount(value: string) {
	return normalizeBirAmount(value, false)
}

export function digitsOnly(value: string, limit: number) {
	return value.replace(/\D/g, "").slice(0, limit)
}

export function formatMoney(value: number) {
	return value.toLocaleString("en-PH", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})
}

function sum(values: readonly string[]) {
	return values.reduce((total, value) => addTaxAmounts(total, amountValue(value)), 0)
}

/** The filer selects the applicable ATC, basis and rate from the source rule. */
export function calculateDstScheduleLine(row: TaxDueRow): number | null {
	if (row.calculation !== "percentage" && row.calculation !== "per_unit") {
		return amountValue(row.taxDue)
	}
	if (
		!row.atc.trim() ||
		!row.taxBase.trim() ||
		validateBirAmounts({ taxBase: row.taxBase }).taxBase
	)
		return null
	if (row.calculation === "percentage") {
		if (!row.taxRate.trim() || validateBirAmounts({ taxRate: row.taxRate }).taxRate) return null
		return percentageTax(row.taxBase, row.taxRate)
	}
	const unit = row.taxUnit ?? ""
	const charge = row.unitTaxAmount ?? ""
	if (
		!unit.trim() ||
		!charge.trim() ||
		Object.keys(validateBirAmounts({ taxBase: unit, taxDue: charge })).length
	)
		return null
	const unitCents = BigInt(Math.round(amountValue(unit) * 100))
	if (unitCents === 0n) return null
	const basisCents = BigInt(Math.round(amountValue(row.taxBase) * 100))
	const unitCount = (basisCents + unitCents - 1n) / unitCents
	const dueCents = unitCount * BigInt(Math.round(amountValue(charge) * 100))
	if (dueCents > BigInt(Math.round(MAX_BIR_AMOUNT * 100))) return null
	return Number(dueCents) / 100
}

export function dstScheduleRateLabel(row: TaxDueRow) {
	if (row.calculation === "per_unit") return `${row.unitTaxAmount || "—"} / ${row.taxUnit || "—"}`
	return row.calculation === "percentage" && row.taxRate ? `${row.taxRate}%` : row.taxRate
}

export function calculateBir2000Dst(data: Bir2000DstFormData) {
	const taxDueForMonth = data.taxDueRows.reduce(
		(total, row) => addTaxAmounts(total, calculateDstScheduleLine(row) ?? 0),
		0
	)
	const constructiveAffixturePayments = sum(data.constructiveAffixtureRows.map(row => row.amount))
	const advancePayments = sum(data.dstPaymentRows.map(row => row.amount))
	const totalDeductions = addTaxAmounts(
		amountValue(data.balanceCarriedOver),
		constructiveAffixturePayments,
		advancePayments
	)
	const netTaxPayable = subtractTaxAmounts(taxDueForMonth, totalDeductions)
	const totalPenalties = addTaxAmounts(
		amountValue(data.surcharge),
		amountValue(data.interest),
		amountValue(data.compromise)
	)
	const totalAmountPayable = addTaxAmounts(netTaxPayable, totalPenalties)
	const looseStampRemittance = sum(data.looseStampRows.map(row => row.amountRemitted))

	return {
		taxDueForMonth,
		constructiveAffixturePayments,
		advancePayments,
		totalDeductions,
		netTaxPayable,
		totalPenalties,
		totalAmountPayable,
		looseStampRemittance,
	}
}

export function monthLabel(value: string) {
	const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
	return match ? `${match[2]}/${match[3]}/${match[1]}` : value
}

export function createBlankBir2000DstForm(): Bir2000DstFormData {
	return blankBirReturn<Bir2000DstFormData>(
		{
			monthOf: "2027-01-31",
			amendedReturn: "no",
			numberOfSheets: "02",
			taxpayerTin: "12345678900000",
			rdoCode: "045",
			taxpayerName: "QUANBY TECHNOLOGIES INC.",
			registeredAddress: "123 TEST STREET, MAKATI CITY, METRO MANILA",
			zipCode: "1200",
			contactNumber: "09171234567",
			emailAddress: "ACCOUNTING@QUANBY.COM",
			otherPartyType: "creditor",
			otherPartyName: "QUANBY SOFTWARE CLIENT INC.",
			otherPartyTin: "98765432100000",
			affixtureMode: "edst",
			balanceCarriedOver: "15000.00",
			surcharge: "2500.00",
			interest: "1250.00",
			compromise: "1000.00",
			individualSignatory: {
				name: "JUAN DELA CRUZ",
				title: "AUTHORIZED REPRESENTATIVE",
				tin: "11122233300000",
			},
			nonIndividualSignatory: {
				name: "MARIA SANTOS",
				title: "PRESIDENT",
				tin: "44455566600000",
			},
			taxAgentAccreditationNo: "BIR-AN-2027-001",
			accreditationDateIssued: "2025-01-15",
			accreditationDateExpiry: "2028-01-15",
			paymentRows: [
				{
					particulars: "CASH/BANK DEBIT MEMO",
					draweeBank: "BDO",
					number: "2K0001",
					date: "2027-02-05",
					amount: "25000.00",
				},
				{
					particulars: "CHECK",
					draweeBank: "BPI",
					number: "2K0002",
					date: "2027-02-05",
					amount: "20000.00",
				},
				{
					particulars: "TAX DEBIT MEMO",
					draweeBank: "LBP01",
					number: "2K0003",
					date: "2027-02-05",
					amount: "15000.00",
				},
				{
					particulars: "ONLINE1",
					draweeBank: "UBP01",
					number: "2K0004",
					date: "2027-02-05",
					amount: "10000.00",
				},
			],
			machineValidationDetails: "REVENUE OFFICIAL RECEIPT ROR-2000-DST-2027-001",
			receivingOfficeDetails: "RDO 045 RECEIVED 02/05/2027",
			taxDueRows: [
				{ atc: "DS 102", taxBase: "5000000.00", taxRate: "0.75", taxDue: "37500.00" },
				{ atc: "DS 105", taxBase: "2500000.00", taxRate: "0.50", taxDue: "12500.00" },
				{ atc: "DS 120", taxBase: "10000000.00", taxRate: "0.20", taxDue: "20000.00" },
			],
			constructiveAffixtureRows: [
				{ date: "2027-01-05", reference: "DST-CONSTRUCTIVE-001", amount: "5000.00" },
				{ date: "2027-01-15", reference: "DST-CONSTRUCTIVE-002", amount: "7500.00" },
				{ date: "2027-01-25", reference: "DST-CONSTRUCTIVE-003", amount: "2500.00" },
			],
			dstPaymentRows: [
				{ date: "2027-01-08", reference: "DST-EFPS-001", amount: "10000.00" },
				{ date: "2027-01-18", reference: "DST-EFPS-002", amount: "5000.00" },
				{ date: "2027-01-28", reference: "DST-EFPS-003", amount: "5000.00" },
			],
			looseStampRows: [
				{
					rcoCode: "RCO-045",
					remittanceDate: "2027-01-10",
					authorizedAgentBank: "BDO",
					amountRemitted: "3000.00",
					inclusiveFrom: "0001001",
					inclusiveTo: "0001100",
				},
				{
					rcoCode: "RCO-045",
					remittanceDate: "2027-01-20",
					authorizedAgentBank: "BPI",
					amountRemitted: "4500.00",
					inclusiveFrom: "0001101",
					inclusiveTo: "0001200",
				},
				{
					rcoCode: "RCO-045",
					remittanceDate: "2027-01-30",
					authorizedAgentBank: "LANDBANK",
					amountRemitted: "2500.00",
					inclusiveFrom: "0001201",
					inclusiveTo: "0001300",
				},
			],
		},
		{ monthOf: `${manilaFilingDate().year}-${manilaFilingDate().month}-01` }
	)
}

export function validateBir2000DstForm(data: Bir2000DstFormData) {
	const errors: Record<string, string> = {}
	if (!data.monthOf) errors.monthOf = "Month is required."
	if (data.taxpayerTin.replace(/\D/g, "").length !== 14)
		errors.taxpayerTin = "Enter the 14-digit TIN including branch code."
	if (data.rdoCode.replace(/\D/g, "").length !== 3) errors.rdoCode = "Enter a 3-digit RDO code."
	if (!data.taxpayerName.trim()) errors.taxpayerName = "Taxpayer name is required."
	if (!data.registeredAddress.trim()) errors.registeredAddress = "Registered address is required."
	if (data.zipCode.replace(/\D/g, "").length !== 4) errors.zipCode = "Enter a 4-digit ZIP code."
	if (!data.contactNumber.trim()) errors.contactNumber = "Contact number is required."
	if (!data.emailAddress.trim()) errors.emailAddress = "Email address is required."
	for (const [index, row] of data.taxDueRows.entries()) {
		if (row.calculation && row.calculation !== "manual" && calculateDstScheduleLine(row) === null) {
			errors[`taxDueRows[${index}].calculation`] =
				`Tax due row ${index + 1} needs a valid ATC, tax base and rate or unit amount.`
		}
	}
	if (calculateBir2000Dst(data).taxDueForMonth > MAX_BIR_AMOUNT) {
		errors.taxDueForMonth = "Total tax due exceeds the form's supported amount."
	}
	return {
		...errors,
		...validateBirAmounts(data, false),
		...validateBirRelationships(data, "2000-dst"),
	}
}
