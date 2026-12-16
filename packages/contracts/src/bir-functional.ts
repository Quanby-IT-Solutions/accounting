import { formatInvoiceNumber } from "./receipt-template.js"

export const GROUP_BENEFICIARY_CLASSIFICATIONS = [
	"senior_citizen",
	"pwd",
	"national_athlete_coach",
	"solo_parent",
	"medal_of_valor_awardee",
	"medal_of_valor_dependent",
] as const
export type GroupBeneficiaryClassification = (typeof GROUP_BENEFICIARY_CLASSIFICATIONS)[number]

export const HEAD_OFFICE_BRANCH_CODE = "00000"
/** BIR series branch code. 000 is the head office; 001 is the first branch. */
export const HEAD_OFFICE_SERIES_CODE = "000"
export const LEGACY_OFFLINE_REFERENCE = /^OFF-[0-9]{8}-[0-9]{9}-[0-9A-F]{32}$/
/**
 * Buyer links and QR codes do not expire (owner, 2026-12-17). The stored date is
 * required, so it is set a hundred years ahead.
 */
export const BUYER_LINK_TTL_MS = 36_525 * 24 * 60 * 60 * 1000

export const DEBIT_MEMO_INCREASE_MESSAGE =
	"Debit memos cannot increase a price or amount. Issue a new Sales Invoice that references the original invoice."

function benefitRule(classification: GroupBeneficiaryClassification) {
	if (classification === "solo_parent")
		return { rate: 0.1, vat: "exempt" as const, label: "Solo Parent" }
	if (classification === "national_athlete_coach")
		return { rate: 0.2, vat: "preserve_vat" as const, label: "NAAC" }
	if (classification === "pwd") return { rate: 0.2, vat: "exempt" as const, label: "PWD" }
	if (classification === "medal_of_valor_awardee" || classification === "medal_of_valor_dependent")
		return { rate: 0.2, vat: "exempt" as const, label: "MOV" }
	return { rate: 0.2, vat: "exempt" as const, label: "SC" }
}

export function groupDiscountRemarks(input: {
	mode: GroupDiscountMode
	headCount: number
	beneficiaries: { classification: GroupBeneficiaryClassification }[]
}) {
	const counts = new Map<string, number>()
	for (const row of input.beneficiaries) {
		const label = benefitRule(row.classification).label
		counts.set(label, (counts.get(label) ?? 0) + 1)
	}
	const who = [...counts.entries()].map(([label, count]) => `${count} ${label}`).join(", ")
	const how =
		input.mode === "exclusive_items"
			? "discount allocated by exclusive items / most expensive meal combo (RMC 38-2012)"
			: input.mode === "separate_invoice"
				? "separate invoice per beneficiary (RMC 38-2012)"
				: "discount allocated by number of persons (RMC 38-2012)"
	return `Group bill: ${input.headCount} persons, ${who}; ${how}`
}

export function isLegacyOfflineReference(value: string | null | undefined) {
	return typeof value === "string" && LEGACY_OFFLINE_REFERENCE.test(value)
}

/** Blank reads as the head office. A non-blank value must already be five digits. */
export function normalizeSellerBranchCode(value: string | null | undefined): string | null {
	const digits = (value ?? "").trim()
	if (!digits) return HEAD_OFFICE_BRANCH_CODE
	return /^\d{5}$/.test(digits) ? digits : null
}

/**
 * Series branch code is three digits. A stored five-digit TIN suffix maps to its last three
 * (00000 → 000, 00001 → 001). Blank means the head office.
 */
export function seriesBranchCode(value: string | null | undefined): string | null {
	const digits = (value ?? "").trim()
	if (!digits) return HEAD_OFFICE_SERIES_CODE
	if (/^\d{3}$/.test(digits)) return digits
	if (/^\d{5}$/.test(digits)) return digits.slice(-3)
	return null
}

export function fiveDigitBranchCode(seriesCode: string): string {
	return seriesCode.padStart(5, "0")
}

export function isHeadOfficeSeriesCode(value: string | null | undefined): boolean {
	const code = seriesBranchCode(value)
	return code === HEAD_OFFICE_SERIES_CODE
}

