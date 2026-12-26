import { Logger, ServiceUnavailableException } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { chromium } from "playwright"

import {
	calculateRecordedInvoiceSummary,
	invoiceMoney,
	parseInvoiceMoneyCents,
} from "@repo/contracts/invoice-calculation"
import { PRODUCT_IDENTITY, PRODUCT_VERSION_LABEL } from "@repo/contracts/product-identity"
import {
	buildReceiptExportHtml,
	type ReceiptPreviewData,
	type ReceiptTemplateSettings,
} from "@repo/contracts/receipt-template"

import type { V1Outputs } from "@/config/contract-types"
import { S3Service } from "@/modules/s3/s3.service"
import {
	assertCompanyStorageKey,
	detectUploadType,
	MAX_UPLOAD_BYTES,
} from "@/modules/upload/upload-policy"
import { UNNUMBERED_DRAFT_LABEL } from "@/utils/draft-invoice-number"

import { printedInvoiceQrUrlOrWarn } from "../../document-archive/invoice-printed-qr"
import { markInvoicePdfFailure, runInvoicePdfJob } from "./invoice-pdf-job"

type Invoice = V1Outputs["salesInvoices"]["get"]
type Preview = V1Outputs["salesInvoices"]["preview"]
const logger = new Logger("InvoicePdfRenderer")

