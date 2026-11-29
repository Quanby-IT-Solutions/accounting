import assert from "node:assert/strict"
import test from "node:test"

import { calculateInvoiceAmounts, parseInvoiceMoneyCents } from "../dist/invoice-calculation.js"
import {
	commitStatutoryBenefitUsage,
	createStatutoryBenefitState,
	resolveStatutoryLineBenefit,
	STATUTORY_CATEGORY_CODES,
	STATUTORY_CATEGORY_LABELS,
	STATUTORY_POLICY_VERSION,
	statutoryBenefitAddMonths,
	statutoryBenefitCalendarWeek,
} from "../dist/statutory-benefits.js"

const verification = () => ({
	identityVerified: true,
	personalUseVerified: true,
	evidenceReference: "SYNTHETIC-VERIFIED-BOOKLET",
	scPwd20DocumentsVerified: true,
	bnpc: {
		bookletVerified: true,
		requirementsVerified: true,
		remainingWeeklyAmount: "2500.00",
		lpgNoPreviousPurchase: true,
		keroseneRemainingLitres: "2",
	},
	soloParent: { annualIncome: "249999.99", childBirthDate: "2020-11-28", bookletVerified: true },
	naac: { bookletVerified: true, equipmentEndorsementVerified: true },
	mov: { entitlementVerified: true, dependentEligibilityVerified: true },
})
const state = (type = "pwd", overrides = {}) =>
	createStatutoryBenefitState({
		beneficiaryType: type,
		beneficiaryIdNo: "000001",
		transactionDate: "2026-11-28",
		verification: verification(),
		...overrides,
	})
const line = (codes, overrides = {}) => ({
	lineNo: 1,
	productServiceId: 1,
	productType: "product",
	quantity: "1",
	grossSalesVatInclusive: "1120.00",
	classification: {
		version: 1,
		categoryCodes: codes,
		evidence: "Reviewed item scope",
		reviewedById: "reviewer",
		reviewedAt: "2026-11-28T00:00:00Z",
		lpgUnitKg: "11",
		keroseneUnitLitres: "1",
	},
	...overrides,
})
const resolve = (codes, type = "pwd", overrides = {}, row = {}) =>
	resolveStatutoryLineBenefit(line(codes, row), state(type, overrides))

test("all eight fixed categories have usable labels and policy versions", () => {
	assert.equal(STATUTORY_CATEGORY_CODES.length, 8)
	for (const code of STATUTORY_CATEGORY_CODES) assert.ok(STATUTORY_CATEGORY_LABELS[code])
	assert.equal(resolve(["sc_pwd_20"]).policyVersion, STATUTORY_POLICY_VERSION)
})
test("calendar weeks are Sunday through Saturday across month/year boundaries", () => {
	assert.deepEqual(statutoryBenefitCalendarWeek("2026-11-28T01:00:00Z"), {
		startDate: "2026-11-22",
		endDate: "2026-11-28",
		endExclusiveDate: "2026-11-29",
	})
	assert.deepEqual(statutoryBenefitCalendarWeek("2026-11-29"), {
		startDate: "2026-11-29",
		endDate: "2026-12-05",
		endExclusiveDate: "2026-12-06",
	})
	assert.equal(statutoryBenefitCalendarWeek("2027-01-01").startDate, "2026-12-27")
	assert.equal(statutoryBenefitCalendarWeek("2026-02-30"), undefined)
})
test("rolling month arithmetic clamps month-end and leap dates", () => {
	assert.equal(statutoryBenefitAddMonths("2026-01-31", 5), "2026-06-30")
	assert.equal(statutoryBenefitAddMonths("2024-02-29", 12), "2025-02-28")
	assert.equal(statutoryBenefitAddMonths("invalid", 5), undefined)
})
for (const [name, override] of [
	["ad-hoc", { productServiceId: null }],
	["missing classification", { classification: null }],
	["unreviewed", { classification: { ...line([]).classification, reviewedById: "" } }],
	[
		"unknown classification",
		{ classification: { ...line([]).classification, categoryCodes: ["all_goods_20"] } },
	],
	[
		"missing scope evidence",
		{ classification: { ...line(["sc_pwd_20"]).classification, evidence: "" } },
	],
])
	test(`${name} lines remain unclassified ordinary sales`, () => {
		assert.equal(resolve(["sc_pwd_20"], "pwd", {}, override).status, "unclassified")
	})
