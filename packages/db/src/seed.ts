/**
 * Complete database seed (5 rows per table in current schema)
 * Run with: pnpm --filter @repo/db seed
 */

import { config } from "dotenv"
import { randomBytes, randomUUID, scrypt as scryptCallback, type ScryptOptions } from "node:crypto"
import { and, eq, inArray, like } from "drizzle-orm"

config()

import { createDBClient } from "./client.js"
import {
	accounts,
	buildings,
	departments,
	gamActivityLogs,
	gamPageCollections,
	offices,
	sessions,
	todos,
	twoFactors,
	userEsigns,
	users,
	verifications,
} from "./schema.js"

const db = createDBClient()

const SEED_PREFIX = "seed"
const PASSWORD = "password123"

const now = new Date()
const plusDays = (days: number) => new Date(now.getTime() + days * 24 * 60 * 60 * 1000)

const departmentRows = Array.from({ length: 5 }, (_, i) => ({
	id: `${SEED_PREFIX}-dept-${i + 1}`,
	name: `Seed Department ${i + 1}`,
	deptCode: `SD-${String(i + 1).padStart(2, "0")}`,
}))

const buildingRows = Array.from({ length: 5 }, (_, i) => ({
	id: `${SEED_PREFIX}-bldg-${i + 1}`,
	name: `Seed Building ${i + 1}`,
	address: `Seed Campus Block ${i + 1}`,
	numberOfFloors: 2 + i,
	dateConstructed: plusDays(-(365 * (10 - i))),
}))

const officeRows = Array.from({ length: 5 }, (_, i) => ({
	id: `${SEED_PREFIX}-office-${i + 1}`,
	departmentId: departmentRows[i]?.id ?? null,
	buildingId: buildingRows[i]?.id ?? null,
	name: `Seed Office ${i + 1}`,
	roomNumber: `R-${100 + i}`,
}))

const userRows = [
	{
		id: `${SEED_PREFIX}-user-1`,
		email: "seed.superadmin@gmail.com",
		name: "Seed Super Admin",
		firstname: "Seed",
		lastname: "Superadmin",
		role: "superadmin" as const,
		phoneNumber: "+639170000001",
		address: "Seed Address 1",
		nationality: "Filipino",
		birthdate: "1990-01-01",
		gender: "Male",
		position: "System Administrator",
		userType: "SuperAdmin" as const,
		isAdmin: true,
		officeId: officeRows[0]?.id ?? null,
	},
	{
		id: `${SEED_PREFIX}-user-2`,
		email: "seed.supply@gmail.com",
		name: "Seed Supply Officer",
		firstname: "Seed",
		lastname: "Supply",
		role: "supply" as const,
		phoneNumber: "+639170000002",
		address: "Seed Address 2",
		nationality: "Filipino",
		birthdate: "1991-02-02",
		gender: "Female",
		position: "Supply Officer",
		userType: "Admin" as const,
		isAdmin: false,
		officeId: officeRows[1]?.id ?? null,
	},
	{
		id: `${SEED_PREFIX}-user-3`,
		email: "seed.inspection@gmail.com",
		name: "Seed Inspection Officer",
		firstname: "Seed",
		lastname: "Inspection",
		role: "inspection" as const,
		phoneNumber: "+639170000003",
		address: "Seed Address 3",
		nationality: "Filipino",
		birthdate: "1992-03-03",
		gender: "Male",
		position: "Inspection Officer",
		userType: "User" as const,
		isAdmin: false,
		officeId: officeRows[2]?.id ?? null,
	},
	{
		id: `${SEED_PREFIX}-user-4`,
		email: "seed.enduser@gmail.com",
		name: "Seed End User",
		firstname: "Seed",
		lastname: "Enduser",
		role: "enduser" as const,
		phoneNumber: "+639170000004",
		address: "Seed Address 4",
		nationality: "Filipino",
		birthdate: "1993-04-04",
		gender: "Female",
		position: "Administrative Aide",
		userType: "User" as const,
		isAdmin: false,
		officeId: officeRows[3]?.id ?? null,
	},
	{
		id: `${SEED_PREFIX}-user-5`,
		email: "seed.accounting@gmail.com",
		name: "Seed Accounting Officer",
		firstname: "Seed",
		lastname: "Accounting",
		role: "accounting" as const,
		phoneNumber: "+639170000005",
		address: "Seed Address 5",
		nationality: "Filipino",
		birthdate: "1994-05-05",
		gender: "Male",
		position: "Accounting Officer",
		userType: "Head" as const,
		isAdmin: false,
		officeId: officeRows[4]?.id ?? null,
	},
]

const gamModuleRows = Array.from({ length: 5 }, (_, i) => {
	const moduleKey = `${SEED_PREFIX}-module-${i + 1}`
	return {
		moduleKey,
		collectionKey: "rows",
		payload: [
			{
				id: `${moduleKey}-row-1`,
				title: `Seed record ${i + 1}`,
				status: i % 2 === 0 ? "Approved" : "Draft",
			},
		],
		updatedBy: userRows[i]?.id ?? null,
		createdAt: plusDays(-(i + 1)),
		updatedAt: plusDays(-(i + 1)),
	}
})

const firstSeedUserId = userRows[0]?.id ?? `${SEED_PREFIX}-user-1`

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

