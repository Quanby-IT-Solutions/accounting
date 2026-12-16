import { Logger } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"

import {
	assertCompanyStorageKey,
	detectUploadType,
	MAX_UPLOAD_BYTES,
} from "@/modules/upload/upload-policy"

const LOGO_TIMEOUT_MS = 10_000
const logger = new Logger("CreditMemoLogo")

type LogoSource = { companyId?: string | null; originalSalesInvoiceId?: number | null }

/** The same trusted image origins the invoice PDF accepts (`renderInvoicePdf`). */
function trustedLogoOrigins() {
	const origins = (process.env.INVOICE_PDF_ASSET_ORIGINS ?? "")
		.split(",")
		.map(origin => origin.trim())
		.filter(Boolean)
	const bucket = process.env.AWS_S3_BUCKET_NAME || process.env.S3_BUCKET_NAME
	if (bucket && /^[a-z0-9.-]+$/.test(bucket)) {
		origins.push(`https://${bucket}.s3.amazonaws.com`)
		if (process.env.AWS_REGION)
			origins.push(`https://${bucket}.s3.${process.env.AWS_REGION}.amazonaws.com`)
	}
	return origins
}

/** Reads a saved logo URL, or undefined when it is not one of this company's images. */
async function readLogo(url: string, companyId: string): Promise<Buffer | undefined> {
	if (url.startsWith("/upload/file?")) {
		const key = new URL(url, "https://local.invalid").searchParams.get("key") ?? ""
		assertCompanyStorageKey(key, companyId)
		// Loaded on use: the storage client is only needed when there is a logo.
		const { S3Service } = await import("@/modules/s3/s3.service")
		return new S3Service(new ConfigService()).getFile(
			key,
			MAX_UPLOAD_BYTES,
			AbortSignal.timeout(LOGO_TIMEOUT_MS)
		)
	}
	if (process.env.DEPLOYMENT_MODE === "onpremise" || !url.startsWith("https://")) return undefined
	if (!trustedLogoOrigins().includes(new URL(url).origin)) return undefined
	const response = await fetch(url, {
		redirect: "error",
		signal: AbortSignal.timeout(LOGO_TIMEOUT_MS),
	})
	if (!response.ok || Number(response.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES)
		return undefined
	const bytes = Buffer.from(await response.arrayBuffer())
	return bytes.byteLength <= MAX_UPLOAD_BYTES ? bytes : undefined
}

/** PDFKit embeds PNG and JPEG only, so a WebP logo is redrawn by the invoice PDF's browser. */
async function webpToPng(bytes: Buffer): Promise<Buffer> {
	const { chromium } = await import("playwright")
	const browser = await chromium.launch({
		timeout: LOGO_TIMEOUT_MS,
		executablePath: process.env.INVOICE_PDF_CHROMIUM_EXECUTABLE_PATH || undefined,
	})
	try {
		const page = await browser.newPage({ javaScriptEnabled: false })
		await page.route("**/*", route => route.abort())
		await page.setContent(
			`<style>body{margin:0}img{display:block;max-width:512px;max-height:512px}</style><img src="data:image/webp;base64,${bytes.toString("base64")}" />`
		)
		return await page.locator("img").screenshot({ omitBackground: true, timeout: LOGO_TIMEOUT_MS })
	} finally {
		await browser.close().catch(() => {})
	}
}

/**
 * The company's logo for a credit memo: the one on the original invoice's issued
 * copy, else the saved invoice template's, else Company Profile's (the invoice's
 * own order). A company without a logo gets none, and a logo that cannot be read
 * never withholds the document.
 */
export async function loadCreditMemoLogo(source: LogoSource): Promise<Buffer | undefined> {
	const { companyId, originalSalesInvoiceId } = source
	if (!companyId) return undefined
	try {
		const { rows } = await createDBClient().execute<{ urls: Array<string | null> }>(sql`
			SELECT json_build_array(
				(SELECT d.snapshot->'template'->>'logoUrl' FROM transaction_documents d
					WHERE d.company_id=c.id AND d.invoice_id=${originalSalesInvoiceId ?? null}::integer
						AND d.kind='invoice' AND d.event='invoice_posted'
					ORDER BY d.created_at,d.id LIMIT 1),
				(SELECT t.logo_url FROM receipt_templates t
					WHERE t.company_id=c.id AND t.template_type<>'payment_receipt' AND t.logo_url LIKE '%/%'
						AND t.logo_url NOT IN ('/quanby.png','/qaccounting.png')
					ORDER BY t.template_type,t.id LIMIT 1),
				c.logo_url) AS urls
			FROM companies c WHERE c.id=${companyId} LIMIT 1
		`)
		// The retired built-in logos are not a company's own.
		const url = rows[0]?.urls
			.map(value => value?.trim())
			.find(value => value && !["/quanby.png", "/qaccounting.png"].includes(value))
		if (!url) return undefined
		const bytes = await readLogo(url, companyId)
		const type = bytes && detectUploadType(bytes)
		if (!bytes || !type) return undefined
		if (type.mime === "image/webp") return await webpToPng(bytes)
		return ["image/png", "image/jpeg"].includes(type.mime) ? bytes : undefined
	} catch {
		// No URL, key or storage message: a saved address can carry a token (P14).
		logger.warn("The company logo could not be loaded for a credit memo; it is left out.")
		return undefined
	}
}
