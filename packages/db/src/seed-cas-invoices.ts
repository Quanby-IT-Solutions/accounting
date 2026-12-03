import "dotenv/config"

import pg from "pg"

import { parseCasSeedArguments, seedCasInvoices } from "./cas-invoice-seed.js"
import { databaseConnectionOptions } from "./connection-options.js"

const args = parseCasSeedArguments(process.argv.slice(2))
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required")
const client = new pg.Client(databaseConnectionOptions(process.env.DATABASE_URL))
try {
	await client.connect()
	const report = await seedCasInvoices(client, args)
	console.log(
		JSON.stringify({
			state: report.state,
			alreadyImported: report.alreadyImported ?? false,
			clients: report.clients,
			invoices: report.invoiceCount,
			embeddedPdfs: report.embeddedPdfs,
			report: args.reportPath,
		})
	)
} finally {
	await client.end()
}
