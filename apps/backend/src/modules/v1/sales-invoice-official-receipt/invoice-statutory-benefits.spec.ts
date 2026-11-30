import { PgDialect } from "drizzle-orm/pg-core"

import {
	createStatutoryBenefitState,
	resolveStatutoryLineBenefit,
} from "@repo/contracts/statutory-benefits"

import {
	lockAndLoadStatutoryBenefitVerification,
	type LoadStatutoryBenefitVerificationArgs,
} from "./invoice-statutory-benefits"

type Entry = {
	id: number
	companyId: string
	beneficiaryType: string
	beneficiaryIdNo: string
	status: string
	transactionDate: string
	statutoryDiscountBreakdown: unknown
}
const proof = (values: Record<string, unknown> = {}) => ({
	policyVersion: "2026-11-28",
	policyCode: "bnpc_general_5",
	capEligibleAmount: "1000.00",
	discountAmount: "50.00",
	...values,
})
const entry = (values: Partial<Entry> = {}): Entry => ({
	id: 1,
	companyId: "company-a",
	beneficiaryType: "pwd",
	beneficiaryIdNo: "000001",
	status: "posted",
	transactionDate: "2026-11-25 12:00:00",
	statutoryDiscountBreakdown: [proof()],
	...values,
})
function input(
	values: Partial<LoadStatutoryBenefitVerificationArgs> = {}
): LoadStatutoryBenefitVerificationArgs {
	return {
		companyId: "company-a",
		beneficiaryType: "pwd",
		beneficiaryIdNo: "000001",
		transactionDate: "2026-11-28",
		verification: {
			identityVerified: true,
			personalUseVerified: true,
			evidenceReference: "VERIFIED-BOOKLET",
			bnpc: {
				bookletVerified: true,
				requirementsVerified: true,
				remainingWeeklyAmount: "2500.00",
				lpgNoPreviousPurchase: true,
				keroseneRemainingLitres: "2",
			},
		},
		...values,
	}
}
function fixture(entries: Entry[] = []) {
	const queries: Array<{ sql: string; params: unknown[] }> = []
	const tx = {
		execute: jest.fn(async (statement: any) => {
			const query = new PgDialect().sqlToQuery(statement)
			queries.push(query)
			if (query.sql.includes("pg_advisory_xact_lock")) return { rows: [{}] }
			const [company, type, id, exclude, , from, to] = query.params
			return {
				rows: entries
					.filter(
						row =>
							row.companyId === company &&
							row.beneficiaryType === type &&
							row.beneficiaryIdNo.trim() === id &&
							row.id !== exclude &&
							["draft", "posted", "paid", "partially_paid"].includes(row.status) &&
							row.transactionDate.slice(0, 10) >= String(from) &&
							row.transactionDate.slice(0, 10) < String(to)
					)
					.map(({ id, transactionDate, statutoryDiscountBreakdown }) => ({
						id,
						transactionDate,
						statutoryDiscountBreakdown,
					})),
			}
		}),
	}
	return { tx, queries }
}