/** Same field mapping as the invoice detail preview. Totals are posted values. */
export function qlegalReceiptPreview(invoice: Invoice, preview: Preview): ReceiptPreviewData {
	const summary = calculateRecordedInvoiceSummary({
		lines: preview.lineItems.map((line, index) => {
			const saved = invoice.lineItems[index]
			return {
				quantity: line.quantity,
				unitPrice: line.unitPrice,
				discountAmount: saved?.discountAmount ?? "0",
				taxType: saved?.taxType ?? (Number(saved?.vatAmount ?? 0) > 0 ? "vatable" : undefined),
				vatInclusive: saved?.vatInclusive,
				recordedVatAmount: saved?.vatAmount,
			}
		}),
		netAmount: preview.summary.grandTotal,
		withholdingTax: preview.summary.withholdingTax,
		sellerIsNonVat: preview.sellerVatRegistrationType === "non_vat",
		statutoryDiscountAmount: preview.summary.scPwdDiscount,
		statutoryDiscountBreakdown: preview.statutoryDiscountBreakdown,
		statutoryDiscountVerified: Boolean(preview.oscaPwdIdNo),
	})
	const invoiceTotal = parseInvoiceMoneyCents(preview.summary.grandTotal)
	const withholding = parseInvoiceMoneyCents(preview.summary.withholdingTax)
	const totalAmountDue =
		invoiceTotal !== null && withholding !== null
			? Number(invoiceMoney(invoiceTotal > withholding ? invoiceTotal - withholding : 0n))
			: Math.max(Number(preview.summary.grandTotal) - Number(preview.summary.withholdingTax), 0)
	const isElectronicInvoice = invoice.recordOrigin !== "historical" && !invoice.manualSerial?.trim()
	const documentNo = preview.receiptNo || invoice.primaryDocumentNo
	return {
		...summary,
		...(preview.vatOnLocalSales && {
			vatOnLocalSales: preview.vatOnLocalSales,
			calculationComplete: true,
		}),
		// A draft without a number prints none, as its saved copy does.
		documentNo:
			invoice.status === "draft" && documentNo === UNNUMBERED_DRAFT_LABEL ? "" : documentNo,
		offlineReference: invoice.offlineReference ?? null,
		offlineCreatedAt: invoice.offlineCreatedAt ?? null,
		offlineProvisionalNumber: invoice.offlineProvisionalNumber ?? null,
		offlineProvisionalIssuedAt: invoice.offlineCreatedAt ?? null,
		documentLabel:
			invoice.documentType === "service_invoice"
				? "Service Invoice"
				: invoice.documentType === "commercial_invoice"
					? "Commercial Invoice"
					: "Sales Invoice",
		taxTreatment: preview.taxTreatment,
		vatAndPercentageTaxExempt: preview.vatAndPercentageTaxExempt,
		isDraft: invoice.status === "draft",
		isElectronicInvoice,
		...(isElectronicInvoice && invoice.status !== "draft"
			? { invoiceQrUrl: printedInvoiceQrUrlOrWarn(invoice.companyId, invoice.id) ?? undefined }
			: {}),
		...(isElectronicInvoice ? { softwareIdentity: PRODUCT_IDENTITY } : {}),
		documentStatus: invoice.status,
		companyId: invoice.companyId,
		sellerRegisteredName: preview.taxpayerName,
		sellerTradeName: preview.tradeName,
		sellerTin: preview.tin,
		sellerVatRegistrationType: preview.sellerVatRegistrationType,
		sellerAddress: preview.registeredAddress,
		sellerBranchCode: preview.branchCode,
		sellerSoftwareVersion: isElectronicInvoice ? PRODUCT_VERSION_LABEL : preview.softwareVersion,
		posSupplierName: preview.posSupplierName,
		posSupplierTin: preview.posSupplierTin,
		posSupplierAddress: preview.posSupplierAddress,
		posSupplierAccreditationNo: preview.posSupplierAccreditationNo,
		posSupplierAccreditationIssuedAt: preview.posSupplierAccreditationIssuedAt,
		posSupplierAccreditationValidUntil: preview.posSupplierAccreditationValidUntil,
		branchId: preview.branchName,
		branchName: preview.branchName,
		branchAddress: preview.branchAddress,
		terminalId: preview.terminalCode,
		terminalCode: preview.terminalCode,
		min: preview.min,
		serialNo: preview.serialNo,
		atpNo: preview.atpNo,
		atpIssuedAt: preview.atpIssuedAt ?? "",
		atpValidUntil: preview.atpValidUntil ?? "",
		looseLeafPermitNo: preview.looseLeafPermitNo ?? "",
		looseLeafPermitIssuedAt: preview.looseLeafPermitIssuedAt ?? "",
		looseLeafPermitValidUntil: preview.looseLeafPermitValidUntil ?? "",
		eInvoicePermitNo: preview.eInvoicePermitNo ?? "",
		eInvoicePermitIssuedAt: preview.eInvoicePermitIssuedAt ?? "",
		eInvoicePermitValidUntil: preview.eInvoicePermitValidUntil ?? "",
		groupDiscountAllocation: preview.groupDiscountAllocation ?? null,
		ptuNo: preview.permitToUseNo,
		dateIssued: preview.dateIssued ?? "",
		approvedInclusiveSeries: preview.approvedInclusiveSeries,
		customerName: preview.customerName ?? "",
		customerTin: preview.customerTin ?? "",
		customerAddress: preview.customerAddress ?? "",
		customerAccountNo: preview.customerAccountNo ?? "",
		businessStyle: preview.businessStyle ?? "",
		terms: preview.terms ?? "",
		oscaPwdIdNo: preview.oscaPwdIdNo ?? "",
		beneficiaryIdType: preview.beneficiaryIdType,
		beneficiaryIdNo: preview.beneficiaryIdNo,
		statutoryDiscountBreakdown: preview.statutoryDiscountBreakdown,
		cardholderSignature: preview.cardholderSignature ?? "",
		transactionDate: preview.transactionDate ?? "",
		salesType: invoice.salesType ?? (Number(preview.summary.balanceDue) > 0 ? "credit" : "cash"),
		paymentRecorded: preview.payments.length > 0,
		amountPaid: Math.max(
			Number(preview.summary.grandTotal) - Number(preview.summary.balanceDue),
			0
		),
		lineItems: preview.lineItems.map((line, index) => ({
			taxType: invoice.lineItems[index]?.taxType ?? null,
			unit: line.unit,
			description: line.description,
			quantity: Number(line.quantity),
			unitPrice: Number(line.unitPrice),
			amount: Number(line.netAmount),
			...(line.localSalesVatAmount !== undefined && {
				localSalesVatAmount: line.localSalesVatAmount,
				vatInclusive: invoice.lineItems[index]?.vatInclusive,
			}),
		})),
		discountDetails: preview.discountDetails.map(discount => ({
			...discount,
			rate: Number(discount.rate),
			amount: Number(discount.amount),
			vatImpactAmount: Number(discount.vatImpactAmount),
		})),
		description: preview.lineItems[0]?.description ?? "QREDITS",
		quantity: Number(preview.lineItems[0]?.quantity ?? 1),
		unitPrice: Number(preview.lineItems[0]?.unitPrice ?? 0),
		grossAmount:
			Number(preview.summary.subtotal) +
			invoice.lineItems.reduce(
				(sum, line) => sum + (line.vatInclusive ? 0 : Number(line.vatAmount)),
				0
			),
		discountAmount: Number(preview.summary.discountTotal),
		vatableSales: Number(preview.summary.vatableSales),
		vatExemptSales: Number(preview.summary.vatExemptSales),
		nonVatSales:
			preview.summary.nonVatSales === undefined ? undefined : Number(preview.summary.nonVatSales),
		exemptSales:
			preview.summary.exemptSales === undefined ? undefined : Number(preview.summary.exemptSales),
		vatZeroRatedSales: Number(preview.summary.zeroRatedSales),
		outputVat: Number(preview.summary.outputVat),
		netAmount: Number(preview.summary.grandTotal),
		scPwdDiscount: Number(preview.summary.scPwdDiscount),
		withholdingTax: Number(preview.summary.withholdingTax),
		additionalVat: Number(preview.summary.outputVat),
		totalAmountDue,
	}
}

