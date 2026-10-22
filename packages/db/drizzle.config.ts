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
	dbCredentials: {
		url: options.connectionString!,
		ssl: options.ssl as { rejectUnauthorized: boolean; ca?: string } | false,
	},
})
