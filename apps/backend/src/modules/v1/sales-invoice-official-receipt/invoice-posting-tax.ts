import { and, eq, inArray } from "drizzle-orm"

import { parseInvoiceMoneyCents } from "@repo/contracts/invoice-calculation"
import type { DBClient } from "@repo/db/client"
import { taxConfigurations, type salesInvoiceLines, type salesInvoices } from "@repo/db/schema"

type InvoiceTaxSnapshot = Pick<
	typeof salesInvoices.$inferSelect,
	| "companyId"
	| "sellerVatRegistrationType"
	| "netAmount"
	| "vatableAmount"
	| "vatExemptAmount"
	| "zeroRatedAmount"
	| "outputVatAmount"
>
type PostingTaxLine = Pick<
	typeof salesInvoiceLines.$inferSelect,
	"taxConfigId" | "taxType" | "outputVatAmount"
>
type TaxTreatment = NonNullable<PostingTaxLine["taxType"]>

const ZERO_RATE_TREATMENTS = new Set<TaxTreatment>([
	"vat_exempt",
	"zero_rated",
	"non_vat",
	"out_of_scope",
])

function legacyExemptTreatment(invoice: InvoiceTaxSnapshot): TaxTreatment | undefined {
	const net = parseInvoiceMoneyCents(invoice.netAmount)
	if (
		net === null ||
		net <= 0n ||
		parseInvoiceMoneyCents(invoice.vatExemptAmount) !== net ||
		parseInvoiceMoneyCents(invoice.vatableAmount) !== 0n ||
		parseInvoiceMoneyCents(invoice.zeroRatedAmount) !== 0n ||
		parseInvoiceMoneyCents(invoice.outputVatAmount) !== 0n
	)
		return undefined
	if (invoice.sellerVatRegistrationType === "vat") return "vat_exempt"
	if (invoice.sellerVatRegistrationType === "non_vat") return "non_vat"
	return undefined
}

/** Recover missing legacy links from recorded zero-tax facts, without changing their treatment. */
export async function resolveInvoicePostingTaxLines<Line extends PostingTaxLine>(
	db: Pick<DBClient, "select">,
	invoice: InvoiceTaxSnapshot,
	lines: Line[]
): Promise<Line[]> {
	if (lines.every(line => line.taxConfigId !== null && line.taxConfigId !== undefined)) return lines

	const legacyTreatment = legacyExemptTreatment(invoice)
	const treatments = lines.map(line => {
		if (
			(line.taxConfigId !== null && line.taxConfigId !== undefined) ||
			parseInvoiceMoneyCents(line.outputVatAmount) !== 0n
		)
			return undefined
		if (line.taxType) {
			return ZERO_RATE_TREATMENTS.has(line.taxType) ? line.taxType : undefined
		}
		return legacyTreatment
	})
	const requested = [...new Set(treatments.filter((type): type is TaxTreatment => !!type))]
	if (!requested.length) return lines

	const candidates = await db
		.select()
		.from(taxConfigurations)
		.where(
			and(
				eq(taxConfigurations.companyId, invoice.companyId),
				eq(taxConfigurations.isActive, true),
				inArray(taxConfigurations.taxType, requested)
			)
		)

	return lines.map((line, index) => {
		const treatment = treatments[index]
		if (!treatment) return line
		const matches = candidates.filter(
			tax =>
				tax.companyId === invoice.companyId &&
				tax.isActive &&
				tax.taxType === treatment &&
				Number.isFinite(Number(tax.rate)) &&
				Number(tax.rate) === 0
		)
		if (matches.length !== 1) return line
		return { ...line, taxConfigId: matches[0]!.id, taxType: treatment }
	})
}
