import {
	BadRequestException,
	ConflictException,
	Controller,
	Get,
	Header,
	Param,
	SetMetadata,
	StreamableFile,
	UnauthorizedException,
} from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"
import { z } from "zod"

import { VatOnLocalSalesSummarySchema } from "@repo/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"

import { AUDIT_PAGE_DENIAL, type PageDenialAudit } from "@/common/security/audit-page-denial"
import { RequireAnyPage } from "@/common/security/require-any-page"

import { ArchiveAccessService } from "./archive-access.service"
import {
	birCasJsonBytes,
	BirCasPreviewError,
	buildBirCasSalesDataPreview,
	formatBirCasJsonFiles,
} from "./bir-cas-sales-data"
import { birCasSalesInvoiceJsonSchema } from "./bir-cas-sales-data.schema"
import {
	buildInvoiceSalesData,
	InvoiceSalesDataError,
	invoiceSalesDataSchema,
} from "./invoice-sales-data"

const text = z.string()
const amount = z.number().finite()
const optionalTaxType = text.nullish()
const archivedInvoice = z.object({
	version: z.literal(1),
	payment: z.never().optional(),
	receipt: z.object({
		companyId: text,
		documentNo: text.min(1),
		documentLabel: text.optional(),
		isDraft: z.literal(false).optional(),
		isElectronicInvoice: z.literal(true).optional(),
		documentStatus: text.optional(),
		paymentDetails: z.never().optional(),
		transactionDate: text.min(1),
		dueDate: text.optional(),
		salesType: z.enum(["cash", "credit"]),
		taxTreatment: optionalTaxType,
		vatOnLocalSales: VatOnLocalSalesSummarySchema.optional(),
		sellerRegisteredName: text.optional(),
		sellerTradeName: text.optional(),
		sellerTin: text.optional(),
		sellerAddress: text.optional(),
		sellerVatRegistrationType: text.optional(),
		sellerBranchCode: text.optional(),
		customerName: text,
		customerTin: text.optional(),
		customerAddress: text.optional(),
		lineItems: z
			.array(
				z.object({
					description: text,
					unit: text.optional(),
					quantity: amount,
					unitPrice: amount,
					amount,
					taxType: optionalTaxType,
					discountAmount: amount.optional(),
					vatAmount: amount.optional(),
					localSalesVatAmount: z
						.string()
						.regex(/^\d+\.\d{2}$/)
						.optional(),
					vatInclusive: z.boolean().optional(),
				})
			)
			.min(1),
		grossAmount: amount,
		discountAmount: amount,
		vatableSales: amount,
		vatExemptSales: amount.optional(),
		vatZeroRatedSales: amount.optional(),
		nonVatSales: amount.optional(),
		exemptSales: amount.optional(),
		outputVat: amount,
		withholdingTax: amount.optional(),
		statutoryDiscountAmount: amount.optional(),
		netAmount: amount,
		totalAmountDue: amount.optional(),
	}),
})

/**
 * INV-15: the invoice JSON and sales-data downloads the mobile app calls
 * audit a page-grant refusal (P15). This is exactly `@AuditPageDenial(...)`
 * (`SetMetadata(AUDIT_PAGE_DENIAL, audit)`), applied this way because the
 * spec stubs the controller's imports. The BIR preview routes stay unmarked
 * and gated (REL-1).
 */
const invoiceDataAudit: PageDenialAudit = {
	module: "document-archive",
	entityName: "Invoice data download",
}

@Controller({ path: "invoice-json", version: "1" })
@RequireAnyPage("/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt")
export class InvoiceJsonController {
	constructor(private readonly access: ArchiveAccessService) {}

