import { pathToFileURL } from "node:url"
import { config } from "dotenv"
import pg from "pg"

import { databaseConnectionOptions } from "./connection-options.js"
import {
	LegacyUserTypeError,
	parseLegacyUserTypeArguments,
	runLegacyUserTypeRetirement,
} from "./legacy-user-type.js"

export async function mainLegacyUserTypeRetirement(args: string[], environment = process.env) {
	const options = parseLegacyUserTypeArguments(args)
	if (options.help) {
		console.log(
			"retire:user-type [--expected-database NAME] [--apply]\nDefaults to catalog-only inspection. Apply requires REMOVE_LEGACY_USER_TYPE=1 after all role-only application processes are deployed and older instances drained."
		)
		return
	}
	if (!environment.DATABASE_URL)
		throw new LegacyUserTypeError("USER_TYPE_RETIREMENT_DATABASE_URL_REQUIRED")
	const client = new pg.Client({
		...databaseConnectionOptions(environment.DATABASE_URL, environment),
		connectionTimeoutMillis: 5000,
		query_timeout: 35000,
	})
	const result = await runLegacyUserTypeRetirement(client, options, environment)
	console.log(JSON.stringify(result))
	if (result.status !== "ready") process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	config({ quiet: true })
	mainLegacyUserTypeRetirement(process.argv.slice(2)).catch(error => {
		console.error(
			error instanceof LegacyUserTypeError
				? error.code
				: /^USER_TYPE_RETIREMENT_[A-Z_]+$/.test(String(error?.message))
					? error.message
					: "USER_TYPE_RETIREMENT_COMMAND_FAILED"
		)
		process.exitCode = 1
	})
}
