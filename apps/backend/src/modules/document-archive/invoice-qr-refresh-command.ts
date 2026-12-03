import "dotenv/config"

import { ConfigService } from "@nestjs/config"
import { drizzle } from "drizzle-orm/node-postgres"
import { Pool } from "pg"

import { databaseConnectionOptions } from "@repo/db/client"
import { schema } from "@repo/db/schema"

import { S3Service } from "../s3/s3.service"
import { DocumentArchiveService } from "./document-archive.service"
import {
	createInvoiceQrBulkRepository,
	InvoiceQrBulkError,
	parseInvoiceQrBulkArguments,
	refreshCompanyInvoiceQr,
} from "./invoice-qr-refresh"
import { requireInvoiceDocumentQrUrl } from "./invoice-qr-rendition"
import { inspectDocumentArchiveSchema } from "./schema-command"

export async function runInvoiceQrRefreshCommand(
	args: string[],
	environment: Record<string, string | undefined>
) {
	const options = parseInvoiceQrBulkArguments(args)
	if (!environment.DATABASE_URL)
		throw new InvoiceQrBulkError("INVOICE_QR_DATABASE_CONFIGURATION_REQUIRED")
	// Fail before connecting if application URL configuration cannot produce the agreed sign-in QR.
	requireInvoiceDocumentQrUrl(1, environment.FRONTEND_URL ?? "")
	const pool = new Pool({
		...databaseConnectionOptions(environment.DATABASE_URL, environment),
		max: 1,
		connectionTimeoutMillis: 5000,
		query_timeout: 20000,
	})
	let lost = false
	pool.on("error", () => {
		lost = true
	})
	try {
		const db = drizzle({ client: pool, schema })
		// No Nest bootstrap/lifecycle hooks, financial jobs, source capture or schema application.
		const archive = new DocumentArchiveService(new S3Service(new ConfigService(environment)), db)
		const repository = createInvoiceQrBulkRepository(
			db,
			(companyId, invoiceId, actorId) =>
				archive.refreshInvoiceQr(companyId, invoiceId, actorId, environment.FRONTEND_URL ?? "", {
					operatorMarker: true,
				}),
			async () => (await inspectDocumentArchiveSchema(pool)).status === "compatible"
		)
		const result = await refreshCompanyInvoiceQr(options, repository)
		if (lost) throw new InvoiceQrBulkError("INVOICE_QR_CONNECTION_LOST", result)
		return result
	} finally {
		await pool.end()
	}
}

if (require.main === module) {
	if (process.argv.slice(2).includes("--help"))
		console.log(
			"Preview: --expected-database NAME --company-id ID --actor-id OPERATOR; add --apply to save QR renditions. Original invoice documents are retained."
		)
	else
		void runInvoiceQrRefreshCommand(process.argv.slice(2), process.env)
			.then(result => console.log(JSON.stringify(result)))
			.catch((error: unknown) => {
				const known = error instanceof InvoiceQrBulkError ? error : null
				console.error(
					JSON.stringify({
						status: "error",
						code: known?.code ?? "INVOICE_QR_COMMAND_FAILED",
						...(known?.progress ?? {}),
					})
				)
				process.exitCode = 1
			})
}
