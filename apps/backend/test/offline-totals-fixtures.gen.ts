/**
 * RON-341: expected values for the phone's port of the invoice calculation
 * (`apps/mobile/lib/features/offline/data/totals/`), written to
 * `apps/mobile/test/fixtures/offline_totals/`. Every expected value is what
 * the real server code answers: `previewTotals` of the sales-invoice service
 * (the draft save's pricing path, without the posting requirements an offline
 * sync does not have) over an in-memory stand-in for its reads, and
 * the contract's calculator and allocator. No database and no network. Never
 * hand-edit the JSON.
 *
 *   pnpm --filter @repo/backend exec jest --config test/jest-offline-totals.config.cjs
 */
import { BadRequestException } from "@nestjs/common"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { inspect } from "node:util"
import { runInNewContext } from "node:vm"
import ts from "typescript"

import {
	CreateSalesInvoiceSchema,
	WithholdingTaxAllocationSchema,
} from "@repo/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"
import { companies, productsServices, taxConfigurations } from "@repo/db/schema"

import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"

import { allocateGroupStatutoryDiscount } from "../../../packages/contracts/src/bir-functional"
import {
	calculateInvoiceAmounts,
	invoiceMoney,
	parseInvoiceMoneyCents,
} from "../../../packages/contracts/src/invoice-calculation"
import { SalesInvoiceOfficialReceiptService } from "../src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({ createDBClient: () => ({}) }))
jest.mock("@repo/contracts", () => jest.requireActual("../../../packages/contracts/src/app-routes"))
jest.mock("@/common/security/company-branch-scope", () => ({
	...jest.requireActual("@/common/security/company-branch-scope"),
	requireCompanyBranchScope: jest.fn(),
}))

const OUT = resolve(__dirname, "../../mobile/test/fixtures/offline_totals")
const TODAY = "2026-11-30"
const COMPANY = "synthetic-company"

// ---- the saved catalog -------------------------------------------------------

const TAXES = [
	{ id: 1, taxType: "vatable", rate: "0.1200" },
	{ id: 2, taxType: "vat_exempt", rate: "0.0000" },
	{ id: 3, taxType: "zero_rated", rate: "0.0000" },
	{ id: 4, taxType: "out_of_scope", rate: "0.0000" },
	{ id: 5, taxType: "non_vat", rate: "0.0000" },
]

const classified = (categoryCodes: string[], extra: Record<string, string> = {}) => ({
	version: 1,
	categoryCodes,
	evidence: "Synthetic review",
	reviewedById: "synthetic-reviewer",
	reviewedAt: "2026-11-01T00:00:00.000Z",
	...extra,
})

type Item = {
	id: number
	name: string
	type: "product" | "service" | "fee"
	taxConfigId: number | null
	statutoryDiscountClassification: ReturnType<typeof classified> | null
	isFood: boolean
}

const item = (
	id: number,
	codes: string[] | null,
	extra: Partial<Item> & { units?: Record<string, string> } = {}
): Item => {
	const { units, ...rest } = extra
	return {
		id,
		name: `Synthetic item ${id}`,
		type: "product",
		taxConfigId: 1,
		statutoryDiscountClassification: codes ? classified(codes, units) : null,
		isFood: false,
		...rest,
	}
}

const ITEMS: Item[] = [
	item(101, ["sc_pwd_20"]),
	item(102, ["sc_pwd_20"], { type: "service" }),
	item(103, ["bnpc_general_5"]),
	item(104, ["bnpc_lpg_5"], { units: { lpgUnitKg: "11" } }),
	item(105, ["bnpc_kerosene_5"], { units: { keroseneUnitLitres: "0.75" } }),
	item(106, ["solo_parent_child_goods_10"]),
	item(107, ["naac_20"]),
	item(108, ["naac_sports_equipment_20"]),
	item(109, ["mov_20"]),
	item(110, ["sc_pwd_20"], { isFood: true, type: "service" }),
	item(111, null, { isFood: true }),
	item(112, null),
	item(113, null, { taxConfigId: 5 }),
	item(114, null, { taxConfigId: 3 }),
	item(115, ["bnpc_lpg_5", "bnpc_kerosene_5"]),
	item(116, []),
	item(117, ["naac_20", "mov_20"], { taxConfigId: 2 }),
	item(118, ["bnpc_general_5"], { type: "service" }),
	item(119, null, { isFood: true, taxConfigId: 2 }),
]
const NON_VAT_ITEMS: Item[] = ITEMS.map(row => ({ ...row, taxConfigId: row.id % 2 ? 5 : 2 }))

