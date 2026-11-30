import { pathToFileURL } from "node:url"
import { Client } from "pg"

import { databaseConnectionOptions } from "./connection-options.js"
import {
	ModuleSchemaError,
	parseModuleSchemaArguments,
	runModuleSchemaCommand,
} from "./module-schema.js"

export async function mainModuleSchemaCommand(args: string[], environment = process.env) {
	const options = parseModuleSchemaArguments(args)
	if (options.help) {
		process.stdout.write(
			"module-schema [--apply] [--expected-database NAME]\nDefaults to catalog-only inspection of all application tables. --apply installs only reviewed additive invoice/adjustment/EIS/account-class migrations. DATABASE_URL must be explicit; no .env files are discovered.\n"
		)
		return
	}
	let expectedDatabase: string
	try {
		const url = new URL(environment.DATABASE_URL ?? "")
		if (!["postgres:", "postgresql:"].includes(url.protocol)) throw new Error()
		expectedDatabase = options.expectedDatabase ?? decodeURIComponent(url.pathname.slice(1))
		if (
			!expectedDatabase ||
			expectedDatabase.includes("\0") ||
			Buffer.byteLength(expectedDatabase) > 63
		)
			throw new Error()
	} catch {
		throw new ModuleSchemaError("MODULE_SCHEMA_EXPLICIT_DATABASE_REQUIRED")
	}
	const client = new Client({
		...databaseConnectionOptions(environment.DATABASE_URL!, environment),
		connectionTimeoutMillis: 5000,
		query_timeout: 70000,
	})
	try {
		await client.connect()
		const result = await runModuleSchemaCommand(client, { ...options, expectedDatabase })
		process.stdout.write(`${JSON.stringify(result)}\n`)
		if (result.status !== "ready") process.exitCode = 1
	} finally {
		await client.end()
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	mainModuleSchemaCommand(process.argv.slice(2)).catch(error => {
		process.stderr.write(
			`${JSON.stringify(
				error instanceof ModuleSchemaError
					? { code: error.code, details: error.details }
					: { code: "MODULE_SCHEMA_COMMAND_FAILED" }
			)}\n`
		)
		process.exitCode = 1
	})
}
