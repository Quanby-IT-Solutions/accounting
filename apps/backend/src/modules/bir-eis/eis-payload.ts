import { philippineDateOnly } from "@/common/dates/philippine-business-date"

import { EIS_MAX_LINE_ITEMS_PER_DOCUMENT } from "./eis-payload-limits"

/** BIR's public CAS v2.1 format. Source facts are captured at posting, never read again at send time. */
export class EisPayloadError extends Error {
	constructor(readonly code: string) {
		super(code)
	}
}
type ObjectRow = Record<string, unknown>
function object(value: unknown): ObjectRow {
	if (!value || typeof value !== "object" || Array.isArray(value))
		throw new EisPayloadError("EIS_SNAPSHOT_INVALID")
	return value as ObjectRow
}
function text(value: unknown, code: string, required = true, limit = 500) {
	if (
		typeof value !== "string" ||
		value.length > limit ||
		/[\u0000-\u001f\u007f]/.test(value) ||
		(required && !value.trim())
	)
		throw new EisPayloadError(code)
	return value.trim()
}
function cents(value: unknown, allowNegative = false): bigint {
	const pattern = allowNegative ? /^-?\d+(?:\.\d{1,2})?$/ : /^\d+(?:\.\d{1,2})?$/
	if (typeof value !== "string" || !pattern.test(value))
		throw new EisPayloadError("EIS_AMOUNT_INVALID")
	const negative = value.startsWith("-")
	const unsigned = negative ? value.slice(1) : value
	const [whole, part = ""] = unsigned.split(".")
	const amount = BigInt(whole!) * 100n + BigInt(part.padEnd(2, "0"))
	return negative ? -amount : amount
}
function numeric(value: bigint, allowNegative = false) {
	if ((!allowNegative && value < 0n) || value > BigInt(Number.MAX_SAFE_INTEGER))
		throw new EisPayloadError("EIS_AMOUNT_RANGE")
	if (value < -BigInt(Number.MAX_SAFE_INTEGER)) throw new EisPayloadError("EIS_AMOUNT_RANGE")
	const result = Number(value) / 100
	if (cents(result.toFixed(2), true) !== value) throw new EisPayloadError("EIS_AMOUNT_PRECISION")
	return result
}
function quantity(value: unknown) {
	if (typeof value !== "string" || !/^\d+(?:\.\d{1,4})?$/.test(value))
		throw new EisPayloadError("EIS_QUANTITY_INVALID")
	const result = Number(value)
	if (
		!Number.isFinite(result) ||
		result <= 0 ||
		result > 1_000_000_000 ||
		Number(result.toFixed(4)) !== result
	)
		throw new EisPayloadError("EIS_QUANTITY_INVALID")
	return result
}
function tin(value: unknown, required: boolean) {
	const source = text(value, "EIS_TIN_REQUIRED", required, 30)
	if (!source && !required) return { Tin: "", BranchCd: "" }
	const match = /^(\d{3})-?(\d{3})-?(\d{3})(?:-?(\d{3}|\d{5}))?$/.exec(source)
	if (!match) throw new EisPayloadError("EIS_TIN_INVALID")
	return {
		Tin: `${match[1]}${match[2]}${match[3]}`,
		BranchCd: match[4]?.padStart(5, "0") ?? "00000",
	}
}
function issueDay(value: unknown) {
	const source = text(value, "EIS_ISSUE_DATE_INVALID")
	const date =
		/^((?!0000)\d{4}-\d{2}-\d{2})(?:T(?:[01]\d|2[0-3]):\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/.exec(
			source
		)?.[1]
	if (!date) throw new EisPayloadError("EIS_ISSUE_DATE_INVALID")
	const calendarDay = new Date(`${date}T00:00:00.000Z`)
	if (!Number.isFinite(calendarDay.getTime()) || calendarDay.toISOString().slice(0, 10) !== date)
		throw new EisPayloadError("EIS_ISSUE_DATE_INVALID")
	if (source === date) return date.replace(/-/g, "")
	const instant = new Date(source)
	if (!Number.isFinite(instant.getTime())) throw new EisPayloadError("EIS_ISSUE_DATE_INVALID")
	const localDay = philippineDateOnly(instant)
	if (!/^\d{4}-\d{2}-\d{2}$/.test(localDay) || localDay.startsWith("0000"))
		throw new EisPayloadError("EIS_ISSUE_DATE_INVALID")
	return localDay.replace(/-/g, "")
}

export function buildEisDocuments(
	raw: Record<string, unknown>,
	accreditationId: string
): Record<string, unknown>[] {
	if (
		raw.version !== 1 ||
		raw.profile !== "cas-v2.1" ||
		typeof accreditationId !== "string" ||
		accreditationId.length !== 8 ||
		!/^[A-Za-z0-9]{8}$/.test(accreditationId)
	)
		throw new EisPayloadError("EIS_PROFILE_INVALID")
	const invoice = object(raw.invoice),
		seller = object(raw.seller),
		buyer = object(raw.buyer)
	const invoiceId = invoice.id
	if (typeof invoiceId !== "number" || !Number.isSafeInteger(invoiceId) || invoiceId <= 0)
		throw new EisPayloadError("EIS_SOURCE_INVALID")
	if (
		!Array.isArray(raw.lines) ||
		!raw.lines.length ||
		raw.lines.length > EIS_MAX_LINE_ITEMS_PER_DOCUMENT
	)
		throw new EisPayloadError("EIS_LINES_INVALID")
	const creditMemo =
		raw.documentKind === "credit_memo" ||
		invoice.documentType === "credit_memo" ||
		invoice.documentKind === "credit_memo"
	const money = (value: unknown) => cents(value, creditMemo)
	const sellerTin = tin(seller.tin, true)
	const sellerBranch = text(seller.branchCode, "EIS_SELLER_BRANCH_REQUIRED", true, 5)
	if (!/^\d{5}$/.test(sellerBranch)) throw new EisPayloadError("EIS_SELLER_BRANCH_INVALID")
	if (!["vat", "non_vat"].includes(String(invoice.sellerVatRegistrationType)))
		throw new EisPayloadError("EIS_SELLER_REGISTRATION_REQUIRED")
	const sellerInfo = {
		...sellerTin,
		BranchCd: sellerBranch,
		Type: invoice.sellerVatRegistrationType === "vat" ? "0" : "1",
		RegNm: text(seller.registeredName, "EIS_SELLER_NAME_REQUIRED"),
		BusinessNm: text(seller.businessName, "EIS_SELLER_NAME_INVALID", false),
		Email: text(seller.email, "EIS_SELLER_EMAIL_REQUIRED"),
		RegAddr: text(seller.address, "EIS_SELLER_ADDRESS_REQUIRED"),
	}
	const buyerInfo = {
		...tin(buyer.tin, false),
		RegNm: text(buyer.name, "EIS_BUYER_NAME_REQUIRED"),
		BusinessNm: "",
		Email: text(buyer.email, "EIS_BUYER_EMAIL_INVALID", false),
		RegAddr: text(buyer.address, "EIS_BUYER_ADDRESS_REQUIRED"),
		DevAddr: "",
		AirNum: "",
		AirNumDt: "",
		LadNum: "",
		LadNumDt: "",
	}
	const ptuNum = text(seller.ptuNo, "EIS_PTU_NUMBER_REQUIRED", true, 100)
	const docNo = text(invoice.documentNo, "EIS_INVOICE_NUMBER_REQUIRED", true, 100)
	const day = issueDay(invoice.transactionDate)
	const groups = new Map<
		string,
		{
			items: ObjectRow[]
			net: bigint
			taxSales: bigint
			vat: bigint
			base: bigint
			sc: bigint
			pwd: bigint
			special: bigint
		}
	>()
	for (const item of raw.lines) {
		const line = object(item),
			treatment = line.taxType
		// These require a verified separate BIR mapping, not an inference from zero VAT.
		if (!["vatable", "vat_exempt", "zero_rated"].includes(String(treatment)))
			throw new EisPayloadError("EIS_TAX_CLASSIFICATION_REQUIRES_REVIEW")
		if (invoice.sellerVatRegistrationType === "non_vat" && treatment !== "vat_exempt")
			throw new EisPayloadError("EIS_SELLER_TAX_CONTRADICTION")
		const net = money(line.revenueAmount),
			vat = money(line.outputVatAmount)
		if (treatment !== "vatable" && vat !== 0n)
			throw new EisPayloadError("EIS_TAX_AMOUNT_CONTRADICTION")
		if (
			line.eisNetBase === null ||
			line.eisNetBase === undefined ||
			line.eisNetDiscount === null ||
			line.eisNetDiscount === undefined
		)
			throw new EisPayloadError("EIS_LINE_BASIS_REQUIRES_REVIEW")
		const base = money(line.eisNetBase),
			discount = money(line.eisNetDiscount)
		if ((!creditMemo && base < discount) || base - discount !== net)
			throw new EisPayloadError("EIS_LINE_TOTAL_MISMATCH")
		const qty = quantity(line.quantity)
		const pricedBase = base < 0n ? -base : base
		const unitCost = numeric(pricedBase, creditMemo) / qty
		if (!Number.isFinite(unitCost) || unitCost > Number.MAX_SAFE_INTEGER)
			throw new EisPayloadError("EIS_UNIT_COST_INVALID")
		const [quantityWhole, quantityPart = ""] = String(line.quantity).split(".")
		const quantityUnits = BigInt(quantityWhole!) * 10_000n + BigInt(quantityPart.padEnd(4, "0"))
		const unitScaled = (pricedBase * 100_000_000n + quantityUnits / 2n) / quantityUnits
		// UnitCost has six decimals; its extended value must round back to the exact SalesAmt.
		if (
			(unitScaled * quantityUnits + 50_000_000n) / 100_000_000n !== pricedBase ||
			unitScaled > BigInt(Number.MAX_SAFE_INTEGER)
		)
			throw new EisPayloadError("EIS_UNIT_COST_PRECISION")
		const signedUnitCost =
			base < 0n ? -Number(unitScaled) / 1_000_000 : Number(unitScaled) / 1_000_000
		const category = line.eisDiscountCategory ?? "regular"
		if (
			![
				"regular",
				"senior_citizen",
				"pwd",
				"national_athlete_coach",
				"solo_parent",
				"medal_of_valor_awardee",
				"medal_of_valor_dependent",
			].includes(String(category))
		)
			throw new EisPayloadError("EIS_DISCOUNT_CLASSIFICATION_REQUIRES_REVIEW")
		const headerDiscount = category !== "regular" ? discount : 0n
		const group = groups.get(String(treatment)) ?? {
			items: [],
			net: 0n,
			taxSales: 0n,
			vat: 0n,
			base: 0n,
			sc: 0n,
			pwd: 0n,
			special: 0n,
		}
		group.items.push({
			Nm: text(line.description, "EIS_ITEM_DESCRIPTION_REQUIRED"),
			Desc: text(line.description, "EIS_ITEM_DESCRIPTION_REQUIRED"),
			Qty: qty,
			Unit: text(line.unit, "EIS_ITEM_UNIT_REQUIRED", true, 30),
			UnitCost: signedUnitCost,
			SalesAmt: numeric(base, creditMemo),
			RegDscntAmt: numeric(discount - headerDiscount, creditMemo),
			SpeDscntAmt: 0,
			NetSales: numeric(net + headerDiscount, creditMemo),
		})
		if (category === "senior_citizen") group.sc += headerDiscount
		else if (category === "pwd") group.pwd += headerDiscount
		else group.special += headerDiscount
		group.net += net
		group.vat += vat
		group.base += base
		group.taxSales += line.eisTaxSales === undefined ? net : money(line.eisTaxSales)
		groups.set(String(treatment), group)
	}
	let allNet = 0n,
		allVat = 0n
	for (const group of groups.values()) {
		allNet += group.net
		allVat += group.vat
	}
	if (allNet + allVat !== money(invoice.netAmount) || allVat !== money(invoice.outputVatAmount))
		throw new EisPayloadError("EIS_INVOICE_TOTAL_MISMATCH")
	for (const [type, field] of [
		["vatable", "vatableAmount"],
		["vat_exempt", "vatExemptAmount"],
		["zero_rated", "zeroRatedAmount"],
	] as const)
		if ((groups.get(type)?.taxSales ?? 0n) !== money(invoice[field]))
			throw new EisPayloadError("EIS_TAX_SUMMARY_MISMATCH")
	const withholding = money(invoice.withholdingTax)
	const payable = allNet + allVat
	if (withholding !== 0n && withholding > (payable < 0n ? -payable : payable))
		throw new EisPayloadError("EIS_WITHHOLDING_INVALID")
	if (groups.size > 1 && withholding > 0n)
		throw new EisPayloadError("EIS_MIXED_WITHHOLDING_REQUIRES_ALLOCATION")
	return (["vatable", "zero_rated", "vat_exempt"] as const).flatMap((type, index) => {
		const group = groups.get(type)
		if (!group) return []
		// Keep the control value stable for this immutable invoice and tax class across attempts.
		const control = (BigInt(invoiceId) * 4n + BigInt(index))
			.toString(36)
			.toUpperCase()
			.padStart(8, "0")
		if (control.length !== 8) throw new EisPayloadError("EIS_INVOICE_ID_RANGE")
		return [
			{
				CompInvoiceId: docNo,
				IssueDtm: day,
				EisUniqueId: `${day}${accreditationId}${control}`,
				DocType: "01",
				TransClass: String(index + 1).padStart(2, "0"),
				CorrYN: creditMemo ? "Y" : "N",
				CorrectionCd: "",
				PrevUniqueId: "",
				Rmk1: "",
				SellerInfo: sellerInfo,
				BuyerInfo: buyerInfo,
				ItemList: group.items,
				TotNetItemSales: numeric(group.net + group.sc + group.pwd + group.special, creditMemo),
				// Ordinary promotions are line discounts; statutory categories are deducted once here.
				Discount: {
					ScAmt: numeric(group.sc, creditMemo),
					PwdAmt: numeric(group.pwd, creditMemo),
					RegAmt: 0,
					SpeAmt: numeric(group.special, creditMemo),
					Rmk2: "",
				},
				OtherTaxRev: 0,
				TotNetSalesAftDisct: numeric(group.net, creditMemo),
				VATAmt: numeric(group.vat, creditMemo),
				WithholdIncome: numeric(withholding, creditMemo),
				WithholdBusVAT: 0,
				WithholdBusPT: 0,
				OtherNonTaxCharge: 0,
				NetAmtPay: numeric(group.net + group.vat - withholding, creditMemo),
				PtuNum: ptuNum,
			},
		]
	})
}