/** The next serial in a locked series. Callers persist nextNo only after the insert commits. */
export function takeNextSerial(series: {
	startNo: number
	nextNo: number
	endNo: number
}): { number: number; nextNo: number } | { error: string } {
	if (
		![series.startNo, series.nextNo, series.endNo].every(
			value => Number.isSafeInteger(value) && value >= 1
		)
	)
		return { error: "The invoice series range must be whole numbers." }
	if (series.startNo > series.nextNo || series.nextNo > series.endNo)
		return { error: "The invoice series is exhausted." }
	return { number: series.nextNo, nextNo: series.nextNo + 1 }
}

/** Last number handed out by the counter. Null when the series has not issued anything. */
export function lastIssuedSerial(nextNo: number, startNo: number): number | null {
	if (!Number.isSafeInteger(nextNo) || !Number.isSafeInteger(startNo) || nextNo <= startNo)
		return null
	return nextNo - 1
}

/** Optional prefix plus the shared digit formatter. An empty prefix keeps the plain serial. */
export function formatSeriesInvoiceNumber(serial: number, digits: number, prefix = ""): string {
	const body = formatInvoiceNumber(serial, digits)
	const trimmed = prefix.trim()
	return trimmed ? `${trimmed}${body}` : body
}

export function sellerTinWithBranch(tin: string, branchCode?: string | null) {
	const cleanTin = tin.trim()
	const branch = normalizeSellerBranchCode(branchCode)
	if (!branch) return cleanTin || "-"
	const tinDigits = cleanTin.replace(/\D/g, "")
	if (tinDigits.endsWith(branch)) return cleanTin || "-"
	return cleanTin ? `${cleanTin}-${branch}` : branch
}

export const GROUP_DISCOUNT_MODES = ["per_person", "exclusive_items", "separate_invoice"] as const
export type GroupDiscountMode = (typeof GROUP_DISCOUNT_MODES)[number]

export type GroupBeneficiaryInput = {
	name: string
	idNo: string
	tin?: string | null
	signature?: string | null
	classification: GroupBeneficiaryClassification
	exclusiveShare?: number | null
}

export type GroupAllocationLine = {
	name: string
	idNo: string
	tin: string | null
	signature: string | null
	classification: GroupBeneficiaryClassification
	shareInclusive: string
	vatExclusive: string
	vatExemptAmount: string
	vatExemption: string
	vatAmount: string
	vatTreatment: "exempt" | "preserve_vat"
	rate: string
	discount: string
	amountDue: string
	net: string
}

export type StoredGroupDiscountAllocation = {
	mode: GroupDiscountMode
	headCount: number
	qualifiedCount: number
	vatRate: string
	ordinaryDiscount: string
	remarks: string
	allocations: GroupAllocationLine[]
	totalDiscount: string
	totalVatExempt: string
	totalVatExemption: string
	totalNet: string
	totalDue: string
}

export type GroupInvoiceFigures = {
	gross: string
	lessVat: string
	amountNetOfVat: string
	vatableSales: string
	vatExemptSales: string
	outputVat: string
	statutoryDiscount: string
	ordinaryDiscount: string
	totalDue: string
}

function cents(value: number) {
	if (!Number.isFinite(value)) return null
	return Math.round(value * 100)
}

function money(value: number) {
	return (value / 100).toFixed(2)
}

function fail(error: string): { error: string } {
	return { error }
}

/**
 * SC/PWD/NAAC/Solo Parent/MOV discount on a shared dining bill.
 * Pro-rata gives each qualified diner bill / N. Exclusive items use the entered
 * VAT-inclusive share. A separate invoice records one beneficiary's whole bill.
 * SC/PWD/MOV and Solo Parent are VAT-exempt: discount is 20% or 10% of share / 1.12.
 * NAAC keeps the VAT and takes 20% of the VAT-exclusive amount.
 */
