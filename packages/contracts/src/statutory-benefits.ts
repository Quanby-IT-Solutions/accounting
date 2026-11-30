import type { BeneficiaryIdType } from "./receipt-template.js"

export const STATUTORY_CATEGORY_CODES = [
	"bnpc_general_5",
	"bnpc_lpg_5",
	"bnpc_kerosene_5",
	"sc_pwd_20",
	"naac_20",
	"naac_sports_equipment_20",
	"solo_parent_child_goods_10",
	"mov_20",
] as const
export type StatutoryCategoryCode = (typeof STATUTORY_CATEGORY_CODES)[number]
export const STATUTORY_POLICY_VERSION = "2026-11-28"

export type StatutoryDiscountClassificationInput = {
	categoryCodes: StatutoryCategoryCode[]
	evidence: string
	lpgUnitKg?: string
	keroseneUnitLitres?: string
}
export type StatutoryDiscountClassification = StatutoryDiscountClassificationInput & {
	version: 1
	reviewedById: string
	reviewedAt: string
}
export type StatutoryBenefitVerification = {
	identityVerified: boolean
	personalUseVerified: boolean
	evidenceReference: string
	scPwd20DocumentsVerified?: boolean
	bnpc?: {
		bookletVerified: boolean
		requirementsVerified: boolean
		remainingWeeklyAmount: string
		/** Server-adjusted remaining discount budget; not accepted from invoice callers. */
		remainingWeeklyDiscountAmount?: string
		lpgLastPurchaseDate?: string | null
		lpgNoPreviousPurchase?: boolean
		keroseneRemainingLitres?: string
	}
	soloParent?: { annualIncome: string; childBirthDate: string; bookletVerified: boolean }
	naac?: { bookletVerified: boolean; equipmentEndorsementVerified?: boolean }
	mov?: { entitlementVerified: boolean; dependentEligibilityVerified?: boolean }
}
export type RecordedStatutoryBenefitVerification = StatutoryBenefitVerification & {
	verifiedById: string
	verifiedAt: string
	policyVersion: string
}
export type StatutoryVatTreatment = "exempt" | "discounted_vat" | "preserve_original_vat"
export type StatutoryDiscountBasis = "net_of_vat" | "retail_price"
/** Resolved internally from reviewed catalog facts; never accepted from invoice callers. */
export type StatutoryLineBenefit = {
	rate: string
	vatTreatment: StatutoryVatTreatment
	discountBasis: StatutoryDiscountBasis
	eligibleGrossAmount: string
	/** Replay a recorded statutory selection without re-running today's promotion choice. */
	recordedDiscountSelection?: "statutory"
}
export type StatutoryBenefitLineInput = {
	lineNo: number
	productServiceId?: number | null
	productType?: "product" | "service" | "fee"
	classification?: StatutoryDiscountClassification | null
	quantity: string
	grossSalesVatInclusive: string
	excludeFromStatutoryBenefit?: boolean
}
export type StatutoryBenefitDecision = {
	lineNo: number
	status: "eligible" | "not_eligible" | "unclassified" | "verification_required"
	reason: string
	policyCode?: StatutoryCategoryCode
	policyVersion: string
	beneficiaryType?: BeneficiaryIdType
	categoryCodes?: StatutoryCategoryCode[]
	benefit?: StatutoryLineBenefit
	capEligibleAmount?: string
	lpgKilograms?: string
	keroseneLitres?: string
}
export type StatutoryBenefitStateInput = {
	beneficiaryType?: BeneficiaryIdType | null
	beneficiaryIdNo?: string | null
	transactionDate: string
	verification: StatutoryBenefitVerification
}

export const STATUTORY_CATEGORY_LABELS: Record<StatutoryCategoryCode, string> = {
	bnpc_general_5: "SC/PWD: eligible basic necessities and prime commodities (5%)",
	bnpc_lpg_5: "SC/PWD: household LPG up to 11 kg (5%)",
	bnpc_kerosene_5: "SC/PWD: kerosene up to 2 litres per month (5%)",
	sc_pwd_20: "SC/PWD: covered personal goods or services (20%, VAT exempt)",
	naac_20: "National athlete or coach: covered goods or services (20%)",
	naac_sports_equipment_20: "National athlete or coach: endorsed sports equipment (20%)",
	solo_parent_child_goods_10: "Solo parent: covered child goods (10%, VAT exempt)",
	mov_20: "Medal of Valor: covered goods or services (20%)",
}