const CATALOGS = {
	vat: { sellerVatRegistrationType: "vat", taxes: TAXES, items: ITEMS },
	non_vat: { sellerVatRegistrationType: "non_vat", taxes: TAXES, items: NON_VAT_ITEMS },
	unconfigured: { sellerVatRegistrationType: "unconfigured", taxes: TAXES, items: ITEMS },
	no_exempt_tax: {
		sellerVatRegistrationType: "vat",
		taxes: TAXES.filter(tax => tax.id !== 2),
		items: ITEMS,
	},
}
type CatalogName = keyof typeof CATALOGS

// ---- the service over an in-memory database ---------------------------------

function fakeDb(name: CatalogName) {
	const catalog = CATALOGS[name]
	const regime = catalog.sellerVatRegistrationType
	const rows = (table: unknown): unknown[] => {
		if (table === companies)
			return [
				{
					issuingScope: "goods_and_services",
					businessTaxRegime: regime === "unconfigured" ? null : regime,
					regime: regime === "unconfigured" ? null : regime,
				},
			]
		if (table === productsServices)
			return catalog.items.map(row => ({
				...row,
				companyId: COMPANY,
				status: "active",
				description: null,
				cost: "0",
				salesAccountId: null,
				inventoryAccountId: null,
				cogsAccountId: null,
			}))
		if (table === taxConfigurations)
			return catalog.taxes.map(tax => ({ ...tax, companyId: COMPANY, isActive: true }))
		return []
	}
	const db = {
		select: () => ({
			from: (table: unknown) => ({
				where: () =>
					Object.assign(Promise.resolve(rows(table)), {
						// The only limited tax read is the active VAT-exempt one.
						limit: async () =>
							table === taxConfigurations
								? rows(table)
										.filter(row => (row as { taxType: string }).taxType === "vat_exempt")
										.slice(0, 1)
								: rows(table).slice(0, 1),
					}),
			}),
		}),
		execute: async (query: unknown) => {
			const text = inspect(query, { depth: 8, breakLength: Infinity })
			if (text.includes("information_schema")) return { rows: [{ ok: 1 }] }
			if (text.includes("is_food = true"))
				return { rows: catalog.items.filter(row => row.isFood).map(({ id }) => ({ id })) }
			return { rows: [] }
		},
		transaction: async <T>(run: (tx: unknown) => Promise<T>): Promise<T> => run(db),
	}
	return db
}

/** The service's own withholding rules, which it does not export. */
function withholdingAdjustments() {
	const source = readFileSync(
		resolve(
			__dirname,
			"../src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service.ts"
		),
		"utf8"
	)
	const from = source.indexOf("function normalizeWithholdingTaxAllocation(")
	const to = source.indexOf("function invoiceNotes(")
	if (from < 0 || to < from) throw new Error("The service's adjustment functions have moved.")
	const code = ts.transpileModule(source.slice(from, to), {
		compilerOptions: { target: ts.ScriptTarget.ES2022 },
	}).outputText
	return runInNewContext(`${code}; normalizedInvoiceAdjustments`, {
		BadRequestException,
		WithholdingTaxAllocationSchema,
		parseInvoiceMoneyCents,
		invoiceMoney,
	}) as (input: unknown, totals: unknown) => { withholdingTaxAllocation: unknown }
}
const adjustments = withholdingAdjustments()

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any

