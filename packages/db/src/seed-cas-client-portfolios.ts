import "dotenv/config"

import pg from "pg"

import {
	parseCasClientPortfolioArguments,
	seedCasClientPortfolios,
} from "./cas-client-portfolio-seed.js"
import { databaseConnectionOptions } from "./connection-options.js"

const args = parseCasClientPortfolioArguments(process.argv.slice(2))
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required")
const client = new pg.Client(databaseConnectionOptions(process.env.DATABASE_URL))
try {
	await client.connect()
	const report = await seedCasClientPortfolios(client, args)
	console.log(
		JSON.stringify({
			state: report.state,
			alreadyRestored: report.alreadyRestored,
			totals: report.totals,
			invoiceCount: report.invoiceCount,
			changedCompanies: report.changedCompanies.length,
			report: args.reportPath,
		})
	)
} catch (error) {
	console.error(
		"Client portfolio restoration failed",
		error && typeof error === "object" && "code" in error
			? String(error.code)
			: error instanceof Error
				? error.message
				: "Unknown error"
	)
	process.exitCode = 1
} finally {
	await client.end()
}
