import { pathToFileURL } from "node:url"
import { config } from "dotenv"
import pg from "pg"

import { databaseConnectionOptions } from "./connection-options.js"
import {
	HistoricalSchemaError,
	parseHistoricalSchemaArguments,
	runHistoricalSchemaCommand,
} from "./historical-schema.js"

export async function mainHistoricalSchemaCommand(args: string[], environment = process.env) {
	const options = parseHistoricalSchemaArguments(args)
	if (options.help) {
		console.log(
			"historical-schema [--expected-database NAME] [--apply]\nDefaults to catalog-only inspection. Applying requires --expected-database and runs only migration 20261105140000."
		)
		return
	}
	if (!environment.DATABASE_URL)
		throw new HistoricalSchemaError("HISTORICAL_SCHEMA_DATABASE_URL_REQUIRED")
	const client = new pg.Client({
		...databaseConnectionOptions(environment.DATABASE_URL, environment),
		connectionTimeoutMillis: 5000,
		query_timeout: 35000,
	})
	const result = await runHistoricalSchemaCommand(client, options)
	console.log(JSON.stringify(result))
	if (result.status !== "ready") process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	config({ quiet: true })
	mainHistoricalSchemaCommand(process.argv.slice(2)).catch(error => {
		console.error(
			error instanceof HistoricalSchemaError ? error.code : "HISTORICAL_SCHEMA_COMMAND_FAILED"
		)
		process.exitCode = 1
	})
}
