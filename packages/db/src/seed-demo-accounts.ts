/** Restore only quick-demo access. Never reset company assignments or business data. */
import { pathToFileURL } from "node:url"
import { hashPassword } from "better-auth/crypto"
import { config } from "dotenv"
import { and, eq } from "drizzle-orm"

import { createDBClient, type DBClient } from "./client.js"
import { accounts, passwordHistory, users } from "./schema.js"

export const DEMO_ACCOUNTS = [
	{
		id: "quanby-user-super-admin",
		email: "admin@quanby.com",
		name: "Demo Administrator",
		username: "admin",
	},
	{
		id: "quanby-user-setup-admin",
		email: "setup@quanbyit.com",
		name: "Setup Demo",
		username: "setup-demo",
	},
	{
		id: "quanby-user-chrisma-admin",
		email: "chrisma@quanbyit.com",
		name: "Chrisma",
		username: "chrisma",
	},
] as const

export async function seedDemoAccounts(db: DBClient) {
	const password = await hashPassword("password123")
	await db.transaction(async tx => {
		for (const demo of DEMO_ACCOUNTS) {
			const [existing] = await tx
				.select({ id: users.id })
				.from(users)
				.where(eq(users.email, demo.email))
			const access = {
				emailVerified: true,
				isSuspended: false,
				lockedAt: null,
				failedLoginCount: 0,
				dormantFlaggedAt: null,
				mustChangePassword: false,
				passwordExpiresAt: null,
				updatedAt: new Date(),
			}
			const userId = existing?.id ?? demo.id
			if (existing) {
				await tx.update(users).set(access).where(eq(users.id, userId))
			} else {
				await tx
					.insert(users)
					.values({
						...demo,
						...access,
						fullname: demo.name,
						role: "super_administrator",
						userType: "SuperAdmin",
						isAdmin: true,
					})
			}
			const credentials = and(eq(accounts.userId, userId), eq(accounts.providerId, "credential"))
			const [credential] = await tx.select({ id: accounts.id }).from(accounts).where(credentials)
			if (credential) {
				await tx.update(accounts).set({ password, updatedAt: new Date() }).where(credentials)
			} else {
				await tx
					.insert(accounts)
					.values({
						id: `${userId}-credential`,
						userId,
						accountId: userId,
						providerId: "credential",
						password,
					})
			}
			await tx.insert(passwordHistory).values({ userId, passwordHash: password })
		}
	})
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	config()
	const db = createDBClient()
	try {
		await seedDemoAccounts(db)
		console.log("Quick-demo access restored. Company assignments and business records preserved.")
		for (const demo of DEMO_ACCOUNTS) console.log(demo.email)
	} finally {
		await db.$client.end()
	}
}
