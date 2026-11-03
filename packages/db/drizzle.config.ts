/// <reference types="node" />
import "dotenv/config"

import { defineConfig } from "drizzle-kit"

import { databaseConnectionOptions } from "./src/connection-options.js"

const options = databaseConnectionOptions(
	process.env.DATABASE_URL || "postgresql://localhost/postgres"
)

// Configuration only: importing this file does not run a migration or change data.
export default defineConfig({
	schema: "./src/schema.ts",
	out: "./src/migrations",
	dialect: "postgresql",
	schemaFilter: ["public"],
	// These exact tables are owned by the explicit mirror migration/CLI. Keep
	// schema push from treating its durable retry queue as deleted application tables.
	tablesFilter: [
		"!storage_mirror_schema",
		"!storage_mirror_nodes",
		"!storage_mirror_generations",
		"!storage_mirror_current",
	],
	dbCredentials: {
		url: options.connectionString!,
		ssl: options.ssl as { rejectUnauthorized: boolean; ca?: string } | false,
	},
})