export function allocateGroupStatutoryDiscount(input: {
	grossVatInclusive: number
	vatRate: number
	headCount: number
	mode?: GroupDiscountMode
	ordinaryDiscount?: number
	beneficiaries: GroupBeneficiaryInput[]
}): { allocation: StoredGroupDiscountAllocation } | { error: string } {
	const gross = cents(input.grossVatInclusive)
	if (gross === null || gross <= 0)
		return fail("Enter the shared bill amount before allocating a discount.")
	if (!Number.isInteger(input.headCount) || input.headCount < 1 || input.headCount > 100)
		return fail("Head count must be a whole number from 1 to 100.")
	if (input.beneficiaries.length < 1 || input.beneficiaries.length > input.headCount)
		return fail(
			"Each beneficiary needs a seat, and the head count cannot be smaller than the beneficiary list."
		)
	if (input.vatRate !== 0 && input.vatRate !== 0.12)
		return fail(
			"Configure the company as VAT or Non-VAT before allocating a group statutory discount."
		)
	const mode: GroupDiscountMode =
		input.mode ??
		(input.beneficiaries.every(
			row => row.exclusiveShare !== undefined && row.exclusiveShare !== null
		)
			? "exclusive_items"
			: "per_person")
	if (!GROUP_DISCOUNT_MODES.includes(mode)) return fail("Choose how the shared bill is allocated.")
	if (mode === "separate_invoice" && input.beneficiaries.length !== 1)
		return fail(
			"A separate invoice can record only one qualified diner. Issue one invoice per beneficiary."
		)
	const exclusiveFlags = input.beneficiaries.map(
		row => row.exclusiveShare !== undefined && row.exclusiveShare !== null
	)
	if (mode === "exclusive_items" && !exclusiveFlags.every(Boolean))
		return fail("Enter the exclusive VAT-inclusive share for every beneficiary.")
	if (mode === "per_person" && exclusiveFlags.some(Boolean) && !exclusiveFlags.every(Boolean))
		return fail(
			"Use exclusive shares for every beneficiary, or leave every share blank to split the bill per head."
		)
	const bases: number[] = []
	if (mode === "separate_invoice") {
		bases.push(gross)
	} else if (mode === "exclusive_items" || exclusiveFlags[0]) {
		let used = 0
		for (const row of input.beneficiaries) {
			const share = cents(row.exclusiveShare ?? Number.NaN)
			if (share === null || share <= 0)
				return fail("Each exclusive share must be greater than zero.")
			used += share
			bases.push(share)
		}
		if (used > gross) return fail("Exclusive shares cannot exceed the bill.")
	} else {
		const share = Math.round(gross / input.headCount)
		if (share <= 0) return fail("The per-head share is too small to allocate.")
		let used = 0
		for (let index = 0; index < input.beneficiaries.length; index += 1) {
			const next = index === input.beneficiaries.length - 1 ? Math.min(share, gross - used) : share
			if (next <= 0) return fail("The per-head share is too small to allocate.")
			used += next
			bases.push(next)
		}
	}
	const allocations: GroupAllocationLine[] = []
	let totalDiscount = 0
	let totalVatExempt = 0
	let totalVatExemption = 0
	let totalDue = 0
	for (const [index, row] of input.beneficiaries.entries()) {
		const name = row.name.trim()
		const idNo = row.idNo.trim()
		if (!name || name.length > 160 || !idNo || idNo.length > 120)
			return fail("Each beneficiary needs a name and ID number.")
		if (!GROUP_BENEFICIARY_CLASSIFICATIONS.includes(row.classification))
			return fail("Choose a statutory beneficiary classification.")
		const rule = benefitRule(row.classification)
		const share = bases[index] ?? 0
		const vat = input.vatRate > 0 ? Math.round((share * input.vatRate) / (1 + input.vatRate)) : 0
		const exclusive = share - vat
		const discount = Math.round(exclusive * rule.rate)
		const vatExemption = rule.vat === "exempt" ? vat : 0
		const amountDue = rule.vat === "exempt" ? exclusive - discount : share - discount
		if (discount < 0 || amountDue < 0)
			return fail("The statutory discount exceeds the beneficiary share.")
		totalDiscount += discount
		totalVatExempt += exclusive
		totalVatExemption += vatExemption
		totalDue += amountDue
		allocations.push({
			name,
			idNo,
			tin: row.tin?.trim() || null,
			signature: row.signature?.trim() || null,
			classification: row.classification,
			shareInclusive: money(share),
			vatExclusive: money(exclusive),
			vatExemptAmount: money(exclusive),
			vatExemption: money(vatExemption),
			vatAmount: money(vat),
			vatTreatment: rule.vat,
			rate: rule.rate.toFixed(2),
			discount: money(discount),
			amountDue: money(amountDue),
			net: money(amountDue),
		})
	}
	const ordinary = cents(input.ordinaryDiscount ?? 0) ?? 0
	return {
		allocation: {
			mode,
			headCount: input.headCount,
			qualifiedCount: input.beneficiaries.length,
			vatRate: input.vatRate.toFixed(2),
			ordinaryDiscount: money(Math.max(ordinary, 0)),
			remarks: groupDiscountRemarks({
				mode,
				headCount: input.headCount,
				beneficiaries: input.beneficiaries,
			}),
			allocations,
			totalDiscount: money(totalDiscount),
			totalVatExempt: money(totalVatExempt),
			totalVatExemption: money(totalVatExemption),
			totalNet: money(totalDue),
			totalDue: money(totalDue),
		},
	}
}

