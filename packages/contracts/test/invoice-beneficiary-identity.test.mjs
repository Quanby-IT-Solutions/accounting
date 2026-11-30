import assert from "node:assert/strict"
import test from "node:test"

import {
	CreateSalesInvoiceSchema,
	SalesInvoiceReceiptPreviewSchema,
	SalesInvoiceSchema,
	UpdateSalesInvoiceSchema,
} from "../dist/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema.js"
import { BENEFICIARY_ID_TYPES } from "../dist/receipt-template.js"

const invoice = {
	companyId: "synthetic-company",
	transactionDate: "2026-11-28",
	lineItems: [{ description: "Synthetic sale", quantity: "1", unitPrice: "112.00" }],
}

for (const [name, schema, base] of [
	["create", CreateSalesInvoiceSchema, invoice],
	["update", UpdateSalesInvoiceSchema, { ...invoice, id: 42 }],
]) {
	test(`${name} accepts all six typed IDs without requesting a discount`, () => {
		for (const beneficiaryIdType of BENEFICIARY_ID_TYPES) {
			const result = schema.parse({ ...base, beneficiaryIdType, beneficiaryIdNo: "  TEST-ID  " })
			assert.equal(result.beneficiaryIdType, beneficiaryIdType)
			assert.equal(result.beneficiaryIdNo, "TEST-ID")
			assert.equal(result.oscaPwdIdNo, undefined)
			assert.equal(result.scPwdDiscount, "0.00")
		}
	})
	test(`${name} distinguishes omitted metadata from an explicit null clear`, () => {
		assert.equal(schema.parse(base).beneficiaryIdType, undefined)
		assert.equal(schema.parse(base).beneficiaryIdNo, undefined)
		const cleared = schema.parse({ ...base, beneficiaryIdType: null, beneficiaryIdNo: null })
		assert.equal(cleared.beneficiaryIdType, null)
		assert.equal(cleared.beneficiaryIdNo, null)
	})
	test(`${name} rejects incomplete, unknown and oversized beneficiary identities`, () => {
		for (const fields of [
			{ beneficiaryIdType: "pwd" },
			{ beneficiaryIdNo: "TEST-ID" },
			{ beneficiaryIdType: null, beneficiaryIdNo: "TEST-ID" },
			{ beneficiaryIdType: "pwd", beneficiaryIdNo: null },
			{ beneficiaryIdType: "pwd", beneficiaryIdNo: "   " },
			{ beneficiaryIdType: "unknown", beneficiaryIdNo: "TEST-ID" },
			{ beneficiaryIdType: "pwd", beneficiaryIdNo: "X".repeat(121) },
		])
			assert.equal(schema.safeParse({ ...base, ...fields }).success, false)
	})
	test(`${name} keeps the legacy SC/PWD policy separate and requires matching verification IDs`, () => {
		assert.equal(schema.safeParse({ ...base, oscaPwdIdNo: "LEGACY-ID" }).success, true)
		for (const beneficiaryIdType of BENEFICIARY_ID_TYPES) {
			const matching = {
				...base,
				beneficiaryIdType,
				beneficiaryIdNo: "ID-1",
				oscaPwdIdNo: " ID-1 ",
			}
			const isScPwd = ["senior_citizen", "pwd"].includes(beneficiaryIdType)
			assert.equal(schema.safeParse(matching).success, isScPwd)
			assert.equal(schema.safeParse({ ...matching, oscaPwdIdNo: "OTHER-ID" }).success, false)
		}
	})
	test(`${name} does not accept client-authored statutory rate evidence`, () => {
		const parsed = schema.parse({
			...base,
			statutoryDiscountBreakdown: [{ discountRate: "0.05", vatExemptionRate: "0.12" }],
		})
		assert.equal(parsed.statutoryDiscountBreakdown, undefined)
	})
}

test("saved invoice and preview outputs accept the recorded statutory calculation shape and legacy null", () => {
	const proof = [
		{
			lineNo: 1,
			description: "Synthetic sale",
			discountRate: "0.20",
			discountBase: "100.00",
			discountAmount: "20.00",
			vatExemptionRate: "0.12",
			vatExemptionAmount: "12.00",
		},
	]
	for (const output of [SalesInvoiceSchema, SalesInvoiceReceiptPreviewSchema]) {
		assert.deepEqual(output.shape.statutoryDiscountBreakdown.parse(proof), proof)
		assert.equal(output.shape.statutoryDiscountBreakdown.parse(null), null)
		assert.equal(output.shape.statutoryDiscountBreakdown.parse(undefined), undefined)
	}
})