export async function buildQlegalInvoiceHtml(
	invoice: Invoice,
	preview: Preview,
	template: ReceiptTemplateSettings
) {
	return buildInvoicePdfHtml(qlegalReceiptPreview(invoice, preview), template)
}

export async function buildInvoicePdfHtml(
	receipt: ReceiptPreviewData,
	template: ReceiptTemplateSettings,
	signal?: AbortSignal
) {
	signal?.throwIfAborted()
	const assets = resolve(__dirname, "../../../assets")
	const [regular, bold] = await Promise.all([
		readFile(resolve(assets, "fonts/LiberationSans-Regular.ttf"), { signal }),
		readFile(resolve(assets, "fonts/LiberationSans-Bold.ttf"), { signal }),
	])
	signal?.throwIfAborted()
	const settings = {
		...template,
		documentTitle: receipt.documentLabel || template.documentTitle,
		logoUrl: template.logoUrl || "",
	}
	let protectedLogo: string | undefined
	if (settings.logoUrl.startsWith("/upload/file?")) {
		try {
			const key = new URL(settings.logoUrl, "https://local.invalid").searchParams.get("key") ?? ""
			assertCompanyStorageKey(key, receipt.companyId)
			const storage = new S3Service(new ConfigService())
			const bytes = await (signal
				? storage.getFile(key, MAX_UPLOAD_BYTES, signal)
				: storage.getFile(key, MAX_UPLOAD_BYTES))
			signal?.throwIfAborted()
			const type = detectUploadType(bytes)
			if (!type || !type.mime.startsWith("image/")) throw new Error("Invoice logo must be an image")
			protectedLogo = `data:${type.mime};base64,${bytes.toString("base64")}`
		} catch (error) {
			throw signal?.aborted ? error : markInvoicePdfFailure(error, "PDF_LOGO_UNREADABLE")
		}
		settings.logoUrl = "/protected-company-logo"
	}
	// Embed after template sanitization: the UI intentionally limits saved URLs
	// to 1,000 characters, while an embedded PNG is substantially larger.
	const watermark = receipt.isDraft
		? "DRAFT - NOT ISSUED"
		: !receipt.paymentDetails &&
			  ["voided", "refunded", "cancelled"].includes(receipt.documentStatus || "")
			? `${receipt.documentStatus!.toUpperCase()} - NOT VALID FOR COLLECTION`
			: ""
	return buildReceiptExportHtml(receipt, settings)
		.replace('src="/protected-company-logo"', `src="${protectedLogo ?? ""}"`)
		.replace(
			"</style>",
			`
		@font-face { font-family: Arial; src: url(data:font/ttf;base64,${regular.toString("base64")}) }
		@font-face { font-family: Arial; font-weight: 700 900; src: url(data:font/ttf;base64,${bold.toString("base64")}) }
		@page { size: A4 portrait; margin: 10mm; }
		body { padding: 0; margin: 0; }
		.qb-receipt-preview-fit { display: block; overflow: visible; }
		/* Keep the preview's proportions, scaled to A4's 190mm printable width. */
		.qb-receipt-preview-fit .qb-receipt-document {
			zoom: 1.3397; width: 536px; height: 781.2px;
			min-height: 0; margin: 0; padding: 0; overflow: visible;
			display: flex; flex-direction: column;
		}
		.qb-receipt-preview-fit .qb-receipt-form {
			/* Fill the printable page while retaining room for any receipt heading. */
			display: flex; flex-direction: column;
			flex: 1 1 auto; min-height: 0; height: auto;
		}
		/* Payment documents have a natural-height form. Flex sizing under CSS zoom
		   can underestimate the compliance grid and leave text outside its border. */
		.qb-receipt-preview-fit .qb-payment-receipt-form {
			display: block; flex: 0 0 auto; height: auto; min-height: 0;
		}
		.qb-receipt-preview-fit .qb-payment-receipt-form .qb-payment-total-row {
			margin-bottom: 18px;
		}
		.qb-receipt-preview-fit .qb-payment-receipt-form .qb-receipt-compliance {
			margin-top: 18px; min-height: 48px; align-items: start;
		}
		.qb-receipt-preview-fit .qb-receipt-lines { flex: 1; }
		.qb-receipt-preview-fit .qb-receipt-compliance {
			margin-top: auto; flex-shrink: 0; break-inside: avoid;
		}
		/* Issued invoices and unsaved drafts share the same full-page geometry.
		   Longer invoices grow naturally rather than compressing their header or rows. */
		.qb-receipt-preview-fit .qb-receipt-document:has(.qb-receipt-form:not(.qb-payment-receipt-form)) {
			zoom: 1.3397; width: 536px;
			display: flex; flex-direction: column; height: auto; min-height: 781.2px;
		}
		.qb-receipt-preview-fit .qb-receipt-form:not(.qb-payment-receipt-form) {
			display: flex; flex-direction: column;
			flex: 1 0 auto; height: auto; min-height: 0;
		}
		.qb-receipt-preview-fit .qb-receipt-form:not(.qb-payment-receipt-form) > * {
			flex-shrink: 0;
		}
		.qb-receipt-preview-fit .qb-receipt-form:not(.qb-payment-receipt-form) .qb-receipt-lines {
			flex: 1 0 auto;
		}
		</style>`
		)
		.replace(
			"<body>",
			`<body>${watermark ? `<div style="position:fixed;top:43%;left:12%;transform:rotate(-25deg);font:bold 34px Arial;color:#64748b;opacity:0.14;z-index:10">${watermark}</div>` : ""}<div class="qb-receipt-preview-fit">`
		)
		.replace("</body>", "</div></body>")
}