/** RMC 38-2012 shared-bill base: only food or restaurant-meal lines. */
export function sharedBillFoodBase(
	lines: Array<{ isFood: boolean; grossVatInclusive: number; ordinaryDiscount?: number }>
) {
	const food = lines.filter(line => line.isFood)
	const ordinaryDiscount = food.reduce(
		(sum, line) => sum + Math.max(line.ordinaryDiscount ?? 0, 0),
		0
	)
	const foodGross = food.reduce((sum, line) => sum + Math.max(line.grossVatInclusive, 0), 0)
	return {
		hasFood: food.length > 0,
		foodGross,
		ordinaryDiscount,
		grossVatInclusive: Math.max(foodGross - ordinaryDiscount, 0),
	}
}

export const SHARED_BILL_FOOD_REQUIRED =
	"Shared-bill statutory discount applies only when the invoice includes a food or restaurant meal."

/** Invoice-level figures that reconcile to the amount due. */
export function groupInvoiceFigures(
	allocation: StoredGroupDiscountAllocation,
	grossVatInclusive: number
): GroupInvoiceFigures | { error: string } {
	const gross = cents(grossVatInclusive)
	if (gross === null || gross < 0) return fail("The invoice amounts are not valid.")
	const vatRate = Number(allocation.vatRate)
	let shares = 0
	let discount = 0
	let exemptBase = 0
	let preservedBase = 0
	let preservedVat = 0
	let due = 0
	for (const row of allocation.allocations) {
		const share = cents(Number(row.shareInclusive)) ?? 0
		const rowDiscount = cents(Number(row.discount)) ?? 0
		const exclusive = cents(Number(row.vatExclusive ?? row.vatExemptAmount)) ?? 0
		const vat = cents(Number(row.vatAmount ?? 0)) ?? share - exclusive
		shares += share
		discount += rowDiscount
		due += cents(Number(row.amountDue ?? row.net)) ?? 0
		if (row.vatTreatment === "preserve_vat") {
			preservedBase += exclusive
			preservedVat += vat
		} else exemptBase += exclusive
	}
	const other = gross - shares
	if (other < 0) return fail("Beneficiary shares exceed the invoice total.")
	const otherVat = vatRate > 0 ? Math.round((other * vatRate) / (1 + vatRate)) : 0
	const otherNet = other - otherVat
	const embeddedVat = vatRate > 0 ? Math.round((gross * vatRate) / (1 + vatRate)) : 0
	const outputVat = otherVat + preservedVat
	const totalDue = other + due
	return {
		gross: money(gross),
		lessVat: money(embeddedVat),
		amountNetOfVat: money(gross - embeddedVat),
		vatableSales: money(otherNet + preservedBase),
		vatExemptSales: money(exemptBase),
		outputVat: money(outputVat),
		statutoryDiscount: money(discount),
		ordinaryDiscount: allocation.ordinaryDiscount || "0.00",
		totalDue: money(totalDue),
	}
}

type AdjustableLine = {
	revenueAmount: string
	vatAmount: string
	netAmount: string
	outputVatAmount: string
	vatInclusive: boolean
}

type GroupMenuLine = {
	lineNo?: number
	grossAmount: string | number
	discountAmount: string | number
	netAmount: string | number
	outputVatAmount?: string | number | null
	vatAmount?: string | number | null
	vatInclusive: boolean
	taxType?: string | null
}

/**
 * RMC 38-2012 allocates the qualified share across the whole bill. Menu lines keep
 * their own price so a small first line is not asked to absorb every other diner.
 */
export function applyGroupDiscountToTotals<T extends AdjustableLine>(input: {
	grossAmount: string
	vatableAmount: string
	vatExemptAmount: string
	zeroRatedAmount: string
	outputVatAmount: string
	netAmount: string
	lines: T[]
	allocation: StoredGroupDiscountAllocation
	vatRate: number
}): { lines: T[]; amounts: Record<string, string> } | { error: string } {
	const gross = cents(Number(input.grossAmount))
	const zeroRated = cents(Number(input.zeroRatedAmount))
	if (gross === null || zeroRated === null) return fail("The invoice amounts are not valid.")
	if (!input.lines.length) return fail("Add at least one invoice line.")
	if (zeroRated > 0 || input.lines.some(line => !line.vatInclusive))
		return fail(
			"Group statutory allocation applies to one shared VAT-inclusive bill. Split mixed tax treatments into separate invoices."
		)
	const figures = groupInvoiceFigures(input.allocation, Number(input.grossAmount))
	if ("error" in figures) return figures
	return {
		lines: input.lines.map(line => ({ ...line })),
		amounts: {
			vatableAmount: figures.vatableSales,
			vatExemptAmount: figures.vatExemptSales,
			outputVatAmount: figures.outputVat,
			netAmount: figures.totalDue,
			statutoryDiscountAmount: figures.statutoryDiscount,
		},
	}
}