async function priceOnServer(name: CatalogName, payload: Record<string, unknown>) {
	const input = CreateSalesInvoiceSchema.strict().parse(payload)
	const db = fakeDb(name)
	const service: Loose = Object.create(SalesInvoiceOfficialReceiptService.prototype)
	service.db = db
	service.assertCompany = async () => undefined
	service.assertCreateUpdatePreconditions = async () => undefined
	service.assertInvoiceScope = async () => undefined
	let raw: string | undefined
	let totals: Loose
	const compute = service.computeTotals
	service.computeTotals = async (...args: unknown[]) => {
		// Offline sync saves with `draftOnly`, so no posting mappings are required
		// (the preview asks for them).
		args[3] = false
		try {
			return await compute.apply(service, args)
		} catch (error) {
			raw ??= (error as Error).message
			throw error
		}
	}
	const group = service.applyGroupAllocation
	service.applyGroupAllocation = async (...args: unknown[]) => {
		totals = await group.apply(service, args)
		return totals
	}
	try {
		const preview = await service.previewTotals(input, "synthetic-actor")
		return {
			expected: {
				transactionDate: preview.transactionDate,
				grossAmount: preview.grossAmount,
				discountAmount: preview.discountAmount,
				vatableAmount: preview.vatableAmount,
				vatExemptAmount: preview.vatExemptAmount,
				zeroRatedAmount: preview.zeroRatedAmount,
				outputVatAmount: preview.outputVatAmount,
				netAmount: preview.netAmount,
				statutoryDiscountAmount: preview.statutoryDiscountAmount,
				withholdingTax: preview.withholdingTax,
				withholdingTaxAllocation: adjustments(input, totals).withholdingTaxAllocation,
				amountDue: preview.amountDue,
				lines: preview.lines.map((line: Loose, index: number) => ({
					lineNo: line.lineNo,
					productServiceId: line.productServiceId,
					description: line.description,
					quantity: line.quantity,
					unitPrice: line.unitPrice,
					discountAmount: line.discountAmount,
					taxConfigId: line.taxConfigId,
					taxType: line.taxType,
					vatInclusive: line.vatInclusive,
					vatAmount: line.vatAmount,
					netAmount: line.netAmount,
					grossAmount: line.grossAmount,
					revenueAmount: totals.lines[index].revenueAmount,
				})),
				statutoryDiscountBreakdown: totals.statutoryDiscountBreakdown ?? null,
				groupDiscountAllocation: totals.groupDiscountAllocation ?? null,
			},
		}
	} catch (error) {
		if (!(error instanceof BadRequestException)) throw error
		return { refused: raw ?? error.message }
	}
}

// ---- named invoices ----------------------------------------------------------

type Line = Record<string, unknown>
const line = (quantity: string, unitPrice: string, extra: Line = {}): Line => ({
	description: "Synthetic line",
	quantity,
	unitPrice,
	...extra,
})
const product = (id: number, quantity: string, unitPrice: string, extra: Line = {}) =>
	line(quantity, unitPrice, {
		productServiceId: id,
		discountAmount: "0",
		vatInclusive: true,
		...extra,
	})

const verification = (extra: Record<string, unknown> = {}) => ({
	identityVerified: true,
	personalUseVerified: true,
	evidenceReference: "Synthetic ID sighted",
	...extra,
})
const bnpc = (extra: Record<string, unknown> = {}) => ({
	bookletVerified: true,
	requirementsVerified: true,
	remainingWeeklyAmount: "2500.00",
	lpgNoPreviousPurchase: true,
	keroseneRemainingLitres: "2",
	...extra,
})
const beneficiary = (type: string, extra: Record<string, unknown> = {}) => ({
	beneficiaryIdType: type,
	beneficiaryIdNo: "SYNTHETIC-0001",
	discountBeneficiaryName: "Synthetic Buyer",
	discountBeneficiaryAddress: "1 Synthetic Street",
	statutoryBenefitVerification: verification(extra),
})
const senior = (extra: Record<string, unknown> = {}) =>
	beneficiary("senior_citizen", { scPwd20DocumentsVerified: true, bnpc: bnpc(), ...extra })
const solo = (soloParent: Record<string, unknown>) =>
	beneficiary("solo_parent", {
		soloParent: {
			annualIncome: "200000.00",
			childBirthDate: "2022-05-31",
			bookletVerified: true,
			...soloParent,
		},
	})
const naac = beneficiary("national_athlete_coach", {
	naac: { bookletVerified: true, equipmentEndorsementVerified: true },
})
const mov = beneficiary("medal_of_valor_dependent", {
	mov: { entitlementVerified: true, dependentEligibilityVerified: true },
})
const diner = (classification: string, extra: Record<string, unknown> = {}) => ({
	name: `Synthetic ${classification}`,
	idNo: "ID-1",
	classification,
	...extra,
})

type Named = [string, CatalogName, Line[], Record<string, unknown>?]

