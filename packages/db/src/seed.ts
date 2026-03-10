/**
 * Database seed script for creating test users
 * Run with: pnpm --filter @repo/db seed
 *
 * Modes:
 * - SEED_MODE=api: create users via Better Auth API only
 * - SEED_MODE=direct: create users directly in DB only
 * - default(auto): try API first, fallback to direct DB if backend is unreachable
 */

import { config } from "dotenv"
import { randomBytes, randomUUID, scrypt as scryptCallback, type ScryptOptions } from "node:crypto"

// Load environment variables from packages/db/.env
config()

import { createDBClient } from "./client.js"
import { users, accounts } from "./schema.js"
import { eq } from "drizzle-orm"

const db = createDBClient()

type SeedRole = "enduser" | "supply" | "inspection" | "superadmin"

type SeedUser = {
	email: string
	password: string
	name: string
	role: SeedRole
	firstname: string
	lastname: string
}

function normalizeUrl(url: string): string {
	return url.replace(/\/+$/, "")
}

async function hashPasswordForBetterAuth(password: string): Promise<string> {
	const scryptOptions: ScryptOptions = {
		N: 16384,
		r: 16,
		p: 1,
		maxmem: 128 * 16384 * 16 * 2,
	}
	const salt = randomBytes(16).toString("hex")
	const key = await new Promise<Buffer>((resolve, reject) => {
		scryptCallback(password.normalize("NFKC"), salt, 64, scryptOptions, (error, derivedKey) => {
			if (error) {
				reject(error)
				return
			}
			resolve(derivedKey as Buffer)
		})
	})
	return `${salt}:${key.toString("hex")}`
}

async function createUserDirect(user: SeedUser): Promise<string> {
	const userId = randomUUID()
	const now = new Date()
	const hashedPassword = await hashPasswordForBetterAuth(user.password)

	await db.insert(users).values({
		id: userId,
		email: user.email,
		name: user.name,
		role: user.role,
		firstname: user.firstname,
		lastname: user.lastname,
		emailVerified: true,
		createdAt: now,
		updatedAt: now,
	})

	await db.insert(accounts).values({
		accountId: userId,
		providerId: "credential",
		userId,
		password: hashedPassword,
		createdAt: now,
		updatedAt: now,
	})

	return userId
}

async function seed() {
	console.log("🌱 Seeding database...")

	// Create test users via better-auth API
	const testUsers: SeedUser[] = [
		{
			email: "enduser@example.com",
			password: "password123",
			name: "End User",
			role: "enduser" as const,
			firstname: "End",
			lastname: "User",
		},
		{
			email: "supply@example.com",
			password: "password123",
			name: "Supply Officer",
			role: "supply" as const,
			firstname: "Supply",
			lastname: "Officer",
		},
		{
			email: "inspection@example.com",
			password: "password123",
			name: "Inspection Officer",
			role: "inspection" as const,
			firstname: "Inspection",
			lastname: "Officer",
		},
		{
			email: "superadmin@example.com",
			password: "password123",
			name: "Super Admin",
			role: "superadmin" as const,
			firstname: "Super",
			lastname: "Admin",
		},
	]
	const testEmails = testUsers.map(user => user.email)

	// First, clean up any existing test users
	console.log("🧹 Cleaning up existing test users...")
	let existingUsers: Array<{ id: string; email: string }> = []

	for (const email of testEmails) {
		const found = await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.email, email))
		existingUsers = existingUsers.concat(found)
	}

	for (const user of existingUsers) {
		// Delete accounts first (foreign key constraint)
		await db.delete(accounts).where(eq(accounts.userId, user.id))
		// Then delete user
		await db.delete(users).where(eq(users.id, user.id))
		console.log(`🗑️  Deleted existing user: ${user.email}`)
	}

	const backendUrl = normalizeUrl(process.env.BACKEND_URL || "http://localhost:3000")
	const seedMode = (process.env.SEED_MODE || "auto").toLowerCase()
	let useDirectDb = seedMode === "direct"
	const createdUsers: string[] = []

	for (const user of testUsers) {
		try {
			if (!useDirectDb && seedMode !== "direct") {
				try {
					// Create user via Better Auth signup endpoint
					const response = await fetch(`${backendUrl}/api/v1/auth/sign-up/email`, {
						method: "POST",
						headers: {
							"Content-Type": "application/json",
							"Origin": backendUrl,
						},
						body: JSON.stringify({
							email: user.email,
							password: user.password,
							name: user.name,
						}),
					})

					if (!response.ok) {
						const error = await response.text()
						throw new Error(`Failed to create user: ${error}`)
					}

					const result = (await response.json()) as { user?: { id: string } }
					const userId = result.user?.id

					if (!userId) {
						throw new Error("User creation succeeded but no user ID returned")
					}

					await db
						.update(users)
						.set({
							role: user.role,
							firstname: user.firstname,
							lastname: user.lastname,
							emailVerified: true,
							updatedAt: new Date(),
						})
						.where(eq(users.id, userId))
				} catch (apiError) {
					if (seedMode === "api") {
						throw apiError
					}
					useDirectDb = true
					console.warn(`⚠️  Backend signup unavailable at ${backendUrl}. Falling back to direct DB seeding.`)
					await createUserDirect(user)
				}
			} else {
				await createUserDirect(user)
			}

			console.log(`✅ Created ${user.role}: ${user.email}`)
			createdUsers.push(`${user.role}: ${user.email}`)
		} catch (error) {
			console.error(`❌ Error creating ${user.email}:`, error)
		}
	}

	if (createdUsers.length === 0) {
		console.error("\n❌ Seeding failed! No users were created.")
		console.error(`\n⚠️  Current mode: ${seedMode}`)
		console.error(`   BACKEND_URL: ${backendUrl}`)
		console.error("   For API-only mode, run backend or set BACKEND_URL to your AWS API URL.\n")
		process.exit(1)
	}

	console.log("\n🎉 Seeding completed successfully!")
	console.log(`\n📊 Created ${createdUsers.length} of ${testUsers.length} users:`)
	createdUsers.forEach((user) => console.log(`   ✓ ${user}`))
	console.log("\n📝 Password for all test users: password123")

	process.exit(0)
}

seed().catch((error) => {
	console.error("❌ Seeding failed:", error)
	process.exit(1)
})