function inclusiveVatCents(net: number, vatRate: number) {
	if (!(vatRate > 0) || net <= 0) return 0
	return Math.round((net * vatRate) / (1 + vatRate))
}

/**
 * A saved group bill keeps menu prices on the lines and the RMC 38-2012 result on
 * the invoice. Older drafts that folded the whole share into line 1 are restored
 * to those menu prices before the header is checked.
 */
export function acceptRecordedGroupInvoice<T extends GroupMenuLine>(input: {
	allocation: StoredGroupDiscountAllocation
	grossAmount: string | number
	discountAmount: string | number
	vatableAmount: string | number
	vatExemptAmount: string | number
	zeroRatedAmount: string | number
	outputVatAmount: string | number
	netAmount: string | number
	statutoryDiscount: string | number
	lines: T[]
}):
	| {
			lines: T[]
			vatableAmount: string
			vatExemptAmount: string
			outputVatAmount: string
			netAmount: string
			statutoryDiscountAmount: string
	  }
	| { error: string } {
	const figures = groupInvoiceFigures(input.allocation, Number(input.grossAmount))
	if ("error" in figures) return figures
	const headerMatches = (
		[
			[input.vatableAmount, figures.vatableSales],
			[input.vatExemptAmount, figures.vatExemptSales],
			[input.outputVatAmount, figures.outputVat],
			[input.netAmount, figures.totalDue],
			[input.statutoryDiscount, figures.statutoryDiscount],
		] as const
	).every(([saved, expected]) => cents(Number(saved)) === cents(Number(expected)))
	if (!headerMatches || (cents(Number(input.zeroRatedAmount)) ?? 0) !== 0)
		return fail("Saved discounted invoice totals do not reconcile with its recorded lines.")
	let gross = 0
	let discount = 0
	const vatRate = Number(input.allocation.vatRate)
	const lines = input.lines.map((line, index) => {
		const lineGross = cents(Number(line.grossAmount))
		const lineDiscount = cents(Number(line.discountAmount))
		const lineNet = cents(Number(line.netAmount))
		const lineVat = cents(Number(line.outputVatAmount ?? line.vatAmount ?? 0))
		const lineNo = line.lineNo ?? index + 1
		if (
			lineGross === null ||
			lineDiscount === null ||
			lineNet === null ||
			lineVat === null ||
			lineGross < lineDiscount
		)
			return { line, error: `Saved discount and VAT do not reconcile for line ${lineNo}.` }
		let nextNet = lineNet
		let nextVat = lineVat
		if (lineGross - lineDiscount !== lineNet) {
			nextNet = lineGross - lineDiscount
			nextVat =
				line.vatInclusive && line.taxType === "vatable" ? inclusiveVatCents(nextNet, vatRate) : 0
		}
		if (line.vatInclusive && nextVat > nextNet)
			return { line, error: `Saved discount and VAT do not reconcile for line ${lineNo}.` }
		gross += lineGross
		discount += lineDiscount
		if (nextNet === lineNet && nextVat === lineVat) return { line }
		return {
			line: {
				...line,
				netAmount: money(nextNet),
				vatAmount: money(nextVat),
				outputVatAmount: money(nextVat),
			},
		}
	})
	const invalid = lines.find(row => "error" in row && row.error)
	if (invalid && "error" in invalid && invalid.error) return fail(invalid.error)
	if (
		cents(Number(input.grossAmount)) !== gross ||
		cents(Number(input.discountAmount)) !== discount
	)
		return fail("Saved discounted invoice totals do not reconcile with its recorded lines.")
	return {
		lines: lines.map(row => ("line" in row ? row.line : row)) as T[],
		vatableAmount: figures.vatableSales,
		vatExemptAmount: figures.vatExemptSales,
		outputVatAmount: figures.outputVat,
		netAmount: figures.totalDue,
		statutoryDiscountAmount: figures.statutoryDiscount,
	}
}

