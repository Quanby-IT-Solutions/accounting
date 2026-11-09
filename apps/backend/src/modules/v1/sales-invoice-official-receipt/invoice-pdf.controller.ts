import {
	BadRequestException,
	Body,
	Controller,
	Header,
	Post,
	StreamableFile,
	UnauthorizedException,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import { z } from "zod"

import type { ReceiptPreviewData } from "@repo/contracts/receipt-template"

import { qlegalReceiptPreview, renderInvoicePdf } from "./qlegal-invoice-pdf"
import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

const text = z.string().max(4000)
const amount = z.number().finite()
const draftSchema = z
	.object({
		companyId: text.min(1),
		documentNo: text,
		branchId: text,
		terminalId: text,
		customerName: text,
		transactionDate: text,
		salesType: z.enum(["cash", "credit"]),
		documentLabel: z.enum(["Sales Invoice", "Service Invoice"]),
		taxTreatment: z
			.enum(["vatable", "vat_exempt", "zero_rated", "non_vat", "out_of_scope", "mixed"])
			.optional(),
		description: text,
		quantity: amount,
		unitPrice: amount,
		grossAmount: amount,
		discountAmount: amount,
		vatableSales: amount,
		outputVat: amount,
		netAmount: amount,
		calculationComplete: z.boolean().optional(),
		calculationErrors: z.array(text).max(100).optional(),
		totalSalesVatInclusive: amount.optional(),
		lessVat: amount.optional(),
		amountNetOfVat: amount.optional(),
		discountBase: amount.optional(),
		statutoryDiscountAmount: amount.optional(),
		lineItems: z
			.array(
				z.object({
					unit: text.optional(),
					description: text,
					quantity: amount,
					unitPrice: amount,
					amount,
					discountAmount: amount.optional(),
					vatAmount: amount.optional(),
					vatInclusive: z.boolean().optional(),
					calculationComplete: z.boolean().optional(),
				})
			)
			.max(100)
			.optional(),
	})
	.catchall(z.union([text, amount, z.boolean(), z.null()]))
const requestSchema = z.union([
	z.object({ id: z.number().int().positive() }),
	z.object({ receipt: draftSchema }),
])

@Controller({ path: "accounting/invoice-pdf", version: "1" })
export class InvoicePdfController {
	constructor(private readonly service: SalesInvoiceOfficialReceiptService) {}
	@Post()
	@Header("Cache-Control", "private, no-store")
	async pdf(@Body() body: unknown, @Session() session: UserSession) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const parsed = requestSchema.safeParse(body)
		if (!parsed.success) throw new BadRequestException("Invalid invoice PDF request.")
		const input = parsed.data
		let receipt: ReceiptPreviewData
		if ("id" in input) {
			const invoice = await this.service.get(input.id, session.user.id)
			const preview = await this.service.preview(input.id, session.user.id)
			receipt = qlegalReceiptPreview(invoice, preview)
		} else {
			receipt = {
				...input.receipt,
				isDraft: true,
				paymentRecorded: false,
			} as ReceiptPreviewData
			if (
				receipt.calculationComplete === false ||
				receipt.lineItems?.some(line => line.calculationComplete === false)
			)
				throw new BadRequestException(
					"Complete the invoice quantities, prices and tax treatments before downloading its calculated PDF."
				)
			// Authorization occurs before reading any company template or rendering.
			await this.service.getTemplate(receipt.companyId, "vat_invoice", session.user.id)
			await this.service.assertInvoiceScope(
				receipt.companyId,
				receipt.documentLabel === "Service Invoice" ? "service_invoice" : "sales_invoice"
			)
		}
		const template = await this.service.getTemplate(
			receipt.companyId,
			"vat_invoice",
			session.user.id
		)
		// Draft branding and seller identity always come from the authenticated company's template.
		if (!("id" in input)) {
			if (
				template.sellerVatRegistrationType === "non_vat" &&
				(["vatable", "zero_rated"].includes(receipt.taxTreatment || "") ||
					receipt.outputVat > 0 ||
					(receipt.additionalVat ?? 0) > 0)
			) {
				throw new BadRequestException("NON-VAT businesses cannot issue a VAT invoice.")
			}
			receipt = {
				...receipt,
				sellerRegisteredName: template.sellerRegisteredName,
				sellerTradeName: template.brandName,
				sellerTin: template.sellerTin,
				sellerVatRegistrationType: template.sellerVatRegistrationType,
				sellerAddress: template.sellerAddress,
			}
		}
		const pdf = await renderInvoicePdf(receipt, { ...template, showDraftBadge: false })
		const name = receipt.documentNo.replace(/[^a-zA-Z0-9_-]/g, "-")
		return new StreamableFile(pdf, {
			type: "application/pdf",
			disposition: `inline; filename="${name}.pdf"`,
		})
	}
}