test("a selected catalogue item alone does not grant a benefit or block ordinary sale", () => {
	assert.equal(resolve([]).status, "not_eligible")
	const ordinary = state(null, { beneficiaryIdNo: null })
	assert.deepEqual(ordinary.errors, [])
	assert.equal(resolveStatutoryLineBenefit(line(["sc_pwd_20"]), ordinary).status, "not_eligible")
	assert.equal(
		resolve(["sc_pwd_20"], "pwd", {}, { excludeFromStatutoryBenefit: true }).status,
		"not_eligible"
	)
})
test("goods-only classifications do not grant benefits to service/fee lines", () => {
	for (const [code, type] of [
		["bnpc_general_5", "pwd"],
		["solo_parent_child_goods_10", "solo_parent"],
		["naac_sports_equipment_20", "national_athlete_coach"],
	]) {
		assert.equal(resolve([code], type, {}, { productType: "service" }).status, "not_eligible")
	}
	assert.equal(resolve(["bnpc_lpg_5", "bnpc_kerosene_5"]).status, "verification_required")
})
for (const fields of [
	{ identityVerified: false },
	{ personalUseVerified: false },
	{ evidenceReference: "   " },
])
	test(`global evidence is required: ${Object.keys(fields)[0]}`, () => {
		assert.equal(
			resolve(["sc_pwd_20"], "pwd", { verification: { ...verification(), ...fields } }).status,
			"verification_required"
		)
	})
test("invalid beneficiary pair/date is reviewable rather than granting a rate", () => {
	for (const overrides of [
		{ beneficiaryIdNo: "" },
		{ beneficiaryType: null },
		{ transactionDate: "2026-02-30" },
	]) {
		const selected = state("pwd", overrides)
		assert.ok(selected.errors.length)
		assert.equal(
			resolveStatutoryLineBenefit(line(["sc_pwd_20"]), selected).status,
			"verification_required"
		)
	}
})
for (const type of ["pwd", "senior_citizen"])
	test(`${type} gets only covered20%, preferred over5%, with document evidence`, () => {
		const decision = resolve(["bnpc_general_5", "sc_pwd_20"], type)
		assert.deepEqual(decision.benefit, {
			rate: "0.20",
			vatTreatment: "exempt",
			discountBasis: "net_of_vat",
			eligibleGrossAmount: "1120.00",
		})
		assert.equal(decision.capEligibleAmount, undefined)
		assert.equal(
			resolve(["sc_pwd_20"], type, {
				verification: { ...verification(), scPwd20DocumentsVerified: false },
			}).status,
			"verification_required"
		)
		assert.equal(resolve(["solo_parent_child_goods_10"], type).status, "not_eligible")
	})
test("BNPC5% preserves taxable classification and allocates the weekly cap across lines", () => {
	const selected = state()
	const first = resolveStatutoryLineBenefit(
		line(["bnpc_general_5"], { grossSalesVatInclusive: "1000.00" }),
		selected
	)
	assert.deepEqual(first.benefit, {
		rate: "0.05",
		vatTreatment: "discounted_vat",
		discountBasis: "retail_price",
		eligibleGrossAmount: "1000.00",
	})
	assert.equal(selected.remainingWeeklyCents, 250000n)
	commitStatutoryBenefitUsage(selected, first)
	const second = resolveStatutoryLineBenefit(
		line(["bnpc_general_5"], { lineNo: 2, grossSalesVatInclusive: "2000.00" }),
		selected
	)
	assert.equal(second.capEligibleAmount, "1500.00")
	commitStatutoryBenefitUsage(selected, second)
	assert.equal(selected.remainingWeeklyCents, 0n)
	assert.equal(
		resolveStatutoryLineBenefit(line(["bnpc_general_5"]), selected).status,
		"not_eligible"
	)
})
test("an unapplied candidate or winning regular promotion does not consume allowance", () => {
	const selected = state("pwd", {
		verification: {
			...verification(),
			bnpc: { ...verification().bnpc, remainingWeeklyAmount: "50.00" },
		},
	})
	const candidate = resolveStatutoryLineBenefit(line(["bnpc_general_5"]), selected)
	assert.equal(candidate.benefit.eligibleGrossAmount, "50.00")
	assert.equal(
		resolveStatutoryLineBenefit(line(["bnpc_general_5"]), selected).capEligibleAmount,
		"50.00"
	)
	commitStatutoryBenefitUsage(selected, candidate)
	commitStatutoryBenefitUsage(selected, candidate)
	assert.equal(selected.remainingWeeklyCents, 0n)
})