	private readIssuedInvoice(session: UserSession | undefined, id: string) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const invoiceId = Number(id)
		if (!/^[1-9]\d{0,9}$/.test(id) || invoiceId > 2_147_483_647)
			throw new BadRequestException("Select a valid invoice.")
		return this.access.readIssuedInvoice(session.user.id, invoiceId)
	}

	private async readCasPreview(session: UserSession | undefined, id: string) {
		const { snapshot, companyId, documentNumber, auditAccess } = await this.readIssuedInvoice(
			session,
			id
		)
		try {
			const preview = buildBirCasSalesDataPreview(snapshot, {
				companyId,
				invoiceId: auditAccess.invoiceId,
				documentNumber,
				documentId: auditAccess.documentId,
			})
			return {
				preview,
				auditAccess,
				safeNumber: documentNumber.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 100),
			}
		} catch (error) {
			if (error instanceof BirCasPreviewError) {
				throw new ConflictException({ code: error.code, message: error.message })
			}
			throw error
		}
	}

	@Get(":id/eis-preview")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	@Header("Link", '</api/v1/invoice-json/schemas/bir-cas-v2.2-preview>; rel="profile"')
	async downloadEisPreview(@Session() session: UserSession | undefined, @Param("id") id: string) {
		const { preview, auditAccess, safeNumber } = await this.readCasPreview(session, id)
		const bytes = birCasJsonBytes(preview)
		await this.access.recordDocumentDelivery(auditAccess, "json", bytes, "bir-cas-v2.2-preview")
		return new StreamableFile(bytes, {
			type: "application/json; charset=utf-8",
			disposition: `attachment; filename="bir-json-preview-${safeNumber}.json"`,
			length: bytes.length,
		})
	}

	@Get(":id/eis-preview/files")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	@Header("X-BIR-Export-Mode", "preview")
	@Header("Link", '</api/v1/invoice-json/schemas/bir-cas-v2.2-preview>; rel="describedby"')
	async downloadEisPreviewFiles(
		@Session() session: UserSession | undefined,
		@Param("id") id: string
	) {
		const { preview, auditAccess, safeNumber } = await this.readCasPreview(session, id)
		const { bytes, filename, format, contentType } = formatBirCasJsonFiles(preview, safeNumber)
		await this.access.recordDocumentDelivery(
			auditAccess,
			format,
			bytes,
			"bir-cas-v2.2-files-preview"
		)
		return new StreamableFile(bytes, {
			type: contentType,
			disposition: `attachment; filename="${filename}"`,
			length: bytes.length,
		})
	}

	@Get("schemas/bir-cas-v2.2-preview")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	downloadEisPreviewSchema(@Session() session: UserSession | undefined) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const bytes = Buffer.from(`${JSON.stringify(birCasSalesInvoiceJsonSchema, null, 2)}\n`, "utf8")
		return new StreamableFile(bytes, {
			type: "application/schema+json; charset=utf-8",
			disposition: 'attachment; filename="bir-cas-v2.2-preview-document.schema.json"',
			length: bytes.length,
		})
	}

	@Get("schemas/sales-data-v1")
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	downloadSalesDataSchema(@Session() session: UserSession | undefined) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		const bytes = Buffer.from(`${JSON.stringify(invoiceSalesDataSchema, null, 2)}\n`, "utf8")
		return new StreamableFile(bytes, {
			type: "application/schema+json; charset=utf-8",
			disposition: 'attachment; filename="quanby-invoice-sales-data-v1.schema.json"',
			length: bytes.length,
		})
	}

	@Get(":id/sales-data")
	@SetMetadata(AUDIT_PAGE_DENIAL, invoiceDataAudit)
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	@Header("Link", '</api/v1/invoice-json/schemas/sales-data-v1>; rel="describedby"')
	async downloadSalesData(@Session() session: UserSession | undefined, @Param("id") id: string) {
		const { snapshot, companyId, documentNumber, auditAccess } = await this.readIssuedInvoice(
			session,
			id
		)
		let bytes: Buffer
		try {
			bytes = buildInvoiceSalesData(snapshot, {
				companyId,
				documentNumber,
				documentId: auditAccess.documentId,
			})
		} catch (error) {
			if (error instanceof InvoiceSalesDataError) {
				throw new ConflictException({ code: error.code, message: error.message })
			}
			throw error
		}
		await this.access.recordDocumentDelivery(
			auditAccess,
			"json",
			bytes,
			"quanby-invoice-sales-data-v1"
		)
		const safeNumber = documentNumber.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 100)
		return new StreamableFile(bytes, {
			type: "application/json; charset=utf-8",
			disposition: `attachment; filename="sales-data-${safeNumber}.json"`,
			length: bytes.length,
		})
	}

	@Get(":id")
	@SetMetadata(AUDIT_PAGE_DENIAL, invoiceDataAudit)
	@Header("Cache-Control", "private, no-store")
	@Header("X-Content-Type-Options", "nosniff")
	async download(@Session() session: UserSession | undefined, @Param("id") id: string) {
		const { snapshot, companyId, documentNumber, auditAccess } = await this.readIssuedInvoice(
			session,
			id
		)
		const parsed = archivedInvoice.safeParse(snapshot)
		const receipt = parsed.success ? parsed.data.receipt : null
		if (
			!receipt ||
			receipt.companyId !== companyId ||
			receipt.documentNo !== documentNumber ||
			!documentNumber.trim() ||
			receipt.documentStatus === "draft"
		)
			throw new ConflictException("The saved issued invoice needs review before JSON export.")

		const data = {
			format: "quanby-issued-invoice",
			version: 1,
			birSubmission: false,
			invoice: {
				number: receipt.documentNo,
				kind: receipt.documentLabel,
				date: receipt.transactionDate,
				dueDate: receipt.dueDate,
				salesType: receipt.salesType,
				taxTreatment: receipt.taxTreatment,
				...(receipt.vatOnLocalSales && { vatOnLocalSales: receipt.vatOnLocalSales }),
			},
			seller: {
				registeredName: receipt.sellerRegisteredName,
				tradeName: receipt.sellerTradeName,
				tin: receipt.sellerTin,
				address: receipt.sellerAddress,
				branchCode: receipt.sellerBranchCode,
				vatRegistrationType: receipt.sellerVatRegistrationType,
			},
			buyer: {
				registeredName: receipt.customerName || "Walk-in Customer",
				tin: receipt.customerTin,
				address: receipt.customerAddress,
			},
			lines: receipt.lineItems,
			totals: {
				grossAmount: receipt.grossAmount,
				discountAmount: receipt.discountAmount,
				vatableSales: receipt.vatableSales,
				vatExemptSales: receipt.vatExemptSales,
				vatZeroRatedSales: receipt.vatZeroRatedSales,
				nonVatSales: receipt.nonVatSales,
				exemptSales: receipt.exemptSales,
				outputVat: receipt.outputVat,
				withholdingTax: receipt.withholdingTax,
				statutoryDiscountAmount: receipt.statutoryDiscountAmount,
				netAmount: receipt.netAmount,
				totalAmountDue: receipt.totalAmountDue,
			},
		}
		const bytes = Buffer.from(`${JSON.stringify(data, null, 2)}\n`, "utf8")
		await this.access.recordDocumentDelivery(auditAccess, "json", bytes)
		const safeNumber = documentNumber.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 100)
		return new StreamableFile(bytes, {
			type: "application/json; charset=utf-8",
			disposition: `attachment; filename="invoice-${safeNumber}.json"`,
			length: bytes.length,
		})
	}
}