for (const [name, schema, base] of [
	["create", CreateSalesInvoiceSchema, invoice],
	["update", UpdateSalesInvoiceSchema, { ...invoice, id: 42 }],
]) {
	test(`${name} accepts verification facts and line opt-outs, never caller policy decisions`, () => {
		const verification = {
			identityVerified: true,
			personalUseVerified: true,
			evidenceReference: "Reviewed synthetic documents",
			bnpc: { bookletVerified: true, requirementsVerified: true, remainingWeeklyAmount: "2500.00" },
		}
		const parsed = schema.parse({
			...base,
			statutoryBenefitVerification: verification,
			lineItems: [
				{
					...invoice.lineItems[0],
					excludeFromStatutoryBenefit: true,
					classification: { categoryCodes: ["sc_pwd_20"] },
					statutoryBenefit: { rate: "1" },
					eligibility: true,
				},
			],
		})
		assert.deepEqual(parsed.statutoryBenefitVerification, verification)
		assert.equal(parsed.lineItems[0].excludeFromStatutoryBenefit, true)
		for (const key of ["classification", "statutoryBenefit", "eligibility"])
			assert.equal(parsed.lineItems[0][key], undefined)
		assert.equal(
			schema.parse({ ...base, statutoryBenefitVerification: null }).statutoryBenefitVerification,
			null
		)
	})
	test(`${name} rejects forged verifier metadata, rates and malformed eligibility evidence`, () => {
		const verification = {
			identityVerified: true,
			personalUseVerified: true,
			evidenceReference: "Reviewed",
		}
		for (const extra of [
			{ verifiedById: "forged" },
			{ verifiedAt: "2026-11-28" },
			{ policyVersion: "forged" },
			{ rate: "0.20" },
			{ eligibility: true },
		])
			assert.equal(
				schema.safeParse({ ...base, statutoryBenefitVerification: { ...verification, ...extra } })
					.success,
				false
			)
		for (const details of [
			{ bnpc: { bookletVerified: true, requirementsVerified: true, remainingWeeklyAmount: "NaN" } },
			{
				bnpc: {
					bookletVerified: true,
					requirementsVerified: true,
					remainingWeeklyAmount: "2500.00",
					remainingWeeklyDiscountAmount: "125.00",
				},
			},
			{ evidenceReference: " " },
			{ soloParent: { annualIncome: "-1", childBirthDate: "2024-01-01", bookletVerified: true } },
		])
			assert.equal(
				schema.safeParse({ ...base, statutoryBenefitVerification: { ...verification, ...details } })
					.success,
				false
			)
	})
}

test("saved outputs retain policy and original-price evidence without accepting it on invoice writes", () => {
	const verification = {
		identityVerified: true,
		personalUseVerified: true,
		evidenceReference: "Reviewed",
		verifiedById: "actor",
		verifiedAt: "2026-11-28T00:00:00Z",
		policyVersion: "2026-11-28",
		bnpc: {
			bookletVerified: true,
			requirementsVerified: true,
			remainingWeeklyAmount: "2500.00",
			remainingWeeklyDiscountAmount: "124.99",
		},
	}
	const proof = [
		{
			lineNo: 1,
			description: "Synthetic BNPC item",
			discountRate: "0.05",
			discountBase: "1120.00",
			discountAmount: "56.00",
			vatExemptionRate: "0",
			vatExemptionAmount: "0.00",
			policyCode: "bnpc_general_5",
			policyVersion: "2026-11-28",
			capEligibleAmount: "1120.00",
			originalDiscountAmount: "0.00",
			originalTaxType: "vatable",
			originalTaxRate: "0.12",
			originalVatInclusive: true,
			sourceDiscountAmount: "56.00",
			sourceNetAmount: "1064.00",
			vatTreatment: "discounted_vat",
			discountBasis: "retail_price",
		},
	]
	for (const output of [SalesInvoiceSchema, SalesInvoiceReceiptPreviewSchema]) {
		assert.deepEqual(output.shape.statutoryBenefitVerification.parse(verification), verification)
		assert.deepEqual(output.shape.statutoryDiscountBreakdown.parse(proof), proof)
	}
})

test("saved outputs retain a qualified higher promotion without inventing its actual rate", () => {
	const proof = [
		{
			lineNo: 1,
			description: "Synthetic covered purchase",
			discountRate: null,
			discountSource: "regular_promotion",
			statutoryDiscountRate: "0.2",
			discountBase: "1000.00",
			discountAmount: "500.00",
			vatExemptionRate: "0.12",
			vatExemptionAmount: "120.00",
			originalDiscountAmount: "560.00",
			policyCode: "sc_pwd_20",
			policyVersion: "2026-11-28",
		},
	]
	for (const output of [SalesInvoiceSchema, SalesInvoiceReceiptPreviewSchema])
		assert.deepEqual(output.shape.statutoryDiscountBreakdown.parse(proof), proof)
	assert.equal(
		CreateSalesInvoiceSchema.parse({ ...invoice, statutoryDiscountBreakdown: proof })
			.statutoryDiscountBreakdown,
		undefined
	)
	assert.equal(
		UpdateSalesInvoiceSchema.parse({ ...invoice, id: 42, statutoryDiscountBreakdown: proof })
			.statutoryDiscountBreakdown,
		undefined
	)
})
