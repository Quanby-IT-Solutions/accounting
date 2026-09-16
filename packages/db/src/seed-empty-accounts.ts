/** Empty onboarding accounts. Safe to rerun: existing accounts are never reset. */
import { pathToFileURL } from "node:url"
import { hashPassword } from "better-auth/crypto"
import { config } from "dotenv"
import { eq } from "drizzle-orm"

import { createDBClient, type DBClient } from "./client.js"
import { accounts, passwordHistory, users } from "./schema.js"

export const EMPTY_SAMPLE_PASSWORD = "password123"
export const EMPTY_SAMPLE_ACCOUNTS = [
	{
		id: "a5700000-0000-4000-8000-000000000001",
		email: "fresh1@quanby.com",
		name: "Fresh Workspace One",
		username: "fresh-workspace-one",
	},
	{
		id: "a5700000-0000-4000-8000-000000000002",
		email: "fresh2@quanby.com",
		name: "Fresh Workspace Two",
		username: "fresh-workspace-two",
	},
	{
		id: "a5700000-0000-4000-8000-000000000003",
		email: "joseph.delacruz@gmail.com",
		name: "Joseph Dela Cruz",
		username: "joseph-dela-cruz",
	},
	{
		id: "a5700000-0000-4000-8000-000000000004",
		email: "kishine.padios.narciso@gmail.com",
		name: "Kishine Padios Narciso",
		username: "kishine-padios-narciso",
	},
	{
		id: "a5700000-0000-4000-8000-000000000005",
		email: "lauren.aguilan@gmail.com",
		name: "Lauren Aguilan",
		username: "lauren-aguilan",
	},
] as const

export async function seedEmptyAccounts(db: DBClient) {
	const password = await hashPassword(EMPTY_SAMPLE_PASSWORD)
	for (const sample of EMPTY_SAMPLE_ACCOUNTS) {
		await db.transaction(async tx => {
			const [existing] = await tx
				.select({ id: users.id })
				.from(users)
				.where(eq(users.email, sample.email))
				.limit(1)
			if (existing) return
			await tx.insert(users).values({
				...sample,
				fullname: sample.name,
				role: "super_administrator",
				userType: "SuperAdmin",
				isAdmin: true,
				emailVerified: true,
				companyId: null,
				mustChangePassword: false,
				passwordExpiresAt: null,
			})
			await tx.insert(accounts).values({
				id: `${sample.id}-credential`,
				accountId: sample.id,
				providerId: "credential",
				userId: sample.id,
				password,
			})
			await tx.insert(passwordHistory).values({ userId: sample.id, passwordHash: password })
		})
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	config()
	const db = createDBClient()
	try {
		await seedEmptyAccounts(db)
		console.log("Empty sample accounts are ready. Existing accounts were preserved.")
		for (const sample of EMPTY_SAMPLE_ACCOUNTS) console.log(sample.email)
	} finally {
		await db.$client.end()
	}
}