const WEEKLY_CENTS = 250_000n
const WEEKLY_DISCOUNT_CENTS = 12_500n
const LITRE_SCALE = 1_000_000n
const LPG_LIMIT = 11n * LITRE_SCALE
const KEROSENE_LIMIT = 2n * LITRE_SCALE

function decimal(value: unknown, precision: number): bigint | undefined {
	if (typeof value !== "string" || value.length > 40) return undefined
	const match = /^(\d+)(?:\.(\d+))?$/.exec(value.trim())
	if (!match || (match[2]?.length ?? 0) > precision) return undefined
	return (
		BigInt(match[1]!) * 10n ** BigInt(precision) + BigInt((match[2] ?? "").padEnd(precision, "0"))
	)
}
function formatted(value: bigint, precision = 2): string {
	const scale = 10n ** BigInt(precision)
	return `${value / scale}.${String(value % scale).padStart(precision, "0")}`
}
function minimum(...values: bigint[]): bigint {
	return values.reduce((left, right) => (left < right ? left : right))
}
function ceiling(value: bigint, divisor: bigint): bigint {
	return (value + divisor - 1n) / divisor
}
function dateOnly(value: unknown): Date | undefined {
	if (typeof value !== "string") return undefined
	const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(value)
	if (!match || (value.length > 10 && !Number.isFinite(Date.parse(value)))) return undefined
	const date = new Date(0)
	date.setUTCHours(0, 0, 0, 0)
	date.setUTCFullYear(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
	return date.getUTCFullYear() === Number(match[1]) &&
		date.getUTCMonth() === Number(match[2]) - 1 &&
		date.getUTCDate() === Number(match[3])
		? date
		: undefined
}
function dateString(value: Date): string {
	return value.toISOString().slice(0, 10)
}
/** Calendar arithmetic clamps month-end dates instead of treating a month as thirty days. */
export function statutoryBenefitAddMonths(value: string, months: number): string | undefined {
	const date = dateOnly(value)
	if (!date || !Number.isInteger(months)) return undefined
	const day = date.getUTCDate()
	date.setUTCDate(1)
	date.setUTCMonth(date.getUTCMonth() + months)
	const last = new Date(date)
	last.setUTCMonth(last.getUTCMonth() + 1, 0)
	date.setUTCDate(Math.min(day, last.getUTCDate()))
	return dateString(date)
}
/** Philippine calendar dates: Sunday inclusive through the following Sunday exclusive. */
export function statutoryBenefitCalendarWeek(
	value: string
): { startDate: string; endDate: string; endExclusiveDate: string } | undefined {
	const start = dateOnly(value)
	if (!start) return undefined
	start.setUTCDate(start.getUTCDate() - start.getUTCDay())
	const end = new Date(start)
	end.setUTCDate(end.getUTCDate() + 6)
	const exclusive = new Date(end)
	exclusive.setUTCDate(exclusive.getUTCDate() + 1)
	return {
		startDate: dateString(start),
		endDate: dateString(end),
		endExclusiveDate: dateString(exclusive),
	}
}

export type StatutoryBenefitState = {
	input: StatutoryBenefitStateInput
	errors: string[]
	remainingWeeklyCents: bigint
	remainingWeeklyDiscountCents: bigint
	remainingKeroseneMicrolitres: bigint
	remainingLpgMilligrams: bigint
	lpgAvailable: boolean
	/** Prevent accidental repeated commits of the same calculation decision. */
	committedDecisions: Set<StatutoryBenefitDecision>
}

export function createStatutoryBenefitState(
	input: StatutoryBenefitStateInput
): StatutoryBenefitState {
	const errors: string[] = []
	const type = input.beneficiaryType
	const id = input.beneficiaryIdNo?.trim()
	if (Boolean(type) !== Boolean(id))
		errors.push("A complete beneficiary type and ID pair is required.")
	if (
		type &&
		![
			"senior_citizen",
			"pwd",
			"national_athlete_coach",
			"solo_parent",
			"medal_of_valor_awardee",
			"medal_of_valor_dependent",
		].includes(type)
	)
		errors.push("The beneficiary category is not supported.")
	if (!dateOnly(input.transactionDate)) errors.push("A valid transaction date is required.")
	const bnpc = input.verification?.bnpc
	const weekly = decimal(bnpc?.remainingWeeklyAmount, 2)
	const weeklyDiscount = decimal(bnpc?.remainingWeeklyDiscountAmount, 2)
	const purchaseDiscountBudget =
		weekly !== undefined && weekly <= WEEKLY_CENTS ? (weekly * 5n + 50n) / 100n : 0n
	const kerosene = decimal(bnpc?.keroseneRemainingLitres, 6)
	const last = bnpc?.lpgLastPurchaseDate
	const next = last ? statutoryBenefitAddMonths(last, 5) : undefined
	const transaction = dateOnly(input.transactionDate)
	const lpgAvailable = Boolean(
		transaction &&
		(last
			? next &&
				dateOnly(last)! <= transaction &&
				dateOnly(next)! <= transaction &&
				!bnpc?.lpgNoPreviousPurchase
			: bnpc?.lpgNoPreviousPurchase === true)
	)
	return {
		input: {
			...input,
			verification: {
				...input.verification,
				bnpc: bnpc ? { ...bnpc } : undefined,
				soloParent: input.verification?.soloParent
					? { ...input.verification.soloParent }
					: undefined,
				naac: input.verification?.naac ? { ...input.verification.naac } : undefined,
				mov: input.verification?.mov ? { ...input.verification.mov } : undefined,
			},
		},
		errors,
		remainingWeeklyCents: weekly !== undefined && weekly <= WEEKLY_CENTS ? weekly : 0n,
		remainingWeeklyDiscountCents:
			bnpc?.remainingWeeklyDiscountAmount === undefined
				? purchaseDiscountBudget
				: weeklyDiscount !== undefined && weeklyDiscount <= WEEKLY_DISCOUNT_CENTS
					? weeklyDiscount
					: 0n,
		remainingKeroseneMicrolitres:
			kerosene !== undefined && kerosene <= KEROSENE_LIMIT ? kerosene : 0n,
		remainingLpgMilligrams: lpgAvailable ? LPG_LIMIT : 0n,
		lpgAvailable,
		committedDecisions: new Set(),
	}
}

export function resolveStatutoryLineBenefit(
	input: StatutoryBenefitLineInput,
	state: StatutoryBenefitState
): StatutoryBenefitDecision {
	const base = { lineNo: input.lineNo, policyVersion: STATUTORY_POLICY_VERSION }
	const result = (
		status: StatutoryBenefitDecision["status"],
		reason: string,
		policyCode?: StatutoryCategoryCode
	): StatutoryBenefitDecision => ({
		...base,
		status,
		reason,
		...(policyCode ? { policyCode } : {}),
		...(state.input.beneficiaryType ? { beneficiaryType: state.input.beneficiaryType } : {}),
		...(input.classification?.categoryCodes
			? { categoryCodes: [...input.classification.categoryCodes] }
			: {}),
	})
	if (input.excludeFromStatutoryBenefit)
		return result("not_eligible", "This line is excluded from statutory benefits.")
	const classification = input.classification
	if (
		!Number.isInteger(input.productServiceId) ||
		Number(input.productServiceId) <= 0 ||
		!classification ||
		classification.version !== 1 ||
		!classification.reviewedById?.trim() ||
		!dateOnly(classification.reviewedAt) ||
		!classification.evidence?.trim() ||
		!Array.isArray(classification.categoryCodes) ||
		classification.categoryCodes.some(code => !STATUTORY_CATEGORY_CODES.includes(code))
	)
		return result("unclassified", "No reviewed catalogue classification is recorded for this line.")
	if (!classification.categoryCodes.length)
		return result(
			"not_eligible",
			"The reviewed catalogue item has no eligible statutory programme."
		)
	const type = state.input.beneficiaryType
	if (!type && !state.input.beneficiaryIdNo?.trim())
		return result("not_eligible", "No beneficiary is selected.")
	if (state.errors.length) return result("verification_required", state.errors[0]!)
	const codes = classification.categoryCodes
	const scPwd = type === "senior_citizen" || type === "pwd"
	let code: StatutoryCategoryCode | undefined
	if (scPwd)
		code = codes.includes("sc_pwd_20")
			? "sc_pwd_20"
			: codes.includes("bnpc_lpg_5")
				? "bnpc_lpg_5"
				: codes.includes("bnpc_kerosene_5")
					? "bnpc_kerosene_5"
					: codes.includes("bnpc_general_5")
						? "bnpc_general_5"
						: undefined
	else if (type === "solo_parent" && codes.includes("solo_parent_child_goods_10"))
		code = "solo_parent_child_goods_10"
	else if (type === "national_athlete_coach")
		code = codes.includes("naac_sports_equipment_20")
			? "naac_sports_equipment_20"
			: codes.includes("naac_20")
				? "naac_20"
				: undefined
	else if (
		(type === "medal_of_valor_awardee" || type === "medal_of_valor_dependent") &&
		codes.includes("mov_20")
	)
		code = "mov_20"
	if (!code)
		return result(
			"not_eligible",
			"The reviewed item is not covered by this beneficiary's programme."
		)
	if (
		input.productType &&
		input.productType !== "product" &&
		(code.startsWith("bnpc_") ||
			code === "solo_parent_child_goods_10" ||
			code === "naac_sports_equipment_20")
	)
		return result(
			"not_eligible",
			"This goods-only programme does not cover a service or fee line.",
			code
		)
	if (codes.includes("bnpc_lpg_5") && codes.includes("bnpc_kerosene_5"))
		return result(
			"verification_required",
			"Review the conflicting LPG and kerosene item classifications.",
			code
		)
	const verification = state.input.verification
	if (
		state.errors.length ||
		!verification?.identityVerified ||
		!verification.personalUseVerified ||
		!verification.evidenceReference?.trim()
	)
		return result(
			"verification_required",
			state.errors[0] ?? "Verify beneficiary identity, personal use and the evidence reference.",
			code
		)
	const quantity = decimal(input.quantity, 4)
	const gross = decimal(input.grossSalesVatInclusive, 2)
	if (quantity === undefined || quantity <= 0n || gross === undefined)
		return result(
			"verification_required",
			"A valid recorded quantity and original retail amount are required.",
			code
		)
	if (gross === 0n)
		return result("not_eligible", "This line has no amount eligible for a discount.", code)
	const eligible = (
		rate: string,
		vatTreatment: StatutoryVatTreatment,
		discountBasis: StatutoryDiscountBasis,
		amount = gross
	): StatutoryBenefitDecision => ({
		...result(
			"eligible",
			"The item and beneficiary evidence meet the recorded programme conditions.",
			code
		),
		benefit: { rate, vatTreatment, discountBasis, eligibleGrossAmount: formatted(amount) },
	})
	if (code === "sc_pwd_20")
		return verification.scPwd20DocumentsVerified
			? eligible("0.20", "exempt", "net_of_vat")
			: result(
					"verification_required",
					"Verify the required SC/PWD documents for this covered purchase.",
					code
				)
	if (code === "solo_parent_child_goods_10") {
		const solo = verification.soloParent
		const income = decimal(solo?.annualIncome, 2)
		const birth = dateOnly(solo?.childBirthDate)
		const date = dateOnly(state.input.transactionDate)!
		if (!solo?.bookletVerified || income === undefined || !birth)
			return result(
				"verification_required",
				"Verify the solo-parent booklet, annual income and qualifying child's birth date.",
				code
			)
		if (
			income >= 25_000_000n ||
			birth > date ||
			dateString(date) >= statutoryBenefitAddMonths(dateString(birth), 84)!
		)
			return result(
				"not_eligible",
				"The solo-parent income or child's age is outside the qualifying limits.",
				code
			)
		return eligible("0.10", "exempt", "net_of_vat")
	}
	if (code === "naac_20" || code === "naac_sports_equipment_20") {
		if (
			!verification.naac?.bookletVerified ||
			(code === "naac_sports_equipment_20" && !verification.naac.equipmentEndorsementVerified)
		)
			return result(
				"verification_required",
				"Verify the PNSTM booklet and sports-equipment endorsement when required.",
				code
			)
		return eligible("0.20", "preserve_original_vat", "net_of_vat")
	}
	if (code === "mov_20") {
		if (
			!verification.mov?.entitlementVerified ||
			(type === "medal_of_valor_dependent" && !verification.mov.dependentEligibilityVerified)
		)
			return result(
				"verification_required",
				"Verify MOV entitlement and the dependent's eligibility when applicable.",
				code
			)
		// RA 9049 grants no purchase VAT exemption. Discounted VAT is the documented
		// general-rule inference from Tax Code 106(D)/108(C), not an MOV-specific formula.
		return eligible("0.20", "discounted_vat", "retail_price")
	}
	const bnpc = verification.bnpc
	const weekly = decimal(bnpc?.remainingWeeklyAmount, 2)
	if (
		!bnpc?.bookletVerified ||
		!bnpc.requirementsVerified ||
		weekly === undefined ||
		weekly > WEEKLY_CENTS ||
		(bnpc.remainingWeeklyDiscountAmount !== undefined &&
			(decimal(bnpc.remainingWeeklyDiscountAmount, 2) === undefined ||
				decimal(bnpc.remainingWeeklyDiscountAmount, 2)! > WEEKLY_DISCOUNT_CENTS))
	)
		return result(
			"verification_required",
			"Verify the BNPC booklet, purchase conditions and remaining weekly allowance (up to 2,500.00).",
			code
		)
	if (state.remainingWeeklyCents === 0n)
		return result("not_eligible", "The verified weekly BNPC allowance is exhausted.", code)
	if (state.remainingWeeklyDiscountCents === 0n)
		return result("not_eligible", "The weekly BNPC discount maximum of 125.00 is exhausted.", code)
	// round(eligible cents * 5%) must also fit the remaining PHP125 discount budget.
	// The largest cent base that rounds to D cents is 20*D+9, including half-up ties.
	let amount = minimum(
		gross,
		state.remainingWeeklyCents,
		state.remainingWeeklyDiscountCents * 20n + 9n
	)
	let physical: bigint | undefined
	if (code === "bnpc_lpg_5") {
		const unit = decimal(classification.lpgUnitKg, 6)
		const last = bnpc.lpgLastPurchaseDate
		if (
			unit === undefined ||
			unit === 0n ||
			(!last && !bnpc.lpgNoPreviousPurchase) ||
			(last &&
				(!dateOnly(last) ||
					dateOnly(last)! > dateOnly(state.input.transactionDate)! ||
					bnpc.lpgNoPreviousPurchase))
		)
			return result(
				"verification_required",
				"Verify household LPG weight and the booklet's previous purchase date or confirmed absence of a previous purchase.",
				code
			)
		if (unit > LPG_LIMIT)
			return result("not_eligible", "This LPG container exceeds the 11 kg household limit.", code)
		if (!state.lpgAvailable || state.remainingLpgMilligrams === 0n)
			return result(
				"not_eligible",
				"The LPG allowance is unavailable within five months of the previous purchase or is exhausted.",
				code
			)
		physical = ceiling(unit * quantity, 10_000n)
		amount = minimum(amount, (gross * state.remainingLpgMilligrams) / physical)
	} else if (code === "bnpc_kerosene_5") {
		const unit = decimal(classification.keroseneUnitLitres, 6)
		const remaining = decimal(bnpc.keroseneRemainingLitres, 6)
		if (unit === undefined || unit === 0n || remaining === undefined || remaining > KEROSENE_LIMIT)
			return result(
				"verification_required",
				"Verify kerosene unit volume and the booklet's remaining monthly litres (up to 2).",
				code
			)
		if (state.remainingKeroseneMicrolitres === 0n)
			return result("not_eligible", "The verified monthly kerosene allowance is exhausted.", code)
		physical = ceiling(unit * quantity, 10_000n)
		amount = minimum(amount, (gross * state.remainingKeroseneMicrolitres) / physical)
	}
	if (amount === 0n)
		return result(
			"not_eligible",
			"No remaining allowance can cover a monetary portion of this line.",
			code
		)
	return {
		...eligible("0.05", "discounted_vat", "retail_price", amount),
		capEligibleAmount: formatted(amount),
		...(physical === undefined
			? {}
			: code === "bnpc_lpg_5"
				? { lpgKilograms: formatted(ceiling(physical * amount, gross), 6) }
				: { keroseneLitres: formatted(ceiling(physical * amount, gross), 6) }),
	}
}

/** Call only after the calculator actually selects this benefit over any regular promotion. */
export function commitStatutoryBenefitUsage(
	state: StatutoryBenefitState,
	decision: StatutoryBenefitDecision
): void {
	if (decision.status !== "eligible" || !decision.benefit || state.committedDecisions.has(decision))
		return
	const weekly = decimal(decision.capEligibleAmount ?? "0", 2)!
	const discount = weekly === undefined ? undefined : (weekly * 5n + 50n) / 100n
	const lpg = decimal(decision.lpgKilograms ?? "0", 6)!
	const kerosene = decimal(decision.keroseneLitres ?? "0", 6)!
	if (
		weekly === undefined ||
		discount === undefined ||
		lpg === undefined ||
		kerosene === undefined ||
		weekly > state.remainingWeeklyCents ||
		discount > state.remainingWeeklyDiscountCents ||
		lpg > state.remainingLpgMilligrams ||
		kerosene > state.remainingKeroseneMicrolitres
	)
		throw new Error(
			"Statutory allowance changed; recalculate this invoice before applying the benefit."
		)
	state.remainingWeeklyCents -= weekly
	state.remainingWeeklyDiscountCents -= discount
	state.remainingLpgMilligrams -= lpg
	state.remainingKeroseneMicrolitres -= kerosene
	state.lpgAvailable = state.remainingLpgMilligrams > 0n
	state.committedDecisions.add(decision)
}