const NAMED: Named[] = [
	["vat-inclusive", "vat", [line("1", "1120.00", { taxConfigId: 1 })]],
	["vat-inclusive-rounding", "vat", [line("3", "199.99", { taxConfigId: 1 })]],
	["vat-exclusive", "vat", [line("2.5", "333.33", { taxConfigId: 1, vatInclusive: false })]],
	["half-cent-quantity", "vat", [line("0.0005", "10.00", { taxConfigId: 1 })]],
	["one-cent", "vat", [line("1", "0.01", { taxConfigId: 1 })]],
	["zero-price", "vat", [line("1", "0.00", { taxConfigId: 1 })]],
	[
		"zero-rated-and-exempt",
		"vat",
		[
			line("2", "150.00", { taxConfigId: 3 }),
			line("1", "500.00", { taxConfigId: 2 }),
			line("1", "75.00", { taxConfigId: 4 }),
		],
	],
	["no-tax-is-exempt", "vat", [line("1", "99.99")]],
	["discount-inclusive", "vat", [line("7", "14.29", { taxConfigId: 1, discountAmount: "10.01" })]],
	[
		"discount-exclusive",
		"vat",
		[line("7", "14.29", { taxConfigId: 1, discountAmount: "10.01", vatInclusive: false })],
	],
	["discount-too-large", "vat", [line("1", "10.00", { taxConfigId: 1, discountAmount: "10.01" })]],
	["discount-empty", "vat", [line("1", "10.00", { taxConfigId: 1, discountAmount: "x" })]],
	["bad-quantity", "vat", [line("0", "10.00", { taxConfigId: 1 })]],
	["bad-price", "vat", [line("1", "10.001", { taxConfigId: 1 })]],
	["too-large", "vat", [line("9999999999", "99999999999999.99", { taxConfigId: 1 })]],
	["unknown-tax", "vat", [line("1", "1.00", { taxConfigId: 99 })]],
	["unknown-item", "vat", [product(999, "1", "1.00")]],
	["item-default-tax", "vat", [product(114, "1", "100.00")]],
	["non-vat", "non_vat", [product(113, "1", "1000.00"), product(112, "1", "250.00")]],
	["non-vat-vatable-refused", "non_vat", [line("1", "1.00", { taxConfigId: 1 })]],
	["non-vat-untaxed-refused", "non_vat", [line("1", "1.00")]],
	["non-vat-additional-vat", "non_vat", [product(113, "1", "1.00")], { additionalVat: "1.00" }],
	[
		"additional-vat-matches",
		"vat",
		[line("1", "1120.00", { taxConfigId: 1 })],
		{ additionalVat: "120.00" },
	],
	[
		"additional-vat-differs",
		"vat",
		[line("1", "1120.00", { taxConfigId: 1 })],
		{ additionalVat: "119.99" },
	],
	["cwt", "vat", [line("1", "11200.00", { taxConfigId: 1 })], { withholdingTax: "200.00" }],
	["cwt-too-large", "vat", [line("1", "112.00", { taxConfigId: 1 })], { withholdingTax: "100.01" }],
	[
		"cwt-exact-base",
		"vat",
		[line("1", "112.00", { taxConfigId: 1 })],
		{ withholdingTax: "100.00" },
	],
	[
		"cwt-split",
		"vat",
		[
			line("1", "1120.00", { taxConfigId: 1 }),
			line("1", "500.00", { taxConfigId: 2 }),
			line("1", "300.00", { taxConfigId: 3 }),
		],
		{
			withholdingTax: "30.00",
			withholdingTaxAllocation: { vatable: "20.00", vat_exempt: "5", zero_rated: "5.0" },
		},
	],
	[
		"cwt-split-sum",
		"vat",
		[line("1", "1120.00", { taxConfigId: 1 }), line("1", "500.00", { taxConfigId: 2 })],
		{ withholdingTax: "30.00", withholdingTaxAllocation: { vatable: "20.00" } },
	],
	[
		"cwt-split-over",
		"vat",
		[line("1", "1120.00", { taxConfigId: 1 }), line("1", "5.00", { taxConfigId: 2 })],
		{
			withholdingTax: "30.00",
			withholdingTaxAllocation: { vatable: "20.00", vat_exempt: "10.00" },
		},
	],
	[
		"cwt-split-absent-class",
		"vat",
		[line("1", "1120.00", { taxConfigId: 1 })],
		{ withholdingTax: "30.00", withholdingTaxAllocation: { vatable: "30.00", zero_rated: "0.00" } },
	],
	[
		"cwt-split-zero",
		"vat",
		[line("1", "1120.00", { taxConfigId: 1 })],
		{ withholdingTaxAllocation: { vatable: "0.00" } },
	],
	[
		"manual-discount-refused",
		"vat",
		[line("1", "1.00", { taxConfigId: 1 })],
		{ scPwdDiscount: "0.10" },
	],
	[
		"osca-without-verification",
		"vat",
		[product(101, "1", "1120.00")],
		{ oscaPwdIdNo: "SYNTHETIC-0001" },
	],

	// Statutory benefits
	["sc-20", "vat", [product(101, "1", "1120.00")], senior()],
	[
		"pwd-20-service",
		"vat",
		[product(102, "3", "333.33")],
		beneficiary("pwd", { scPwd20DocumentsVerified: true }),
	],
	[
		"sc-20-documents-missing",
		"vat",
		[product(101, "1", "1120.00")],
		senior({ scPwd20DocumentsVerified: false }),
	],
	[
		"sc-20-exclusive-price",
		"vat",
		[product(101, "1", "1000.00", { vatInclusive: false })],
		senior(),
	],
	[
		"sc-20-promotion-wins",
		"vat",
		[product(101, "1", "1120.00", { discountAmount: "560.00" })],
		senior(),
	],
	[
		"sc-20-promotion-loses",
		"vat",
		[product(101, "1", "1120.00", { discountAmount: "56.00" })],
		senior(),
	],
	[
		"sc-20-excluded-line",
		"vat",
		[
			product(101, "1", "1120.00", { excludeFromStatutoryBenefit: true }),
			product(101, "1", "560.00"),
		],
		senior(),
	],
	["sc-20-no-exempt-tax", "no_exempt_tax", [product(101, "1", "1120.00")], senior()],
	["sc-20-non-vat", "non_vat", [product(101, "1", "1000.00")], senior()],
	[
		"sc-20-unreviewed-and-free",
		"vat",
		[
			product(112, "1", "100.00"),
			line("1", "100.00", { taxConfigId: 1 }),
			product(116, "1", "10.00"),
			product(101, "1", "0.00"),
		],
		senior(),
	],
	[
		"sc-incomplete-identity",
		"vat",
		[product(101, "1", "1120.00")],
		{ statutoryBenefitVerification: verification({ scPwd20DocumentsVerified: true }) },
	],
	[
		"sc-identity-unverified",
		"vat",
		[product(101, "1", "1120.00")],
		senior({ identityVerified: false }),
	],
	[
		"sc-with-cwt",
		"vat",
		[product(101, "1", "1120.00"), line("1", "1120.00", { taxConfigId: 1 })],
		{
			...senior(),
			withholdingTax: "36.00",
			withholdingTaxAllocation: { vatable: "20.00", vat_exempt: "16.00" },
		},
	],
	[
		"bnpc",
		"vat",
		[product(103, "1", "1000.00"), product(103, "2", "999.99"), product(103, "1", "800.00")],
		senior(),
	],
	[
		"bnpc-weekly-exhausted",
		"vat",
		[product(103, "1", "2500.00"), product(103, "1", "10.00")],
		senior(),
	],
	[
		"bnpc-discount-cap",
		"vat",
		[product(103, "1", "333.33"), product(103, "1", "333.33")],
		senior({ bnpc: bnpc({ remainingWeeklyAmount: "400.01" }) }),
	],
	[
		"bnpc-promotion-wins",
		"vat",
		[
			product(103, "1", "100.00", { discountAmount: "50.00" }),
			product(103, "1", "100.00", { discountAmount: "1.00" }),
		],
		senior(),
	],
	[
		"bnpc-unverified",
		"vat",
		[product(103, "1", "100.00")],
		senior({ bnpc: bnpc({ bookletVerified: false }) }),
	],
	["bnpc-service", "vat", [product(118, "1", "100.00")], senior()],
	[
		"bnpc-exempt-tax",
		"vat",
		[
			product(103, "1", "100.00", { taxConfigId: 2 }),
			product(103, "1", "100.00", { taxConfigId: 3 }),
		],
		senior(),
	],
	["bnpc-non-vat", "non_vat", [product(103, "1", "100.00")], senior()],
	["lpg", "vat", [product(104, "1", "950.00")], senior()],
	["lpg-over-limit", "vat", [product(104, "2", "950.00")], senior()],
	["lpg-second-line", "vat", [product(104, "1", "950.00"), product(104, "1", "950.00")], senior()],
	[
		"lpg-recent",
		"vat",
		[product(104, "1", "950.00")],
		senior({ bnpc: bnpc({ lpgNoPreviousPurchase: false, lpgLastPurchaseDate: "2026-07-01" }) }),
	],
	[
		"lpg-five-months",
		"vat",
		[product(104, "1", "950.00")],
		senior({ bnpc: bnpc({ lpgNoPreviousPurchase: false, lpgLastPurchaseDate: "2026-06-30" }) }),
	],
	[
		"lpg-month-end",
		"vat",
		[product(104, "1", "950.00")],
		senior({ bnpc: bnpc({ lpgNoPreviousPurchase: false, lpgLastPurchaseDate: "2026-09-30" }) }),
	],
	[
		"lpg-no-history",
		"vat",
		[product(104, "1", "950.00")],
		senior({ bnpc: bnpc({ lpgNoPreviousPurchase: false }) }),
	],
	["kerosene", "vat", [product(105, "2", "90.00"), product(105, "2", "90.00")], senior()],
	["kerosene-exhausted", "vat", [product(105, "4", "90.00"), product(105, "1", "90.00")], senior()],
	["conflicting-fuel", "vat", [product(115, "1", "90.00")], senior()],
	["solo-parent", "vat", [product(106, "3", "249.75")], solo({})],
	["solo-parent-age", "vat", [product(106, "1", "100.00")], solo({ childBirthDate: "2019-11-30" })],
	[
		"solo-parent-under-seven",
		"vat",
		[product(106, "1", "100.00")],
		solo({ childBirthDate: "2019-12-01" }),
	],
	["solo-parent-income", "vat", [product(106, "1", "100.00")], solo({ annualIncome: "250000.00" })],
	["naac", "vat", [product(107, "1", "1120.00"), product(108, "1", "999.99")], naac],
	["naac-promotion", "vat", [product(107, "1", "1120.00", { discountAmount: "500.00" })], naac],
	["naac-exempt-item", "vat", [product(117, "1", "1000.00")], naac],
	[
		"mov",
		"vat",
		[product(109, "1", "1120.00"), product(109, "3", "33.33", { vatInclusive: false })],
		mov,
	],
	["mov-non-vat", "non_vat", [product(109, "1", "100.00")], mov],
	["mov-not-covered", "vat", [product(101, "1", "100.00")], mov],

	// Shared bills
	[
		"group-per-person",
		"vat",
		[product(111, "4", "250.00"), product(112, "1", "100.00")],
		{ groupHeadCount: 4, groupBeneficiaries: [diner("senior_citizen"), diner("pwd")] },
	],
	[
		"group-tie-rounding",
		"vat",
		[product(111, "1", "0.42")],
		{ groupHeadCount: 3, groupBeneficiaries: [diner("senior_citizen"), diner("solo_parent")] },
	],
	[
		"group-exclusive-shares",
		"vat",
		[
			product(111, "1", "1000.00", { discountAmount: "10.00" }),
			product(112, "1", "560.00", { vatInclusive: false }),
		],
		{
			groupHeadCount: 3,
			groupBeneficiaries: [
				diner("national_athlete_coach", { exclusiveShare: 333.33, tin: "000-000-000" }),
				diner("medal_of_valor_awardee", { exclusiveShare: 200 }),
			],
		},
	],
	[
		"group-with-exempt-food",
		"vat",
		[product(111, "1", "1000.00"), product(119, "1", "100.00"), product(114, "1", "50.00")],
		{
			groupHeadCount: 2,
			groupDiscountMode: "per_person",
			groupBeneficiaries: [diner("pwd", { exclusiveShare: 5 })],
		},
	],
	[
		"group-separate",
		"vat",
		[product(111, "1", "1000.00")],
		{
			groupHeadCount: 1,
			groupDiscountMode: "separate_invoice",
			groupBeneficiaries: [diner("senior_citizen")],
		},
	],
	[
		"group-separate-two",
		"vat",
		[product(111, "1", "1000.00")],
		{
			groupHeadCount: 2,
			groupDiscountMode: "separate_invoice",
			groupBeneficiaries: [diner("senior_citizen"), diner("pwd")],
		},
	],
	[
		"group-shares-over",
		"vat",
		[product(111, "1", "100.00")],
		{ groupHeadCount: 2, groupBeneficiaries: [diner("pwd", { exclusiveShare: 101 })] },
	],
	[
		"group-head-count",
		"vat",
		[product(111, "1", "100.00")],
		{ groupBeneficiaries: [diner("pwd")] },
	],
	[
		"group-no-food",
		"vat",
		[product(112, "1", "100.00")],
		{ groupHeadCount: 2, groupBeneficiaries: [diner("pwd")] },
	],
	[
		"group-exclusive-price",
		"vat",
		[product(111, "1", "100.00", { vatInclusive: false })],
		{ groupHeadCount: 2, groupBeneficiaries: [diner("pwd")] },
	],
	[
		"group-non-vat",
		"non_vat",
		[product(111, "1", "100.00")],
		{ groupHeadCount: 2, groupBeneficiaries: [diner("pwd")] },
	],
	[
		"group-unconfigured",
		"unconfigured",
		[product(111, "1", "100.00")],
		{ groupHeadCount: 2, groupBeneficiaries: [diner("pwd")] },
	],
	[
		"group-and-beneficiary",
		"vat",
		[product(101, "1", "100.00")],
		{ ...senior(), groupHeadCount: 2, groupBeneficiaries: [diner("pwd")] },
	],
	[
		"group-with-cwt",
		"vat",
		[product(111, "4", "250.00"), product(112, "1", "112.00")],
		{ groupHeadCount: 4, groupBeneficiaries: [diner("senior_citizen")], withholdingTax: "10.00" },
	],
]

