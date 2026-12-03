import "dotenv/config"

import pg from "pg"

import { parseCasAccountArguments, seedCasAccounts } from "./cas-account-seed.js"
import { databaseConnectionOptions } from "./connection-options.js"

const args = parseCasAccountArguments(process.argv.slice(2))
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required")
const client = new pg.Client(databaseConnectionOptions(process.env.DATABASE_URL))
try {
	await client.connect()
	const report = await seedCasAccounts(client, args)
	console.log(
		JSON.stringify({
			state: report.state,
			alreadyRestored: report.alreadyRestored,
			accounts: report.accounts.length,
			report: args.reportPath,
		})
	)
} catch (error) {
	// PG detail may contain bound credential fields. Never log raw database errors.
	console.error(
		"CAS account restoration failed",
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
