import { createHash, randomBytes } from "node:crypto"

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
export const LEGACY_OFFLINE_REFERENCE = /^OFF-[0-9]{8}-[0-9]{9}-[0-9A-F]{32}$/
export const BUYER_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000

const STATUTORY_RATE = 0.2

export function isLegacyOfflineReference(value: string | null | undefined) {
	return typeof value === "string" && LEGACY_OFFLINE_REFERENCE.test(value)
}

/** Blank reads as the head office. A non-blank value must already be five digits. */
export function normalizeSellerBranchCode(value: string | null | undefined): string | null {
	const digits = (value ?? "").trim()
	if (!digits) return HEAD_OFFICE_BRANCH_CODE
	return /^\d{5}$/.test(digits) ? digits : null
}

export function sellerTinWithBranch(tin: string, branchCode?: string | null) {
	const cleanTin = tin.trim()
	const branch = normalizeSellerBranchCode(branchCode)
	if (!branch) return cleanTin || "-"
	const tinDigits = cleanTin.replace(/\D/g, "")
	if (tinDigits.endsWith(branch)) return cleanTin || "-"
	return cleanTin ? `${cleanTin}-${branch}` : branch
}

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
	vatExemptAmount: string
	discount: string
	net: string
}

export type StoredGroupDiscountAllocation = {
	headCount: number
	vatRate: string
	allocations: GroupAllocationLine[]
	totalDiscount: string
	totalVatExempt: string
	totalNet: string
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
 * SC/PWD/NAAC/Solo Parent/MOV discount on a shared bill.
 * The discount applies only to each beneficiary's exclusive VAT-inclusive share,
 * or to an equal per-head share when the items are not individually identifiable.
 */
export function allocateGroupStatutoryDiscount(input: {
	grossVatInclusive: number
	vatRate: number
	headCount: number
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
	const exclusiveFlags = input.beneficiaries.map(
		row => row.exclusiveShare !== undefined && row.exclusiveShare !== null
	)
	if (exclusiveFlags.some(Boolean) && !exclusiveFlags.every(Boolean))
		return fail(
			"Use exclusive shares for every beneficiary, or leave every share blank to split the bill per head."
		)
	const bases: number[] = []
	if (exclusiveFlags[0]) {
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
		for (let index = 0; index < input.beneficiaries.length; index += 1) bases.push(share)
	}
	const allocations: GroupAllocationLine[] = []
	let totalDiscount = 0
	let totalVatExempt = 0
	let totalNet = 0
	for (const [index, row] of input.beneficiaries.entries()) {
		const name = row.name.trim()
		const idNo = row.idNo.trim()
		if (!name || name.length > 160 || !idNo || idNo.length > 120)
			return fail("Each beneficiary needs a name and ID number.")
		if (!GROUP_BENEFICIARY_CLASSIFICATIONS.includes(row.classification))
			return fail("Choose a statutory beneficiary classification.")
		const share = bases[index] ?? 0
		const vat = input.vatRate > 0 ? Math.round((share * input.vatRate) / (1 + input.vatRate)) : 0
		const exempt = share - vat
		const discount = Math.round(exempt * STATUTORY_RATE)
		const net = exempt - discount
		if (discount < 0 || net < 0)
			return fail("The statutory discount exceeds the beneficiary share.")
		totalDiscount += discount
		totalVatExempt += exempt
		totalNet += net
		allocations.push({
			name,
			idNo,
			tin: row.tin?.trim() || null,
			signature: row.signature?.trim() || null,
			classification: row.classification,
			shareInclusive: money(share),
			vatExemptAmount: money(exempt),
			discount: money(discount),
			net: money(net),
		})
	}
	return {
		allocation: {
			headCount: input.headCount,
			vatRate: input.vatRate.toFixed(2),
			allocations,
			totalDiscount: money(totalDiscount),
			totalVatExempt: money(totalVatExempt),
			totalNet: money(totalNet),
		},
	}
}

type AdjustableLine = {
	revenueAmount: string
	vatAmount: string
	netAmount: string
	outputVatAmount: string
	vatInclusive: boolean
}

/** Replace invoice totals with the group allocation. Rejects mixed tax treatments. */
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
	if (zeroRated > 0 || input.lines.some(line => !line.vatInclusive))
		return fail(
			"Group statutory allocation applies to one shared VAT-inclusive bill. Split mixed tax treatments into separate invoices."
		)
	const share = input.allocation.allocations.reduce(
		(sum, row) => sum + (cents(Number(row.shareInclusive)) ?? 0),
		0
	)
	const other = gross - share
	if (other < 0) return fail("Beneficiary shares exceed the invoice total.")
	const otherVat = input.vatRate > 0 ? Math.round((other * input.vatRate) / (1 + input.vatRate)) : 0
	const otherNet = other - otherVat
	const discount = cents(Number(input.allocation.totalDiscount)) ?? 0
	const exempt =
		(cents(Number(input.allocation.totalVatExempt)) ?? 0) + (input.vatRate > 0 ? 0 : otherNet)
	const vatable = input.vatRate > 0 ? otherNet : 0
	const outputVat = input.vatRate > 0 ? otherVat : 0
	const net = exempt - discount + vatable + outputVat
	const currentRevenue = input.lines.reduce(
		(sum, line) => sum + (cents(Number(line.revenueAmount)) ?? 0),
		0
	)
	const currentVat = input.lines.reduce(
		(sum, line) => sum + (cents(Number(line.vatAmount)) ?? 0),
		0
	)
	const currentNet = input.lines.reduce(
		(sum, line) => sum + (cents(Number(line.netAmount)) ?? 0),
		0
	)
	const targetRevenue = vatable + exempt - discount
	const lines = input.lines.map(line => ({ ...line }))
	const first = lines[0]
	if (!first) return fail("Add at least one invoice line.")
	const nextRevenue = (cents(Number(first.revenueAmount)) ?? 0) + (targetRevenue - currentRevenue)
	const nextVat = (cents(Number(first.vatAmount)) ?? 0) + (outputVat - currentVat)
	const nextNet = (cents(Number(first.netAmount)) ?? 0) + (net - currentNet)
	if (nextRevenue < 0 || nextVat < 0 || nextNet < 0)
		return fail(
			"The beneficiary share does not fit on the first line. Put the shared bill on the first line."
		)
	first.revenueAmount = money(nextRevenue)
	first.vatAmount = money(nextVat)
	first.outputVatAmount = money(nextVat)
	first.netAmount = money(nextNet)
	return {
		lines,
		amounts: {
			vatableAmount: money(vatable),
			vatExemptAmount: money(exempt),
			outputVatAmount: money(outputVat),
			netAmount: money(net),
			statutoryDiscountAmount: money(discount),
		},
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

export function newBuyerAccessToken() {
	return randomBytes(32).toString("base64url")
}

export function hashBuyerAccessToken(token: string) {
	return createHash("sha256").update(token).digest("hex")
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