// ---- seeded sweeps -----------------------------------------------------------

let seed = 341
const random = (below: number) => {
	seed = (seed * 48271) % 2147483647
	return seed % below
}
const pick = <T>(values: readonly T[]): T => values[random(values.length)]!
const chance = (percent: number) => random(100) < percent
const money = (maxCents: number) => invoiceMoney(BigInt(random(maxCents)))
const quantity = () =>
	chance(60) ? String(1 + random(5)) : `${random(20)}.${String(1 + random(9999)).padStart(4, "0")}`

function sweptInvoice(index: number): Named {
	const catalog: CatalogName = chance(80) ? "vat" : chance(75) ? "non_vat" : "unconfigured"
	const kind = index % 3 === 0 ? "plain" : index % 3 === 1 ? "benefit" : "group"
	let extra: Record<string, unknown> = {}
	let ids: number[] = [101, 103, 112, 113, 114]
	if (kind === "benefit") {
		const picked = pick([
			[senior(), [101, 102, 103, 104, 105, 112]],
			[senior({ bnpc: bnpc({ remainingWeeklyAmount: money(250000) }) }), [103, 104, 105]],
			[solo({}), [106, 112]],
			[naac, [107, 108, 117]],
			[mov, [109, 117]],
		] as const)
		extra = picked[0]
		ids = [...picked[1]]
	}
	if (kind === "group") {
		ids = [111, 111, 111, 112, 119]
		const count = 1 + random(3)
		const exclusive = chance(30)
		extra = {
			groupHeadCount: count + random(4),
			groupBeneficiaries: Array.from({ length: count }, () =>
				diner(
					pick([
						"senior_citizen",
						"pwd",
						"national_athlete_coach",
						"solo_parent",
						"medal_of_valor_awardee",
					]),
					exclusive ? { exclusiveShare: (1 + random(40000)) / 100 } : {}
				)
			),
		}
	}
	const lines = Array.from({ length: 1 + random(4) }, () => {
		const price = money(pick([100, 5000, 100000, 500000]))
		const count = quantity()
		const id = pick(ids)
		const made = chance(kind === "plain" ? 50 : 90)
			? product(id, count, price, {})
			: line(
					count,
					price,
					chance(85) ? { taxConfigId: pick(catalog === "non_vat" ? [2, 4, 5] : [1, 2, 3, 4]) } : {}
				)
		if (chance(30)) made.discountAmount = money(Math.max(1, Math.floor(Number(price) * 60)))
		if (chance(kind === "group" ? 3 : 20)) made.vatInclusive = false
		return made
	})
	if (chance(25)) extra = { ...extra, withholdingTax: money(pick([100, 2000, 50000])) }
	return [`swept-${index}`, catalog, lines, extra]
}