for (const beneficiaryType of ["senior_citizen", "pwd"]) {
	test(`${beneficiaryType}: BNPC purchases above 2,500 discount only the weekly maximum base`, () => {
		const selected = state(beneficiaryType)
		const decision = resolveStatutoryLineBenefit(
			line(["bnpc_general_5"], {
				grossSalesVatInclusive: "3000.00",
			}),
			selected
		)
		const result = calculateInvoiceAmounts({
			lines: [
				{
					quantity: "1",
					unitPrice: "3000.00",
					taxType: "vatable",
					taxRate: "0.12",
					vatInclusive: true,
					statutoryBenefit: decision.benefit,
				},
			],
		})
		assert.equal(decision.capEligibleAmount, "2500.00")
		assert.equal(result.scPwdDiscount, "125.00")
		assert.equal(result.netAmount, "2875.00")
		assert.equal(result.lines[0].benefit.vatExemptionAmount, "0.00")
		assert.equal(result.lines[0].taxType, "vatable")
		assert.ok(Number(result.vatAmount) > 0)
		commitStatutoryBenefitUsage(selected, decision)
		assert.equal(selected.remainingWeeklyCents, 0n)
		assert.equal(selected.remainingWeeklyDiscountCents, 0n)
	})
}

test("many individually rounded BNPC lines cannot exceed the actual 125 weekly discount", () => {
	const selected = state()
	const inputs = []
	let used = 0n
	for (let index = 0; index < 10; index++) {
		const price = index < 9 ? "250.10" : "249.10"
		const decision = resolveStatutoryLineBenefit(
			line(["bnpc_general_5"], {
				lineNo: index + 1,
				grossSalesVatInclusive: price,
			}),
			selected
		)
		const input = {
			quantity: "1",
			unitPrice: price,
			taxType: "vatable",
			taxRate: "0.12",
			vatInclusive: true,
			statutoryBenefit: decision.benefit,
		}
		const result = calculateInvoiceAmounts({ lines: [input] })
		assert.equal(result.isComplete, true)
		used += parseInvoiceMoneyCents(result.scPwdDiscount)
		assert.ok(used <= 12500n)
		commitStatutoryBenefitUsage(selected, decision)
		inputs.push(input)
	}
	const result = calculateInvoiceAmounts({ lines: inputs })
	assert.equal(result.scPwdDiscount, "125.00")
	assert.equal(result.netAmount, "2375.00")
	assert.equal(selected.remainingWeeklyDiscountCents, 0n)
	assert.equal(selected.remainingWeeklyCents, 81n)
	assert.equal(
		resolveStatutoryLineBenefit(line(["bnpc_general_5"]), selected).status,
		"not_eligible"
	)
	// A fresh verified week starts at the statutory limits, without unused carryover.
	const followingWeek = state("pwd", { transactionDate: "2026-11-29" })
	assert.equal(followingWeek.remainingWeeklyCents, 250000n)
	assert.equal(followingWeek.remainingWeeklyDiscountCents, 12500n)
})

test("a smaller server discount balance limits the retail base independently of purchase allowance", () => {
	const selected = state("pwd", {
		verification: {
			...verification(),
			bnpc: { ...verification().bnpc, remainingWeeklyDiscountAmount: "0.01" },
		},
	})
	const decision = resolveStatutoryLineBenefit(line(["bnpc_general_5"]), selected)
	assert.equal(decision.capEligibleAmount, "0.29")
	const result = calculateInvoiceAmounts({
		lines: [
			{
				quantity: "1",
				unitPrice: "1120.00",
				taxType: "vatable",
				taxRate: "0.12",
				vatInclusive: true,
				statutoryBenefit: decision.benefit,
			},
		],
	})
	assert.equal(result.scPwdDiscount, "0.01")
	commitStatutoryBenefitUsage(selected, decision)
	assert.equal(selected.remainingWeeklyDiscountCents, 0n)
	assert.equal(selected.remainingWeeklyCents, 249971n)
})

test("stale BNPC decisions cannot overdraw an independently reserved discount budget", () => {
	const selected = state("pwd", {
		verification: {
			...verification(),
			bnpc: { ...verification().bnpc, remainingWeeklyDiscountAmount: "0.10" },
		},
	})
	const first = resolveStatutoryLineBenefit(
		line(["bnpc_general_5"], { grossSalesVatInclusive: "1.10" }),
		selected
	)
	const second = resolveStatutoryLineBenefit(
		line(["bnpc_general_5"], { lineNo: 2, grossSalesVatInclusive: "1.10" }),
		selected
	)
	commitStatutoryBenefitUsage(selected, first)
	assert.equal(selected.remainingWeeklyDiscountCents, 4n)
	assert.throws(() => commitStatutoryBenefitUsage(selected, second), /allowance changed/)
})

