import { config } from "dotenv"
import { sql } from "drizzle-orm"

import { createDBClient } from "./client.js"

config({ path: ".env" })

const db = createDBClient()

console.log("Dropping all tables in public schema...")
await db.execute(sql`DROP SCHEMA public CASCADE`)
await db.execute(sql`CREATE SCHEMA public`)
await db.execute(sql`GRANT ALL ON SCHEMA public TO public`)
console.log("All tables dropped. Schema reset.")

process.exit(0)