function calculatorCases() {
	const taxTypes = ["vatable", "vat_exempt", "zero_rated", "non_vat", "out_of_scope"] as const
	return Array.from({ length: 240 }, (_, index) => {
		const historicalRecord = index % 8 === 0
		const statutoryDiscountEligible = !historicalRecord && index % 8 === 1
		const sellerIsNonVat = chance(20)
		const lines = Array.from({ length: 1 + random(3) }, () => {
			const unitPrice = money(pick([100, 5000, 100000, 500000]))
			const count = chance(3) ? pick(["", "0", "1.00001", "-1"]) : quantity()
			const gross = Math.round(Number(count) * Number(unitPrice) * 100) || 1
			const taxType = sellerIsNonVat
				? pick(["vat_exempt", "non_vat", "out_of_scope", "vatable"] as const)
				: pick(taxTypes)
			const made: Loose = {
				quantity: count,
				unitPrice,
				taxType: chance(3) ? null : taxType,
				taxRate: taxType === "vatable" ? pick(["0.12", "0.1200", "0.05", "0"]) : "0",
				vatInclusive: chance(70),
			}
			if (chance(35)) made.discountAmount = money(Math.max(1, gross))
			if (historicalRecord) made.recordedVatAmount = money(Math.max(1, Math.floor(gross / 8)))
			if (statutoryDiscountEligible) made.vatExemptionRate = pick(["0.12", "0"])
			if (!historicalRecord && !statutoryDiscountEligible && chance(55)) {
				const inclusive = calculateInvoiceAmounts({
					lines: [{ ...made, discountAmount: "0" }],
					sellerIsNonVat,
				})
				const full = inclusive.isComplete ? inclusive.totalSalesVatInclusive : "0.00"
				made.statutoryBenefit = {
					rate: pick(["0.05", "0.10", "0.20"]),
					vatTreatment: pick(["exempt", "discounted_vat", "preserve_original_vat"]),
					discountBasis: pick(["net_of_vat", "retail_price"]),
					eligibleGrossAmount: chance(75) ? full : money(Math.max(1, gross)),
					...(chance(15) ? { recordedDiscountSelection: "statutory" } : {}),
				}
			}
			return made
		})
		const input = {
			lines,
			sellerIsNonVat,
			historicalRecord,
			statutoryDiscountEligible,
			...(chance(20) ? { withholdingTax: money(pick([100, 5000])) } : {}),
		}
		return { id: `calculator-${index}`, input, expected: calculateInvoiceAmounts(input) }
	})
}