/** Render the shared preview template with a network-isolated, script-disabled browser. */
export async function renderQlegalInvoicePdf(
	invoice: Invoice,
	preview: Preview,
	template: ReceiptTemplateSettings
): Promise<Buffer> {
	return renderInvoicePdf(qlegalReceiptPreview(invoice, preview), template)
}

export async function renderInvoicePdf(
	receipt: ReceiptPreviewData,
	template: ReceiptTemplateSettings,
	parentSignal?: AbortSignal
): Promise<Buffer> {
	return runInvoicePdfJob(async signal => {
		signal?.throwIfAborted()
		const html = await buildInvoicePdfHtml(receipt, template, signal)
		signal?.throwIfAborted()
		let browser: Awaited<ReturnType<typeof chromium.launch>>
		try {
			browser = await chromium.launch({
				timeout: 30000,
				headless: true,
				executablePath: process.env.INVOICE_PDF_CHROMIUM_EXECUTABLE_PATH || undefined,
			})
		} catch (cause) {
			signal.throwIfAborted()
			logger.error(
				"Invoice PDF browser could not start. Run pnpm --filter @repo/backend exec playwright install chromium, or configure INVOICE_PDF_CHROMIUM_EXECUTABLE_PATH.",
				cause instanceof Error ? cause.stack : String(cause)
			)
			throw markInvoicePdfFailure(
				new ServiceUnavailableException(
					"Invoice PDF generation is temporarily unavailable. Please contact your administrator.",
					{ cause }
				),
				"PDF_BROWSER_UNAVAILABLE"
			)
		}
		let closing: Promise<void> | undefined
		const closeBrowser = () => (closing ??= Promise.resolve(browser.close()).catch(() => {}))
		const abort = () => {
			void closeBrowser()
		}
		signal?.addEventListener("abort", abort, { once: true })
		try {
			signal?.throwIfAborted()
			const page = await browser.newPage({
				javaScriptEnabled: false,
				viewport: { width: 794, height: 1123 },
			})
			const assetOrigins = (process.env.INVOICE_PDF_ASSET_ORIGINS ?? "")
				.split(",")
				.map(origin => origin.trim())
				.filter(Boolean)
			const bucket = process.env.AWS_S3_BUCKET_NAME || process.env.S3_BUCKET_NAME
			if (bucket && /^[a-z0-9.-]+$/.test(bucket)) {
				assetOrigins.push(`https://${bucket}.s3.amazonaws.com`)
				if (process.env.AWS_REGION)
					assetOrigins.push(`https://${bucket}.s3.${process.env.AWS_REGION}.amazonaws.com`)
			}
			// Only explicitly trusted company image origins may be requested. Default
			// branding and fonts are embedded; scripts, stylesheets and frames never load.
			await page.route("**/*", async route => {
				if (process.env.DEPLOYMENT_MODE === "onpremise") return route.abort()
				const url = new URL(route.request().url())
				if (
					route.request().resourceType() !== "image" ||
					url.protocol !== "https:" ||
					!assetOrigins.includes(url.origin)
				)
					return route.abort()
				const response = await route.fetch({ maxRedirects: 0, timeout: 10000 })
				if (!response.ok()) return route.abort()
				return route.fulfill({ response })
			})
			await page.setContent(html, { waitUntil: "networkidle", timeout: 30000 })
			await page.evaluate("document.fonts.ready")
			const missingImages = await page
				.locator("img")
				.evaluateAll("images => images.some(image => !image.complete || image.naturalWidth === 0)")
			if (missingImages)
				throw markInvoicePdfFailure(
					new Error(
						process.env.DEPLOYMENT_MODE === "onpremise"
							? "Invoice logo could not load. Upload the company logo to this local installation."
							: "Invoice logo could not load. Configure its trusted HTTPS origin in INVOICE_PDF_ASSET_ORIGINS."
					),
					"PDF_LOGO_BLOCKED"
				)
			return await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true })
		} finally {
			signal?.removeEventListener("abort", abort)
			await closeBrowser()
		}
	}, parentSignal)
}
