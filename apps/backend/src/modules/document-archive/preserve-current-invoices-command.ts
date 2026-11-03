import { ConfigService } from "@nestjs/config"
import { drizzle } from "drizzle-orm/node-postgres"
import { Pool } from "pg"

import { databaseConnectionOptions } from "@repo/db/client"
import { schema } from "@repo/db/schema"

import { S3Service } from "../s3/s3.service"
import { DocumentArchiveService } from "./document-archive.service"
import {
	createPreservationRepository,
	CURRENT_RECORD_EVENT,
	parsePreservationArguments,
	PreservationError,
	preserveCurrentInvoices,
} from "./preserve-current-invoices"
import { inspectDocumentArchiveSchema } from "./schema-command"

export async function runCurrentInvoicePreservationCommand(
	args: string[],
	environment: Record<string, string | undefined>
) {
	const options = parsePreservationArguments(args)
	if (!environment.DATABASE_URL)
		throw new PreservationError("PRESERVATION_DATABASE_CONFIGURATION_REQUIRED")
	// This pool belongs only to this command, not the application's shared registry.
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
		// Lifecycle hooks are deliberately not started: no application bootstrap,
		// scheduled financial jobs, storage repair, or document rendering runs here.
		const storage = new S3Service(new ConfigService(environment))
		const archive = new DocumentArchiveService(storage, db)
		const repository = createPreservationRepository(
			db,
			archive.captureInvoice.bind(archive),
			async () => (await inspectDocumentArchiveSchema(pool)).status === "compatible"
		)
		const result = await preserveCurrentInvoices(options, repository)
		if (lost) throw new PreservationError("PRESERVATION_CONNECTION_LOST")
		return { ...result, event: CURRENT_RECORD_EVENT }
	} finally {
		await pool.end()
	}
}

if (require.main === module) {
	if (process.argv.slice(2).includes("--help")) {
		console.log("Preview: --expected-database NAME [--company-id ID | --all-companies]")
		console.log("Queue snapshots: add --apply --actor-id OPERATOR and an explicit company scope.")
	} else {
		void runCurrentInvoicePreservationCommand(process.argv.slice(2), process.env)
			.then(result => {
				console.log(JSON.stringify(result))
			})
			.catch((error: unknown) => {
				const known = error instanceof PreservationError ? error : null
				console.error(
					JSON.stringify({
						status: "error",
						code: known?.code ?? "PRESERVATION_COMMAND_FAILED",
						...(known?.progress ?? {}),
					})
				)
				process.exitCode = 1
			})
	}
}