/** Shares around the VAT ties, where binary rounding differs from half up. */
function groupCases() {
	const gross = [
		...Array.from({ length: 60 }, (_, index) => 14 * (2 * index + 1)),
		...Array.from({ length: 40 }, () => 14 * (2 * random(2_000_000) + 1)),
		...Array.from({ length: 100 }, () => 1 + random(5_000_000)),
	]
	return gross.map((cents, index) => {
		const headCount = 1 + (index < 100 ? 0 : random(5))
		const count = 1 + random(headCount)
		const input = {
			gross: invoiceMoney(BigInt(cents)),
			vatSeller: index % 10 !== 9,
			headCount,
			classifications: Array.from({ length: count }, () =>
				pick([
					"senior_citizen",
					"pwd",
					"national_athlete_coach",
					"solo_parent",
					"medal_of_valor_dependent",
				])
			),
		}
		const result = allocateGroupStatutoryDiscount({
			grossVatInclusive: cents / 100,
			vatRate: input.vatSeller ? 0.12 : 0,
			headCount,
			beneficiaries: input.classifications.map(classification => ({
				name: "Synthetic",
				idNo: "ID-1",
				classification: classification as "pwd",
			})),
		})
		return { id: `group-${index}`, input, expected: result }
	})
}

const rows = (values: unknown[]) =>
	`[\n${values.map(value => JSON.stringify(value)).join(",\n")}\n]\n`