export function statutoryBookForClassification(classification: string) {
	if (classification === "senior_citizen") return "senior_citizen"
	if (classification === "pwd") return "pwd"
	if (classification === "national_athlete_coach") return "national_athlete_coach"
	if (classification === "solo_parent") return "solo_parent"
	if (classification === "medal_of_valor_awardee" || classification === "medal_of_valor_dependent")
		return "mov"
	return null
}

export type ManualDowntimeInput = {
	manualSerial?: string | null
	downtimeReason?: string | null
	downtimeFrom?: string | null
	downtimeTo?: string | null
}

export function manualDowntimeInvoice(
	input: ManualDowntimeInput
): { serial: string; reason: string; from: string; to: string } | { error: string } | null {
	const serial = input.manualSerial?.trim() ?? ""
	if (!serial) return null
	if (serial.length > 40 || !/^[A-Za-z0-9][A-Za-z0-9./-]*$/.test(serial))
		return fail("Enter the pre-printed manual serial number.")
	const reason = input.downtimeReason?.trim() ?? ""
	if (reason.length < 3 || reason.length > 300)
		return fail("Enter the system downtime reason (3 to 300 characters).")
	const from = input.downtimeFrom?.trim() ?? ""
	const to = input.downtimeTo?.trim() ?? ""
	if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to)
		return fail("Enter the downtime period as dates, with the end on or after the start.")
	return { serial, reason, from, to }
}

export type OfflineBlockState = {
	startNo: number
	endNo: number
	nextNo: number
}

/** The next official number in a reserved block. Refuses gaps, duplicates, and numbers outside the block. */
export function claimReservedOfficialNumber(
	block: OfflineBlockState,
	requested: number
): { number: number } | { error: string } {
	if (!Number.isSafeInteger(requested) || requested < 1)
		return fail("The offline invoice number is not a valid official serial.")
	if (block.nextNo > block.endNo) return fail("This device's reserved block is fully used.")
	if (requested < block.startNo || requested > block.endNo)
		return fail("This official number is not in the device's reserved block.")
	if (requested !== block.nextNo)
		return fail("Offline invoices must use the next unused number in the reserved block.")
	return { number: requested }
}

export const OFFICIAL_NUMBER_LOW_REMAINING = 5

export type DeviceOfficialBlock = OfflineBlockState & {
	id: number
	deviceId: string
	branchCode: string
	documentType: string
}

export function officialNumbersRemaining(block: OfflineBlockState) {
	if (block.nextNo > block.endNo) return 0
	return block.endNo - block.nextNo + 1
}

export function officialNumberNotice(remaining: number) {
	if (remaining <= 0)
		return {
			remaining: 0,
			low: false,
			exhausted: true,
			message:
				"This device's reserved official numbers are used up. Connect and reserve another block before issuing another invoice.",
		}
	if (remaining <= OFFICIAL_NUMBER_LOW_REMAINING)
		return {
			remaining,
			low: true,
			exhausted: false,
			message: `${remaining} official numbers remain on this device. Reserve another block before they run out.`,
		}
	return {
		remaining,
		low: false,
		exhausted: false,
		message: `${remaining} official numbers remain on this device.`,
	}
}

/** Take the next unused official number and return the block with that number consumed locally. */
export function issueNextOfficialNumber(
	block: DeviceOfficialBlock
): { number: number; block: DeviceOfficialBlock } | { error: string } {
	const claimed = claimReservedOfficialNumber(block, block.nextNo)
	if ("error" in claimed) return claimed
	return { number: claimed.number, block: { ...block, nextNo: claimed.number + 1 } }
}

/** True for a link made without an expiry; links made before that kept seven days. */
export function buyerAccessPermanent(expiresAt: Date, now = new Date()) {
	return new Date(expiresAt).getTime() - new Date(now).getTime() > BUYER_LINK_TTL_MS / 2
}

export function buyerAccessExpired(expiresAt: Date, now = new Date()) {
	const expires = new Date(expiresAt).getTime()
	const current = new Date(now).getTime()
	return !Number.isFinite(expires) || !Number.isFinite(current) || expires <= current
}

export function buyerEmailError(value: string | null | undefined) {
	const email = value?.trim() ?? ""
	if (!email) return "Add a buyer email before sending the e-invoice."
	if (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
		return "Enter a valid buyer email address."
	return null
}