test("the server's actual discount budget is independent of its adjusted purchase balance", () => {
	const selected = state("pwd", {
		verification: {
			...verification(),
			bnpc: {
				...verification().bnpc,
				remainingWeeklyAmount: "1000.00",
				remainingWeeklyDiscountAmount: "100.00",
			},
		},
	})
	assert.equal(selected.remainingWeeklyCents, 100000n)
	assert.equal(selected.remainingWeeklyDiscountCents, 10000n)
	const decision = resolveStatutoryLineBenefit(
		line(["bnpc_general_5"], { grossSalesVatInclusive: "1120.00" }),
		selected
	)
	assert.equal(decision.capEligibleAmount, "1000.00")
	commitStatutoryBenefitUsage(selected, decision)
	assert.equal(selected.remainingWeeklyCents, 0n)
	assert.equal(selected.remainingWeeklyDiscountCents, 5000n)
})

for (const balance of ["-1", "NaN", "125.01"]) {
	test(`invalid server discount balance requires review: ${balance}`, () => {
		assert.equal(
			resolve(["bnpc_general_5"], "pwd", {
				verification: {
					...verification(),
					bnpc: { ...verification().bnpc, remainingWeeklyDiscountAmount: balance },
				},
			}).status,
			"verification_required"
		)
	})
}
for (const bnpc of [
	undefined,
	{ ...verification().bnpc, bookletVerified: false },
	{ ...verification().bnpc, requirementsVerified: false },
	{ ...verification().bnpc, remainingWeeklyAmount: "2500.01" },
	{ ...verification().bnpc, remainingWeeklyAmount: "-1" },
])
	test(`missing or invalid BNPC context requires verification: ${JSON.stringify(bnpc)}`, () => {
		assert.equal(
			resolve(["bnpc_general_5"], "pwd", { verification: { ...verification(), bnpc } }).status,
			"verification_required"
		)
	})
