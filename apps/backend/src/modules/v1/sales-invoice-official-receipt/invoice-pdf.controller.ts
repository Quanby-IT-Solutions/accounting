import {
	BadRequestException,
	Body,
	Controller,
	GatewayTimeoutException,
	Header,
	Post,
	Req,
	RequestTimeoutException,
	Res,
	StreamableFile,
	UnauthorizedException,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import type { Request, Response } from "express"
import { z } from "zod"

import {
	officialInvoiceTemplateType,
	type ReceiptPreviewData,
} from "@repo/contracts/receipt-template"
import { SalesInvoiceReceiptPreviewSchema } from "@repo/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"

import { ArchiveAccessService } from "@/modules/document-archive/archive-access.service"

import { InvoicePdfTimeoutError, runInvoicePdfJob } from "./invoice-pdf-job"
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
		documentLabel: z.enum([
			"Sales Invoice",
			"Service Invoice",
			"Commercial Invoice",
			"Official Receipt",
			"Acknowledgement Receipt",
			"Collection Receipt",
			"Payment Receipt",
			"Refund Receipt",
		]),
		isDraft: z.boolean().optional(),
		paymentDetails: z
			.object({
				kind: z.enum(["payment", "refund"]),
				invoiceReference: text,
				method: text,
				reference: text,
				amountApplied: amount,
				amountTendered: amount,
				change: amount,
				balanceBefore: amount,
				balanceAfter: amount,
			})
			.optional(),
		taxTreatment: z
			.enum(["vatable", "vat_exempt", "zero_rated", "non_vat", "out_of_scope", "mixed"])
			.optional(),
		vatOnLocalSales: SalesInvoiceReceiptPreviewSchema.shape.vatOnLocalSales,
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
		statutoryDiscountBreakdown:
			SalesInvoiceReceiptPreviewSchema.shape.statutoryDiscountBreakdown.refine(
				rows => !rows || rows.length <= 100,
				"An invoice PDF can contain at most 100 statutory discount rows."
			),
		lineItems: z
			.array(
				z.object({
					unit: text.optional(),
					description: text,
					taxType: SalesInvoiceReceiptPreviewSchema.shape.lineItems.element.shape.taxType,
					quantity: amount,
					unitPrice: amount,
					amount,
					discountAmount: amount.optional(),
					vatAmount: amount.optional(),
					localSalesVatAmount:
						SalesInvoiceReceiptPreviewSchema.shape.lineItems.element.shape.localSalesVatAmount,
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
	constructor(
		private readonly service: SalesInvoiceOfficialReceiptService,
		private readonly access: ArchiveAccessService
	) {}
	@Post()
	@Header("Cache-Control", "private, no-store")
	async pdf(
		@Body() body: unknown,
		@Session() session: UserSession,
		@Req() request?: Request,
		@Res({ passthrough: true }) response?: Response
	) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const parsed = requestSchema.safeParse(body)
		if (!parsed.success) throw new BadRequestException("Invalid invoice PDF request.")
		const input = parsed.data
		const controller = new AbortController()
		const cancel = () => controller.abort(new Error("Invoice PDF request was cancelled."))
		const disconnected = () => {
			if (!response?.writableEnded) cancel()
		}
		request?.once("aborted", cancel)
		response?.once("close", disconnected)
		if (request?.aborted || response?.destroyed) cancel()
		try {
			return await runInvoicePdfJob(async signal => {
				let receipt: ReceiptPreviewData
				let savedInvoice: Awaited<ReturnType<SalesInvoiceOfficialReceiptService["get"]>> | undefined
				if ("id" in input) {
					savedInvoice = await this.service.get(input.id, session.user.id)
					signal.throwIfAborted()
					const preview = await this.service.preview(input.id, session.user.id)
					signal.throwIfAborted()
					receipt = qlegalReceiptPreview(savedInvoice, preview)
				} else {
					const paymentReceipt = input.receipt.paymentDetails !== undefined
					if (paymentReceipt && input.receipt.vatOnLocalSales)
						throw new BadRequestException("VAT on Local Sales belongs to the invoice PDF.")
					receipt = {
						...input.receipt,
						isDraft: paymentReceipt ? input.receipt.isDraft === true : true,
						paymentRecorded: paymentReceipt,
					} as ReceiptPreviewData
					if (
						!paymentReceipt &&
						(receipt.calculationComplete === false ||
							receipt.lineItems?.some(line => line.calculationComplete === false))
					)
						throw new BadRequestException(
							"Complete the invoice quantities, prices and tax treatments before downloading its calculated PDF."
						)
					// Authorization occurs before reading any company template or rendering.
					await this.service.getTemplate(receipt.companyId, "vat_invoice", session.user.id)
					signal.throwIfAborted()
					const sellerIdentity = await this.service.draftSellerIdentity(
						receipt.companyId,
						receipt.branchId,
						session.user.id
					)
					signal.throwIfAborted()
					receipt = { ...receipt, ...sellerIdentity }
					if (
						receipt.vatOnLocalSales &&
						!(await this.service.localSalesDraftPdfAllowed(receipt.companyId))
					)
						throw new BadRequestException("VAT on Local Sales requires an eligible RBE profile.")
					if (!paymentReceipt)
						await this.service.assertInvoiceScope(
							receipt.companyId,
							receipt.documentLabel === "Service Invoice"
								? "service_invoice"
								: receipt.documentLabel === "Commercial Invoice"
									? "commercial_invoice"
									: "sales_invoice"
						)
					signal.throwIfAborted()
				}
				const sellerTemplate = await this.service.getTemplate(
					receipt.companyId,
					"vat_invoice",
					session.user.id
				)
				const templateType = officialInvoiceTemplateType({
					paymentReceipt: !("id" in input) && input.receipt.paymentDetails !== undefined,
					sellerVatRegistrationType: receipt.sellerVatRegistrationType,
					lines: receipt.lineItems,
					nonVatSales: receipt.nonVatSales,
					exemptSales: receipt.exemptSales,
				})
				const template =
					templateType === "vat_invoice"
						? sellerTemplate
						: await this.service.getTemplate(receipt.companyId, templateType, session.user.id)
				signal.throwIfAborted()
				// Raw drafts use the authenticated company and registered issuing branch identity.
				if (!("id" in input)) {
					if (
						!receipt.vatOnLocalSales &&
						receipt.sellerVatRegistrationType === "non_vat" &&
						(["vatable", "zero_rated"].includes(receipt.taxTreatment || "") ||
							receipt.outputVat > 0 ||
							(receipt.additionalVat ?? 0) > 0)
					) {
						throw new BadRequestException("NON-VAT businesses cannot issue a VAT invoice.")
					}
				}
				const pdf = await renderInvoicePdf(
					receipt,
					{ ...template, templateType, showDraftBadge: false },
					signal
				)
				signal.throwIfAborted()
				if (savedInvoice)
					await this.access.recordRenderedInvoicePdf(session.user.id, savedInvoice, pdf)
				signal.throwIfAborted()
				const name = receipt.documentNo.replace(/[^a-zA-Z0-9_-]/g, "-") || "draft"
				return new StreamableFile(pdf, {
					type: "application/pdf",
					disposition: `inline; filename="${name}.pdf"`,
				})
			}, controller.signal)
		} catch (error) {
			if (error instanceof InvoicePdfTimeoutError) throw new GatewayTimeoutException(error.message)
			if (controller.signal.aborted)
				throw new RequestTimeoutException("Invoice PDF request was cancelled. Please retry.")
			throw error
		} finally {
			request?.removeListener("aborted", cancel)
			response?.removeListener("close", disconnected)
		}
	}
}
