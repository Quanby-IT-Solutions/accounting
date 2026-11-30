import { BadRequestException } from "@nestjs/common"
import { sql } from "drizzle-orm"

import {
	statutoryBenefitAddMonths,
	statutoryBenefitCalendarWeek,
	type StatutoryBenefitStateInput,
	type StatutoryBenefitVerification,
} from "@repo/contracts/statutory-benefits"

export type LoadStatutoryBenefitVerificationArgs = StatutoryBenefitStateInput & {
	companyId: string
	excludeInvoiceId?: number
}

function units(value: unknown, precision: number): bigint | undefined {
	if (typeof value !== "string" || value.length > 40) return undefined
	const match = /^(\d+)(?:\.(\d+))?$/.exec(value.trim())
	if (!match || (match[2]?.length ?? 0) > precision) return undefined
	return (
		BigInt(match[1]!) * 10n ** BigInt(precision) + BigInt((match[2] ?? "").padEnd(precision, "0"))
	)
}
function formatted(value: bigint, precision: number): string {
	const scale = 10n ** BigInt(precision)
	return `${value / scale}.${String(value % scale).padStart(precision, "0")}`
}
function minimum(left: bigint, right: bigint): bigint {
	return left < right ? left : right
}
function available(limit: bigint, used: bigint): bigint {
	return used < limit ? limit - used : 0n
}

/**
 * The caller MUST pass its invoice-write transaction, not the external pool.
 * Drafts reserve local allowance. Booklet evidence remains necessary because
 * this company cannot observe purchases at other establishments.
 */