describe("transactional statutory allowance verification", () => {
	it("takes the advisory lock before reading any company allowance", async () => {
		const { tx, queries } = fixture()
		await lockAndLoadStatutoryBenefitVerification(tx, input())
		expect(queries).toHaveLength(2)
		expect(queries[0]!.sql).toContain("pg_advisory_xact_lock")
		expect(queries[0]!.params).toEqual(["invoice-statutory-benefit:company-a:pwd:000001"])
		expect(queries[1]!.sql).toContain("FROM sales_invoice")
		expect(queries[1]!.sql).toContain("status IN ('draft', 'posted', 'paid', 'partially_paid')")
		expect(queries[1]!.params.slice(0, 5)).toEqual(["company-a", "pwd", "000001", null, null])
	})
	it("does not start the usage query while lock acquisition is pending", async () => {
		let release!: () => void
		const locked = new Promise<void>(resolve => {
			release = resolve
		})
		const tx = {
			execute: jest
				.fn()
				.mockImplementationOnce(() => locked)
				.mockResolvedValue({ rows: [] }),
		}
		const pending = lockAndLoadStatutoryBenefitVerification(tx, input())
		await Promise.resolve()
		expect(tx.execute).toHaveBeenCalledTimes(1)
		release()
		await pending
		expect(tx.execute).toHaveBeenCalledTimes(2)
	})
	it("reads the actual discount reservation committed while waiting for the beneficiary lock", async () => {
		let release!: () => void
		const locked = new Promise<void>(resolve => {
			release = resolve
		})
		const savedRows: Array<{ transactionDate: string; statutoryDiscountBreakdown: unknown }> = []
		const tx = {
			execute: jest
				.fn()
				.mockImplementationOnce(() => locked)
				.mockImplementationOnce(async () => ({ rows: savedRows })),
		}
		const pending = lockAndLoadStatutoryBenefitVerification(tx, input())
		await Promise.resolve()
		expect(tx.execute).toHaveBeenCalledTimes(1)
		savedRows.push({
			transactionDate: "2026-11-28",
			statutoryDiscountBreakdown: [
				proof({ capEligibleAmount: "1500.00", discountAmount: "125.00" }),
			],
		})
		release()
		const adjusted = await pending
		expect(adjusted.bnpc).toMatchObject({
			remainingWeeklyAmount: "1000.00",
			remainingWeeklyDiscountAmount: "0.00",
		})
	})
	it("caps by local active usage without double subtracting booklet usage", async () => {
		const { tx } = fixture([entry()])
		const args = input()
		args.verification.bnpc!.remainingWeeklyAmount = "1000.00"
		const adjusted = await lockAndLoadStatutoryBenefitVerification(tx, args)
		expect(adjusted.bnpc!.remainingWeeklyAmount).toBe("1000.00")
		expect(adjusted.bnpc!.remainingWeeklyDiscountAmount).toBe("50.00")
		expect(args.verification.bnpc!.remainingWeeklyAmount).toBe("1000.00")
		expect(adjusted.bnpc).not.toBe(args.verification.bnpc)
	})
	it("limits actual rounded discounts independently of the remaining purchase allowance", async () => {
		const { tx } = fixture([
			entry({
				statutoryDiscountBreakdown: [
					proof({ capEligibleAmount: "1500.00", discountAmount: "124.99" }),
				],
			}),
		])
		const adjusted = await lockAndLoadStatutoryBenefitVerification(tx, input())
		expect(adjusted.bnpc).toMatchObject({
			remainingWeeklyAmount: "1000.00",
			remainingWeeklyDiscountAmount: "0.01",
		})
	})
	it("sums actual saved discount cents rather than recomputing five percent of purchase proof", async () => {
		const { tx } = fixture([
			entry({
				status: "draft",
				statutoryDiscountBreakdown: [
					proof({ capEligibleAmount: "0.10", discountAmount: "0.01" }),
					proof({ capEligibleAmount: "0.20", discountAmount: "0.02" }),
				],
			}),
		])
		const adjusted = await lockAndLoadStatutoryBenefitVerification(tx, input())
		expect(adjusted.bnpc).toMatchObject({
			remainingWeeklyAmount: "2499.70",
			remainingWeeklyDiscountAmount: "124.97",
		})
	})
	it("clamps exhausted or historically overspent actual discounts to zero without restoring purchase credit", async () => {
		const { tx } = fixture([
			entry({
				statutoryDiscountBreakdown: [
					proof({ capEligibleAmount: "1500.00", discountAmount: "125.01" }),
				],
			}),
		])
		const adjusted = await lockAndLoadStatutoryBenefitVerification(tx, input())
		expect(adjusted.bnpc).toMatchObject({
			remainingWeeklyAmount: "1000.00",
			remainingWeeklyDiscountAmount: "0.00",
		})
	})
	it("rounds the external booklet's five percent budget once and ignores a caller-authored actual budget", async () => {
		const { tx } = fixture()
		const args = input()
		args.verification.bnpc!.remainingWeeklyAmount = "0.10"
		args.verification.bnpc!.remainingWeeklyDiscountAmount = "125.00"
		const adjusted = await lockAndLoadStatutoryBenefitVerification(tx, args)
		expect(adjusted.bnpc!.remainingWeeklyDiscountAmount).toBe("0.01")
		expect(args.verification.bnpc!.remainingWeeklyDiscountAmount).toBe("125.00")
	})
	it.each([undefined, "-1", "NaN", "0.001"])(
		"rejects corrupt actual discount proof %s without estimating it",
		async discountAmount => {
			const { tx } = fixture([entry({ statutoryDiscountBreakdown: [proof({ discountAmount })] })])
			await expect(lockAndLoadStatutoryBenefitVerification(tx, input())).rejects.toThrow(
				"requires review"
			)
		}
	)
	it("uses integer cents across several saved proof lines and active drafts", async () => {
		const { tx } = fixture([
			entry({
				status: "draft",
				statutoryDiscountBreakdown: [
					proof({ capEligibleAmount: "700.10" }),
					proof({ capEligibleAmount: "200.20" }),
				],
			}),
		])
		expect(
			(await lockAndLoadStatutoryBenefitVerification(tx, input())).bnpc!.remainingWeeklyAmount
		).toBe("1599.70")
	})
	it("separates company, beneficiary type and complete ID and excludes the invoice being edited", async () => {
		const { tx, queries } = fixture([
			entry({ id: 1, statutoryDiscountBreakdown: [proof({ capEligibleAmount: "2500.00" })] }),
			entry({ id: 2, companyId: "company-b" }),
			entry({ id: 3, beneficiaryType: "senior_citizen" }),
			entry({ id: 4, beneficiaryIdNo: "000002" }),
		])
		const result = await lockAndLoadStatutoryBenefitVerification(
			tx,
			input({ excludeInvoiceId: 1, beneficiaryIdNo: " 000001 " })
		)
		expect(result.bnpc!.remainingWeeklyAmount).toBe("2500.00")
		expect(queries[1]!.params.slice(0, 5)).toEqual(["company-a", "pwd", "000001", 1, 1])
	})
	it("ignores voided, cancelled, refunded and prior/next calendar-week usage", async () => {
		const rows = ["voided", "cancelled", "refunded"].map((status, index) =>
			entry({ id: index + 1, status })
		)
		rows.push(
			entry({ id: 4, transactionDate: "2026-11-21" }),
			entry({ id: 5, transactionDate: "2026-11-29" })
		)
		const { tx } = fixture(rows)
		expect(
			(await lockAndLoadStatutoryBenefitVerification(tx, input())).bnpc!.remainingWeeklyAmount
		).toBe("2500.00")
	})
	it("counts next-day reservations within the same Sunday/Saturday week", async () => {
		const { tx } = fixture([entry({ transactionDate: "2026-11-28" })])
		expect(
			(await lockAndLoadStatutoryBenefitVerification(tx, input({ transactionDate: "2026-11-27" })))
				.bnpc!.remainingWeeklyAmount
		).toBe("1500.00")
	})
	it("does not infer usage from legacy rate-only or unstamped proof arrays", async () => {
		const { tx } = fixture([
			entry({
				statutoryDiscountBreakdown: [
					{ discountRate: "0.20", discountAmount: "200.00" },
					proof({ policyVersion: "", capEligibleAmount: "2500.00" }),
				],
			}),
			entry({ id: 2, statutoryDiscountBreakdown: null }),
		])
		expect(
			(await lockAndLoadStatutoryBenefitVerification(tx, input())).bnpc!.remainingWeeklyAmount
		).toBe("2500.00")
	})
	it("clamps exhausted or overspent local allowance to explicit zero", async () => {
		const { tx } = fixture([
			entry({ statutoryDiscountBreakdown: [proof({ capEligibleAmount: "2600.00" })] }),
		])
		expect(
			(await lockAndLoadStatutoryBenefitVerification(tx, input())).bnpc!.remainingWeeklyAmount
		).toBe("0.00")
	})
	it("reconciles all kerosene SKUs within the month using exact litres", async () => {
		const { tx } = fixture([
			entry({
				transactionDate: "2026-11-01",
				statutoryDiscountBreakdown: [
					proof({ policyCode: "bnpc_kerosene_5", keroseneLitres: "0.5" }),
					proof({ policyCode: "bnpc_kerosene_5", keroseneLitres: "0.75" }),
				],
			}),
			entry({
				id: 2,
				transactionDate: "2026-10-31",
				statutoryDiscountBreakdown: [proof({ policyCode: "bnpc_kerosene_5", keroseneLitres: "2" })],
			}),
		])
		expect(
			(await lockAndLoadStatutoryBenefitVerification(tx, input())).bnpc!.keroseneRemainingLitres
		).toBe("0.750000")
	})
	it("does not increase a smaller declared kerosene remainder", async () => {
		const { tx } = fixture()
		const args = input()
		args.verification.bnpc!.keroseneRemainingLitres = "0.25"
		expect(
			(await lockAndLoadStatutoryBenefitVerification(tx, args)).bnpc!.keroseneRemainingLitres
		).toBe("0.250000")
	})
	it("uses the latest local LPG availment to prevent a false no-previous-purchase claim", async () => {
		const { tx } = fixture([
			entry({
				transactionDate: "2026-06-29",
				statutoryDiscountBreakdown: [proof({ policyCode: "bnpc_lpg_5", lpgKilograms: "11" })],
			}),
		])
		const args = input()
		const adjusted = await lockAndLoadStatutoryBenefitVerification(tx, args)
		expect(adjusted.bnpc).toMatchObject({
			lpgLastPurchaseDate: "2026-06-29",
			lpgNoPreviousPurchase: false,
		})
		const state = createStatutoryBenefitState({ ...args, verification: adjusted })
		expect(state.lpgAvailable).toBe(false)
	})
	it("preserves a later outside-store LPG purchase date from the booklet", async () => {
		const { tx } = fixture([
			entry({
				transactionDate: "2026-07-01",
				statutoryDiscountBreakdown: [proof({ policyCode: "bnpc_lpg_5", lpgKilograms: "11" })],
			}),
		])
		const args = input()
		Object.assign(args.verification.bnpc!, {
			lpgLastPurchaseDate: "2026-08-01",
			lpgNoPreviousPurchase: false,
		})
		expect(
			(await lockAndLoadStatutoryBenefitVerification(tx, args)).bnpc!.lpgLastPurchaseDate
		).toBe("2026-08-01")
	})
	it("future LPG reservations within five months cannot be bypassed by backdating", async () => {
		const { tx } = fixture([
			entry({
				transactionDate: "2026-12-01",
				status: "draft",
				statutoryDiscountBreakdown: [proof({ policyCode: "bnpc_lpg_5", lpgKilograms: "11" })],
			}),
		])
		const args = input()
		const adjusted = await lockAndLoadStatutoryBenefitVerification(tx, args)
		const decision = resolveStatutoryLineBenefit(
			{
				lineNo: 1,
				productServiceId: 1,
				quantity: "1",
				grossSalesVatInclusive: "1000.00",
				classification: {
					version: 1,
					reviewedById: "reviewer",
					reviewedAt: "2026-11-28",
					evidence: "Verified household LPG dealer",
					categoryCodes: ["bnpc_lpg_5"],
					lpgUnitKg: "11",
				},
			},
			createStatutoryBenefitState({ ...args, verification: adjusted })
		)
		expect(decision.status).toBe("verification_required")
	})
	it("rejects corrupt recognized local proof rather than silently restoring allowance", async () => {
		const { tx } = fixture([
			entry({ statutoryDiscountBreakdown: [proof({ capEligibleAmount: "NaN" })] }),
		])
		await expect(lockAndLoadStatutoryBenefitVerification(tx, input())).rejects.toThrow(
			"requires review"
		)
	})
	it.each(["2500.01", "-1", "NaN"])(
		"leaves invalid declared allowance %s invalid for the resolver",
		async remaining => {
			const { tx } = fixture()
			const args = input()
			args.verification.bnpc!.remainingWeeklyAmount = remaining
			expect(
				(await lockAndLoadStatutoryBenefitVerification(tx, args)).bnpc!.remainingWeeklyAmount
			).toBe(remaining)
			expect(tx.execute).not.toHaveBeenCalled()
		}
	)
	it("does not query cap usage for unrelated beneficiary programmes", async () => {
		const { tx } = fixture()
		await lockAndLoadStatutoryBenefitVerification(
			tx,
			input({ beneficiaryType: "national_athlete_coach" })
		)
		expect(tx.execute).not.toHaveBeenCalled()
	})
})
