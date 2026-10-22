import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common"
import { createHash } from "node:crypto"
import { and, eq, sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { productsServices, salesInvoices, users } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"
import { S3Service } from "@/modules/s3/s3.service"

import { renderQlegalInvoicePdf } from "./qlegal-invoice-pdf"
import {
	buildQlegalSalesInvoiceTransactionNo,
	SalesInvoiceOfficialReceiptService,
} from "./sales-invoice-official-receipt.service"

type Input = V1Inputs["salesInvoices"]["recordQlegalServiceInvoice"]
type Output = V1Outputs["salesInvoices"]["recordQlegalServiceInvoice"]

export function qlegalRequestHash(input: Input): string {
	const normalized = {
		...input,
		quantity: String(Number(input.quantity)),
		unitPrice: Number(input.unitPrice).toFixed(2),
	}
	return createHash("sha256")
		.update(JSON.stringify(normalized, Object.keys(normalized).sort()))
		.digest("hex")
}

@Injectable()
export class QlegalServiceInvoicesService {
	private readonly db = createDBClient()
	constructor(
		private readonly invoices: SalesInvoiceOfficialReceiptService,
		private readonly s3: S3Service
	) {}

	async create(input: Input, actorId: string): Promise<Output> {
		const [actor] = await this.db
			.select({ companyId: users.companyId })
			.from(users)
			.where(eq(users.id, actorId))
			.limit(1)
		if (!actor || actor.companyId !== input.companyId)
			throw new BadRequestException("Company is not available to this account.")
		const requestHash = qlegalRequestHash(input)
		// Nonblocking company lock also serializes first-time customer creation. Other
		// connections perform the invoice posting; at least two pool connections are needed.
		return this.db.transaction(async tx => {
			const lock = await tx.execute(
				sql`SELECT pg_try_advisory_xact_lock(hashtextextended(${`qlegal-service:${input.companyId}`}, 0)) AS acquired`
			)
			if (!(lock.rows[0] as { acquired: boolean } | undefined)?.acquired) {
				throw new ConflictException(
					"Another QLegal invoice is being processed. Retry this same request shortly."
				)
			}
			const [existing] = await this.db
				.select()
				.from(salesInvoices)
				.where(
					eq(
						salesInvoices.transactionNo,
						buildQlegalSalesInvoiceTransactionNo(input.externalInvoiceId)
					)
				)
				.limit(1)
			let invoice: V1Outputs["salesInvoices"]["get"]
			if (existing) {
				if (existing.companyId !== input.companyId || existing.qlegalRequestHash !== requestHash) {
					throw new ConflictException(
						"External invoice ID already exists with different parameters. Retry with the original parameters or use a new ID for a new purchase."
					)
				}
				if (["voided", "refunded", "cancelled"].includes(existing.status))
					throw new ConflictException("Invoice is no longer active.")
				if (existing.status === "draft") await this.invoices.post(existing.id, actorId)
				invoice = await this.invoices.get(existing.id, actorId)
			} else {
				const [product] = await this.db
					.select()
					.from(productsServices)
					.where(
						and(
							eq(productsServices.companyId, input.companyId),
							eq(productsServices.sku, "QREDITS")
						)
					)
					.limit(1)
				if (
					!product ||
					product.type !== "service" ||
					product.status !== "active" ||
					!product.taxConfigId
				) {
					throw new BadRequestException(
						"Configure the active QREDITS service and its tax mapping for this company first."
					)
				}
				invoice = await this.invoices.recordQlegalSalesInvoice(
					{
						...input,
						cashierId: actorId,
						documentType: "service_invoice",
						lineItems: [
							{
								productServiceId: product.id,
								description: "QREDITS",
								unit: "PCS",
								quantity: input.quantity,
								unitPrice: input.unitPrice,
								discountAmount: "0.00",
								vatInclusive: false,
								taxConfigId: product.taxConfigId,
							},
						],
					},
					actorId,
					requestHash
				)
			}
			try {
				if (!existing?.pdfStorageKey) {
					const preview = await this.invoices.preview(invoice.id, actorId)
					const template = await this.invoices.getTemplate(invoice.companyId)
					const buffer = await renderQlegalInvoicePdf(invoice, preview, template)
					const key = `invoices/${encodeURIComponent(invoice.companyId)}/${invoice.id}/service-invoice.pdf`
					await this.s3.uploadBuffer(buffer, key, "application/pdf")
					await this.db
						.update(salesInvoices)
						.set({
							pdfStorageKey: key,
							pdfSha256: createHash("sha256").update(buffer).digest("hex"),
							pdfGeneratedAt: new Date(),
						})
						.where(eq(salesInvoices.id, invoice.id))
				}
				return { ...invoice, ...(await this.getPdf(invoice.id, actorId)) }
			} catch (error) {
				throw new ServiceUnavailableException({
					message:
						"Invoice was recorded but its PDF could not be saved or linked. Retry the identical invoice request to complete it.",
					invoiceId: invoice.id,
				})
			}
		})
	}

	async getPdf(
		id: number,
		actorId: string
	): Promise<V1Outputs["salesInvoices"]["getQlegalInvoicePdf"]> {
		await this.invoices.get(id, actorId)
		const [row] = await this.db
			.select()
			.from(salesInvoices)
			.where(eq(salesInvoices.id, id))
			.limit(1)
		if (!row?.pdfStorageKey || !row.pdfGeneratedAt || !row.pdfSha256 || !row.qlegalRequestHash) {
			throw new NotFoundException(
				"No saved QLegal PDF. Retry the original create request if PDF generation was interrupted."
			)
		}
		const pdfUrl = await this.s3.getPresignedDownloadUrl(row.pdfStorageKey, 3600)
		return {
			invoiceId: id,
			pdfUrl,
			pdfUrlExpiresAt: new Date(Date.now() + 3600000).toISOString(),
			pdfGeneratedAt: row.pdfGeneratedAt.toISOString(),
			pdfSha256: row.pdfSha256,
		}
	}
}