export async function lockAndLoadStatutoryBenefitVerification(
	tx: any,
	args: LoadStatutoryBenefitVerificationArgs
): Promise<StatutoryBenefitVerification> {
	const verification: StatutoryBenefitVerification = {
		...args.verification,
		...(args.verification.bnpc ? { bnpc: { ...args.verification.bnpc } } : {}),
	}
	const bnpc = verification.bnpc
	if (
		!bnpc ||
		!["senior_citizen", "pwd"].includes(args.beneficiaryType ?? "") ||
		!args.beneficiaryIdNo?.trim()
	)
		return verification
	const declared = units(bnpc.remainingWeeklyAmount, 2)
	// Leave invalid evidence invalid for the shared resolver; never repair it into approval.
	if (
		!bnpc.bookletVerified ||
		!bnpc.requirementsVerified ||
		declared === undefined ||
		declared > 250_000n
	)
		return verification
	const week = statutoryBenefitCalendarWeek(args.transactionDate)
	const date = args.transactionDate.slice(0, 10)
	const earliest = statutoryBenefitAddMonths(date, -5)
	const latest = statutoryBenefitAddMonths(date, 5)
	if (!week || !earliest || !latest || !args.companyId.trim())
		throw new BadRequestException(
			"A company and valid transaction date are required to reserve statutory allowance."
		)
	const monthStart = `${date.slice(0, 7)}-01`
	const monthEnd = statutoryBenefitAddMonths(monthStart, 1)!
	const rangeEnd = [week.endExclusiveDate, monthEnd, latest].sort().at(-1)!
	if (typeof tx?.execute !== "function")
		throw new BadRequestException(
			"Statutory allowance must be checked inside the invoice transaction."
		)
	await tx.execute(
		sql`SELECT pg_advisory_xact_lock(hashtextextended(${`invoice-statutory-benefit:${args.companyId}:${args.beneficiaryType}:${args.beneficiaryIdNo.trim()}`}, 0))`
	)
	const result = await tx.execute(sql`
		SELECT id, transaction_date::text AS "transactionDate",
			statutory_discount_breakdown AS "statutoryDiscountBreakdown"
		FROM sales_invoice
		WHERE company_id = ${args.companyId}
			AND beneficiary_id_type = ${args.beneficiaryType}
			AND btrim(beneficiary_id_no) = ${args.beneficiaryIdNo.trim()}
			AND status IN ('draft', 'posted', 'paid', 'partially_paid')
			AND (${args.excludeInvoiceId ?? null}::integer IS NULL OR id <> ${args.excludeInvoiceId ?? null})
			AND transaction_date >= ${earliest}::timestamp
			AND transaction_date < ${rangeEnd}::timestamp
	`)
	const rows = result.rows as Array<{
		id: number
		transactionDate: string
		statutoryDiscountBreakdown: unknown
	}>
	let weeklyUsed = 0n
	let weeklyDiscountUsed = 0n
	let keroseneUsed = 0n
	let localLastLpg: string | undefined
	for (const row of rows) {
		const recordedDate = String(row.transactionDate).slice(0, 10)
		if (
			!statutoryBenefitCalendarWeek(recordedDate) ||
			!Array.isArray(row.statutoryDiscountBreakdown)
		)
			continue
		for (const proof of row.statutoryDiscountBreakdown) {
			if (
				!proof ||
				typeof proof !== "object" ||
				typeof proof.policyVersion !== "string" ||
				!proof.policyVersion ||
				!["bnpc_general_5", "bnpc_lpg_5", "bnpc_kerosene_5"].includes(proof.policyCode)
			)
				continue
			if (recordedDate >= week.startDate && recordedDate < week.endExclusiveDate) {
				const cap = units(proof.capEligibleAmount, 2)
				const discount = units(proof.discountAmount, 2)
				if (cap === undefined || discount === undefined)
					throw new BadRequestException(
						"A recorded statutory allowance is invalid and requires review."
					)
				weeklyUsed += cap
				weeklyDiscountUsed += discount
			}
			if (
				proof.policyCode === "bnpc_kerosene_5" &&
				recordedDate >= monthStart &&
				recordedDate < monthEnd
			) {
				const litres = units(proof.keroseneLitres, 6)
				if (litres === undefined)
					throw new BadRequestException(
						"Recorded kerosene allowance is invalid and requires review."
					)
				keroseneUsed += litres
			}
			if (proof.policyCode === "bnpc_lpg_5") {
				const kilograms = units(proof.lpgKilograms, 6)
				if (kilograms === undefined)
					throw new BadRequestException("Recorded LPG allowance is invalid and requires review.")
				// Future reservations within the same rolling interval also prevent backdating
				// another purchase into an already reserved five-month allowance.
				if (
					kilograms > 0n &&
					recordedDate < latest &&
					(!localLastLpg || recordedDate > localLastLpg)
				)
					localLastLpg = recordedDate
			}
		}
	}
	// The booklet remainder can already include local purchases. Take the minimum,
	// not declared remainder minus local usage, to avoid subtracting the same sale twice.
	bnpc.remainingWeeklyAmount = formatted(minimum(declared, available(250_000n, weeklyUsed)), 2)
	// Per-line cent rounding can exhaust the actual discount limit before the
	// purchase allowance. Recorded retail discount proof includes the VAT portion.
	// Booklet remainder can already include local purchases; do not subtract twice.
	bnpc.remainingWeeklyDiscountAmount = formatted(
		minimum((declared * 5n + 50n) / 100n, available(12_500n, weeklyDiscountUsed)),
		2
	)
	const declaredKerosene = units(bnpc.keroseneRemainingLitres, 6)
	if (declaredKerosene !== undefined && declaredKerosene <= 2_000_000n)
		bnpc.keroseneRemainingLitres = formatted(
			minimum(declaredKerosene, available(2_000_000n, keroseneUsed)),
			6
		)
	if (localLastLpg && (!bnpc.lpgLastPurchaseDate || localLastLpg > bnpc.lpgLastPurchaseDate)) {
		bnpc.lpgLastPurchaseDate = localLastLpg
		bnpc.lpgNoPreviousPurchase = false
	}
	return verification
}
