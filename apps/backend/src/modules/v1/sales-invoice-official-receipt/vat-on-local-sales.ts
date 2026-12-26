import { BadRequestException } from "@nestjs/common"
import { sql, type SQL } from "drizzle-orm"
import { z } from "zod"

import { invoiceMoney, parseInvoiceMoneyCents } from "@repo/contracts/invoice-calculation"
import {
	vatLocalSalesBuyerType,
	VatOnLocalSalesSummarySchema,
	type RbeTaxRegime,
	type VatOnLocalSalesRemittance,
	type VatOnLocalSalesSummary,
	type VatRemittanceReferences,
} from "@repo/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"

const localSalesEvidenceSchema = z.object({
	summary: VatOnLocalSalesSummarySchema,
	lineVatAmounts: z.record(z.string().regex(/^[1-9]\d*$/), z.string().regex(/^\d{1,14}\.\d{2}$/)),
})

export type LocalSalesEvidence = z.infer<typeof localSalesEvidenceSchema>

export function validateLocalSalesBuyer(
	remittance: VatOnLocalSalesRemittance,
	customerType?: string | null
) {
	const buyerType = vatLocalSalesBuyerType(customerType)
	if (remittance === "seller_b2c") {
		if (buyerType === "business")
			throw new BadRequestException("Choose a consumer or walk-in buyer for this sale.")
	} else if (buyerType !== "business") {
		throw new BadRequestException(
			"Select a business buyer with a valid TIN for buyer-remitted VAT."
		)
	}
}

export function validateVatRemittanceReferences(
	remittance: VatOnLocalSalesRemittance,
	input: VatRemittanceReferences
): VatRemittanceReferences {
	const { form0605Reference, form1600VtReference, form2307Reference } = input
	if (remittance === "seller_b2c")
		throw new BadRequestException("This invoice has no VAT to be remitted by the buyer.")
	if (remittance === "buyer_goods_ecozone") {
		if (form1600VtReference || form2307Reference)
			throw new BadRequestException("Record a Form 0605 reference for this invoice.")
		return form0605Reference ? { form0605Reference } : {}
	}
	if (form0605Reference)
		throw new BadRequestException("Record Form 1600-VT or Form 2307 references for this invoice.")
	return {
		...(form1600VtReference ? { form1600VtReference } : {}),
		...(form2307Reference ? { form2307Reference } : {}),
	}
}

export function validateLocalSalesSelection(input: {
	remittance: VatOnLocalSalesRemittance
	regime: RbeTaxRegime | null
	buyerTin?: string | null
	unsupportedInvoice?: boolean
}) {
	if (input.unsupportedInvoice)
		throw new BadRequestException("VAT on Local Sales is available on new electronic invoices.")
	if (!input.regime)
		throw new BadRequestException("Configure the seller's RBE tax incentive in Company Profile.")
	if (
		input.remittance !== "seller_b2c" &&
		!/^\d{9}(?:\d{5})?$/.test(input.buyerTin?.replace(/[-\s]/g, "") ?? "")
	)
		throw new BadRequestException(
			"Select a business buyer with a valid TIN for buyer-remitted VAT."
		)
	return input.remittance
}

export function localSalesTaxForLine(
	taxType: string | null | undefined,
	rate: string | undefined,
	sellerIsNonVat: boolean
) {
	if (taxType === "non_vat" && sellerIsNonVat) return "0.12"
	if (taxType !== "vatable") return null
	if (Number(rate) !== 0.12)
		throw new BadRequestException("VAT on Local Sales requires the 12% VAT treatment.")
	return "0.12"
}

export function summarizeVatOnLocalSales(
	remittance: VatOnLocalSalesRemittance,
	taxableSales: string,
	vatAmount: string,
	sellerReceivable: string,
	withholdingTax: string
): VatOnLocalSalesSummary {
	const vat = parseInvoiceMoneyCents(vatAmount)!
	const receivable = parseInvoiceMoneyCents(sellerReceivable)!
	const cwt = parseInvoiceMoneyCents(withholdingTax)!
	const gross = remittance === "seller_b2c" ? receivable : receivable + vat
	if (gross > 9_999_999_999_999_999n)
		throw new BadRequestException(
			"The gross transaction value exceeds the supported monetary limit."
		)
	return {
		remittance,
		taxableSales: invoiceMoney(parseInvoiceMoneyCents(taxableSales)!),
		vatAmount: invoiceMoney(vat),
		grossTransactionValue: invoiceMoney(gross),
		amountDueToSeller: invoiceMoney(receivable > cwt ? receivable - cwt : 0n),
	}
}

export function readLocalSalesEvidence(value: unknown): LocalSalesEvidence | null {
	if (value === null || value === undefined) return null
	const result = localSalesEvidenceSchema.safeParse(value)
	if (!result.success)
		throw new BadRequestException(
			"Review the saved VAT on Local Sales classification before continuing."
		)
	return result.data
}

export function latestLocalSalesEvidence(invoiceId: SQL, companyId: SQL) {
	return sql`(
		SELECT a.new_values->'vatOnLocalSalesEvidence' FROM audit_logs a
		WHERE a.company_id = ${companyId} AND a.entity_id = ${invoiceId}::text
			AND a.module = 'sales-invoice' AND a.entity_name = 'sales_invoice'
			AND a.action IN (${"create"}, ${"update"}, ${"post"})
			AND a.new_values ? 'vatOnLocalSalesEvidence'
		ORDER BY a.id DESC LIMIT 1
	)`
}