it("writes the offline totals parity fixtures", async () => {
	jest.useFakeTimers({
		now: new Date(`${TODAY}T04:00:00Z`),
		doNotFake: ["nextTick", "setImmediate"],
	})
	jest.mocked(requireCompanyBranchScope).mockResolvedValue({
		companyId: COMPANY,
		branchId: 1,
		actor: {},
	} as never)

	const named = [...NAMED, ...Array.from({ length: 270 }, (_, index) => sweptInvoice(index))]
	const invoices = []
	for (const [id, catalog, lineItems, extra] of named) {
		const payload = {
			companyId: COMPANY,
			branchId: 1,
			transactionDate: TODAY,
			salesType: "cash",
			lineItems,
			...extra,
		}
		invoices.push({ id, catalog, payload, ...(await priceOnServer(catalog, payload)) })
	}

	mkdirSync(OUT, { recursive: true })
	writeFileSync(resolve(OUT, "catalogs.json"), `${JSON.stringify(CATALOGS, null, "\t")}\n`)
	writeFileSync(resolve(OUT, "invoices.json"), rows(invoices))
	writeFileSync(resolve(OUT, "calculator.json"), rows(calculatorCases()))
	writeFileSync(resolve(OUT, "groups.json"), rows(groupCases()))

	const refused = invoices.filter(row => "refused" in row).length
	process.stdout.write(`invoices ${invoices.length}, refused ${refused}\n`)
	jest.useRealTimers()
}, 120_000)