async function cleanup() {
	const seedUserIds = userRows.map(user => user.id)
	const seedDeptIds = departmentRows.map(row => row.id)
	const seedBuildingIds = buildingRows.map(row => row.id)
	const seedOfficeIds = officeRows.map(row => row.id)

	await db.delete(gamActivityLogs).where(like(gamActivityLogs.moduleKey, `${SEED_PREFIX}-%`))
	await db.delete(gamPageCollections).where(like(gamPageCollections.moduleKey, `${SEED_PREFIX}-%`))
	await db.delete(todos).where(inArray(todos.authorId, seedUserIds))
	await db.delete(verifications).where(like(verifications.identifier, `${SEED_PREFIX}:%`))
	await db.delete(sessions).where(inArray(sessions.userId, seedUserIds))
	await db.delete(twoFactors).where(inArray(twoFactors.userId, seedUserIds))
	await db.delete(userEsigns).where(inArray(userEsigns.userId, seedUserIds))

	for (const userId of seedUserIds) {
		await db
			.delete(accounts)
			.where(and(eq(accounts.providerId, "credential"), eq(accounts.accountId, userId)))
	}

	await db.delete(users).where(inArray(users.id, seedUserIds))
	await db.delete(offices).where(inArray(offices.id, seedOfficeIds))
	await db.delete(buildings).where(inArray(buildings.id, seedBuildingIds))
	await db.delete(departments).where(inArray(departments.id, seedDeptIds))
}

async function seed() {
	console.log("🌱 Running complete seed (5 rows per table)...")

	await cleanup()

	await db.insert(departments).values(departmentRows)
	await db.insert(buildings).values(buildingRows)
	await db.insert(offices).values(officeRows)

	const hashedPassword = await hashPasswordForBetterAuth(PASSWORD)

	await db.insert(users).values(
		userRows.map((user, i) => ({
			id: user.id,
			email: user.email,
			name: user.name,
			fullname: user.name,
			username: user.email.split("@")[0] ?? user.id,
			position: user.position,
			userType: user.userType,
			role: user.role,
			isAdmin: user.isAdmin,
			profile: `Seed profile ${i + 1}`,
			officeId: user.officeId,
			firstname: user.firstname,
			lastname: user.lastname,
			image: `https://picsum.photos/seed/${user.id}/200/200`,
			phoneNumber: user.phoneNumber,
			address: user.address,
			nationality: user.nationality,
			birthdate: user.birthdate,
			gender: user.gender,
			emailVerified: true,
			twoFactorEnabled: i % 2 === 0,
			lastSeen: plusDays(-i),
			isSuspended: false,
			createdAt: plusDays(-(30 + i)),
			updatedAt: plusDays(-(i + 1)),
		})),
	)

	await db.insert(accounts).values(
		userRows.map((user, i) => ({
			id: `${SEED_PREFIX}-acct-${i + 1}`,
			accountId: user.id,
			providerId: "credential",
			userId: user.id,
			password: hashedPassword,
			scope: "seed:full",
			createdAt: plusDays(-(30 + i)),
			updatedAt: plusDays(-(i + 1)),
		})),
	)

	await db.insert(sessions).values(
		userRows.map((user, i) => ({
			id: `${SEED_PREFIX}-session-${i + 1}`,
			token: `${SEED_PREFIX}-token-${i + 1}-${randomUUID()}`,
			userId: user.id,
			expiresAt: plusDays(7 + i),
			ipAddress: `10.0.0.${10 + i}`,
			userAgent: "Seed Agent/1.0",
			createdAt: plusDays(-i),
			updatedAt: plusDays(-i),
		})),
	)

	await db.insert(verifications).values(
		Array.from({ length: 5 }, (_, i) => ({
			id: `${SEED_PREFIX}-verify-${i + 1}`,
			identifier: `${SEED_PREFIX}:verify:${i + 1}`,
			value: `${SEED_PREFIX}-value-${i + 1}`,
			expiresAt: plusDays(2 + i),
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		})),
	)

	await db.insert(twoFactors).values(
		userRows.map((user, i) => ({
			secret: randomBytes(16).toString("hex"),
			backupCodes: JSON.stringify(Array.from({ length: 5 }, (_, idx) => `${SEED_PREFIX}-${i + 1}-code-${idx + 1}`)),
			userId: user.id,
		})),
	)

	await db.insert(userEsigns).values(
		userRows.map((user, i) => ({
			userId: user.id,
			esign: `https://picsum.photos/seed/esign-${i + 1}/300/120`,
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		})),
	)

	await db.insert(todos).values(
		Array.from({ length: 5 }, (_, i) => ({
			title: `Seed Todo ${i + 1}`,
			completed: i % 2 === 0,
			authorId: userRows[i % userRows.length]?.id ?? firstSeedUserId,
			createdAt: plusDays(-(i + 1)),
			updatedAt: plusDays(-(i + 1)),
		})),
	)

	await db.insert(gamPageCollections).values(gamModuleRows)

	await db.insert(gamActivityLogs).values(
		Array.from({ length: 5 }, (_, i) => ({
			moduleKey: gamModuleRows[i]?.moduleKey ?? `${SEED_PREFIX}-module-${i + 1}`,
			collectionKey: "rows",
			action: "seed-init",
			description: `Seeded module payload ${i + 1}`,
			actorId: userRows[i]?.id ?? null,
			metadata: {
				seedRun: true,
				index: i + 1,
			},
			createdAt: plusDays(-(i + 1)),
		})),
	)

	console.log("✅ Seed completed.")
	console.log("\nSeeded tables (5 rows each):")
	console.log("- departments")
	console.log("- buildings")
	console.log("- offices")
	console.log("- users")
	console.log("- accounts")
	console.log("- sessions")
	console.log("- verifications")
	console.log("- two_factors")
	console.log("- user_esigns")
	console.log("- todos")
	console.log("- gam_page_collections")
	console.log("- gam_activity_logs")
	console.log(`\nDefault seeded password for all users: ${PASSWORD}`)
}

seed().catch(error => {
	console.error("❌ Complete seed failed:", error)
	process.exit(1)
})