test("explicit zero weekly allowance is ineligible rather than missing evidence", () => {
	assert.equal(
		resolve(["bnpc_general_5"], "pwd", {
			verification: {
				...verification(),
				bnpc: { ...verification().bnpc, remainingWeeklyAmount: "0.00" },
			},
		}).status,
		"not_eligible"
	)
})
test("LPG waits five calendar months and requires an explicit previous-purchase decision", () => {
	const checked = bnpc =>
		resolve(["bnpc_lpg_5"], "pwd", {
			verification: {
				...verification(),
				bnpc: { ...verification().bnpc, lpgNoPreviousPurchase: false, ...bnpc },
			},
		})
	assert.equal(checked({ lpgLastPurchaseDate: "2026-06-28" }).status, "eligible")
	assert.equal(checked({ lpgLastPurchaseDate: "2026-06-29" }).status, "not_eligible")
	assert.equal(checked({}).status, "verification_required")
	assert.equal(checked({ lpgLastPurchaseDate: "2027-01-01" }).status, "verification_required")
	assert.equal(checked({ lpgLastPurchaseDate: "2026-02-30" }).status, "verification_required")
})
test("LPG cannot bypass the11kg allowance with multiple units or separate lines", () => {
	const selected = state()
	const first = resolveStatutoryLineBenefit(
		line(["bnpc_lpg_5"], { quantity: "2", grossSalesVatInclusive: "2000.00" }),
		selected
	)
	assert.equal(first.benefit.eligibleGrossAmount, "1000.00")
	assert.equal(first.lpgKilograms, "11.000000")
	commitStatutoryBenefitUsage(selected, first)
	assert.equal(
		resolveStatutoryLineBenefit(line(["bnpc_lpg_5"], { lineNo: 2 }), selected).status,
		"not_eligible"
	)
	assert.equal(
		resolve(
			["bnpc_lpg_5"],
			"pwd",
			{},
			{ classification: { ...line(["bnpc_lpg_5"]).classification, lpgUnitKg: "22" } }
		).status,
		"not_eligible"
	)
})
test("LPG smaller units share one invoice allowance", () => {
	const selected = state()
	const row = line(["bnpc_lpg_5"], {
		grossSalesVatInclusive: "500.00",
		classification: { ...line(["bnpc_lpg_5"]).classification, lpgUnitKg: "5.5" },
	})
	for (let i = 0; i < 2; i++) {
		const decision = resolveStatutoryLineBenefit({ ...row, lineNo: i + 1 }, selected)
		assert.equal(decision.lpgKilograms, "5.500000")
		commitStatutoryBenefitUsage(selected, decision)
	}
	assert.equal(selected.remainingLpgMilligrams, 0n)
})
test("kerosene litres allocate proportionally and aggregate across invoice lines", () => {
	const selected = state()
	const decision = resolveStatutoryLineBenefit(
		line(["bnpc_kerosene_5"], { quantity: "3", grossSalesVatInclusive: "300.00" }),
		selected
	)
	assert.equal(decision.benefit.eligibleGrossAmount, "200.00")
	assert.equal(decision.keroseneLitres, "2.000000")
	commitStatutoryBenefitUsage(selected, decision)
	assert.equal(
		resolveStatutoryLineBenefit(line(["bnpc_kerosene_5"]), selected).status,
		"not_eligible"
	)
})
test("kerosene requires valid unit and remaining monthly evidence", () => {
	for (const remaining of [undefined, "2.000001", "-1"]) {
		assert.equal(
			resolve(["bnpc_kerosene_5"], "pwd", {
				verification: {
					...verification(),
					bnpc: { ...verification().bnpc, keroseneRemainingLitres: remaining },
				},
			}).status,
			"verification_required"
		)
	}
})
test("solo-parent10% is limited by income, child's age and booklet; never blanket household goods", () => {
	const decision = resolve(["solo_parent_child_goods_10"], "solo_parent")
	assert.equal(decision.benefit.rate, "0.10")
	assert.equal(decision.benefit.vatTreatment, "exempt")
	for (const solo of [
		{ annualIncome: "250000.00" },
		{ childBirthDate: "2019-11-28" },
		{ childBirthDate: "2027-01-01" },
	])
		assert.equal(
			resolve(["solo_parent_child_goods_10"], "solo_parent", {
				verification: { ...verification(), soloParent: { ...verification().soloParent, ...solo } },
			}).status,
			"not_eligible"
		)
	assert.equal(
		resolve(["solo_parent_child_goods_10"], "solo_parent", {
			verification: {
				...verification(),
				soloParent: { ...verification().soloParent, bookletVerified: false },
			},
		}).status,
		"verification_required"
	)
	assert.equal(resolve(["bnpc_general_5"], "solo_parent").status, "not_eligible")
})
test("NAAC retains original VAT and sports-equipment endorsement cannot be bypassed", () => {
	const decision = resolve(["naac_20"], "national_athlete_coach")
	assert.equal(decision.benefit.vatTreatment, "preserve_original_vat")
	assert.equal(decision.benefit.discountBasis, "net_of_vat")
	assert.equal(
		resolve(["naac_20", "naac_sports_equipment_20"], "national_athlete_coach", {
			verification: {
				...verification(),
				naac: { bookletVerified: true, equipmentEndorsementVerified: false },
			},
		}).status,
		"verification_required"
	)
	assert.equal(
		resolve(["naac_20"], "national_athlete_coach", {
			verification: { ...verification(), naac: { bookletVerified: false } },
		}).status,
		"verification_required"
	)
})
test("MOV uses the documented general discounted-VAT rule and verifies dependent entitlement", () => {
	for (const type of ["medal_of_valor_awardee", "medal_of_valor_dependent"]) {
		const decision = resolve(["mov_20"], type)
		assert.deepEqual(decision.benefit, {
			rate: "0.20",
			vatTreatment: "discounted_vat",
			discountBasis: "retail_price",
			eligibleGrossAmount: "1120.00",
		})
	}
	assert.equal(
		resolve(["mov_20"], "medal_of_valor_dependent", {
			verification: {
				...verification(),
				mov: { entitlementVerified: true, dependentEligibilityVerified: false },
			},
		}).status,
		"verification_required"
	)
})
test("stale concurrent decisions cannot overdraw a shared invoice allowance", () => {
	const selected = state("pwd", {
		verification: {
			...verification(),
			bnpc: { ...verification().bnpc, remainingWeeklyAmount: "1500.00" },
		},
	})
	const row = line(["bnpc_general_5"], { grossSalesVatInclusive: "1000.00" })
	const first = resolveStatutoryLineBenefit(row, selected)
	const second = resolveStatutoryLineBenefit({ ...row, lineNo: 2 }, selected)
	commitStatutoryBenefitUsage(selected, first)
	assert.throws(() => commitStatutoryBenefitUsage(selected, second), /recalculate/)
	assert.equal(selected.remainingWeeklyCents, 50000n)
})
