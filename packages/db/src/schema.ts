import { defineRelations, sql } from "drizzle-orm"
import { index, pgEnum, primaryKey } from "drizzle-orm/pg-core"

import { createTable } from "./utils/table.js"

// ============================================================================
// ENUMS
// ============================================================================

export const userTypeEnum = pgEnum("user_type", ["SuperAdmin", "Admin", "User", "Head"])

export const userRoleEnum = pgEnum("user_role", [
	"superadmin",
	"accounting",
	"supply",
	"bac",
	"inspection",
	"enduser",
	"president",
	"supplier",
	"asset_manager",
])

// ============================================================================
// CORE REFERENCE TABLES
// ============================================================================

export const departments = createTable("departments", t => ({
	id: t.text("id").primaryKey(),
	name: t.text("name").notNull(),
	deptCode: t.text("dept_code"),
}))

export const buildings = createTable("buildings", t => ({
	id: t.text("id").primaryKey(),
	name: t.text("name").notNull(),
	address: t.text("address"),
	numberOfFloors: t.integer("numberOfFloors"),
	dateConstructed: t.timestamp("dateConstructed", { mode: "date" }),
}))

export const offices = createTable("offices", t => ({
	id: t.text("id").primaryKey(),
	departmentId: t.text("department_id").references(() => departments.id),
	buildingId: t.text("building_id").references(() => buildings.id),
	name: t.text("name").notNull(),
	roomNumber: t.text("roomNumber"),
}))

// ============================================================================
// USERS / AUTH TABLES
// ============================================================================

export const users = createTable("users", t => ({
	id: t.text("id").primaryKey(),
	fullname: t.text("fullname").default(""),
	username: t.text("username").default(""),
	password: t.text("password").default(""),
	position: t.text("position"),
	userType: userTypeEnum("user_type").default("User"),
	role: userRoleEnum("role").default("enduser").notNull(),
	isAdmin: t.boolean("isAdmin"),
	profile: t.text("profile").default(""),
	officeId: t.text("officeId").references(() => offices.id),
	email: t.text("email").unique().notNull(),
	name: t.text("name").notNull(),
	firstname: t.text("firstname"),
	lastname: t.text("lastname"),
	image: t.text("image"),
	phoneNumber: t.text("phone_number"),
	address: t.text("address"),
	nationality: t.text("nationality"),
	birthdate: t.text("birthdate"),
	gender: t.text("gender"),
	emailVerified: t.boolean("email_verified").default(false).notNull(),
	twoFactorEnabled: t.boolean("two_factor_enabled").default(false).notNull(),
	lastSeen: t.timestamp("last_seen", { mode: "date" }),
	isSuspended: t.boolean("is_suspended").default(false).notNull(),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const twoFactors = createTable("two_factors", t => ({
	id: t.serial("id").primaryKey(),
	secret: t.text("secret").notNull(),
	backupCodes: t.text("backup_codes").notNull(),
	userId: t.text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
}))

export const userEsigns = createTable("user_esigns", t => ({
	id: t.serial("id").primaryKey(),
	userId: t.text("user_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
	esign: t.text("esign").notNull(),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const sessions = createTable("sessions", t => ({
	id: t.text("id").primaryKey(),
	token: t.text("token").notNull().unique(),
	userId: t.text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
	expiresAt: t.timestamp("expires_at", { mode: "date" }).notNull(),
	ipAddress: t.text("ip_address"),
	userAgent: t.text("user_agent"),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

export const accounts = createTable(
	"accounts",
	t => ({
		id: t.text("id"),
		accountId: t.text("account_id").notNull(),
		providerId: t.text("provider_id").notNull(),
		userId: t.text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
		accessToken: t.text("access_token"),
		refreshToken: t.text("refresh_token"),
		idToken: t.text("id_token"),
		accessTokenExpiresAt: t.timestamp("access_token_expires_at", { mode: "date" }),
		refreshTokenExpiresAt: t.timestamp("refresh_token_expires_at", { mode: "date" }),
		scope: t.text("scope"),
		password: t.text("password"),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [primaryKey({ columns: [t.providerId, t.accountId] }), index("account_user_id_idx").on(t.userId)],
)

export const verifications = createTable(
	"verifications",
	t => ({
		id: t.text("id"),
		identifier: t.text("identifier").notNull(),
		value: t.text("value").notNull(),
		expiresAt: t.timestamp("expires_at", { mode: "date" }).notNull(),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow(),
	}),
	t => [primaryKey({ columns: [t.identifier, t.value] })],
)

export const todos = createTable("todos", t => ({
	id: t.serial("id").primaryKey(),
	title: t.text("title").notNull(),
	completed: t.boolean("completed").notNull().default(false),
	authorId: t.text("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
	createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
}))

// ============================================================================
// GAM APP TABLES (NEW, SHARED BY ALL GAM PAGES)
// ============================================================================

export const gamPageCollections = createTable(
	"gam_page_collections",
	t => ({
		moduleKey: t.text("module_key").notNull(),
		collectionKey: t.text("collection_key").notNull(),
		payload: t.jsonb("payload").$type<unknown>().notNull().default(sql`'[]'::jsonb`),
		updatedBy: t.text("updated_by").references(() => users.id, { onDelete: "set null" }),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
		updatedAt: t.timestamp("updated_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		primaryKey({ columns: [t.moduleKey, t.collectionKey] }),
		index("gam_page_collections_module_idx").on(t.moduleKey),
		index("gam_page_collections_updated_idx").on(t.updatedAt),
	],
)

export const gamActivityLogs = createTable(
	"gam_activity_logs",
	t => ({
		id: t.serial("id").primaryKey(),
		moduleKey: t.text("module_key").notNull(),
		collectionKey: t.text("collection_key").notNull(),
		action: t.text("action").notNull(),
		description: t.text("description"),
		actorId: t.text("actor_id").references(() => users.id, { onDelete: "set null" }),
		metadata: t.jsonb("metadata").$type<Record<string, unknown>>().notNull().default(sql`'{}'::jsonb`),
		createdAt: t.timestamp("created_at", { mode: "date" }).defaultNow().notNull(),
	}),
	t => [
		index("gam_activity_logs_module_idx").on(t.moduleKey, t.collectionKey),
		index("gam_activity_logs_created_idx").on(t.createdAt),
	],
)

// ============================================================================
// RELATIONS
// ============================================================================

export const relations = defineRelations(
	{
		departments,
		buildings,
		offices,
		users,
		userEsigns,
		sessions,
		accounts,
		todos,
		twoFactors,
		gamPageCollections,
		gamActivityLogs,
	},
	r => ({
		departments: {
			offices: r.many.offices(),
		},
		buildings: {
			offices: r.many.offices(),
		},
		offices: {
			department: r.one.departments({ from: r.offices.departmentId, to: r.departments.id }),
			building: r.one.buildings({ from: r.offices.buildingId, to: r.buildings.id }),
			users: r.many.users(),
		},
		users: {
			office: r.one.offices({ from: r.users.officeId, to: r.offices.id }),
			esign: r.one.userEsigns({ from: r.users.id, to: r.userEsigns.userId }),
			sessions: r.many.sessions(),
			accounts: r.many.accounts(),
			twoFactors: r.many.twoFactors(),
			todos: r.many.todos(),
			gamCollections: r.many.gamPageCollections(),
			gamActivities: r.many.gamActivityLogs(),
		},
		userEsigns: {
			user: r.one.users({ from: r.userEsigns.userId, to: r.users.id }),
		},
		sessions: {
			user: r.one.users({ from: r.sessions.userId, to: r.users.id }),
		},
		accounts: {
			user: r.one.users({ from: r.accounts.userId, to: r.users.id }),
		},
		twoFactors: {
			user: r.one.users({ from: r.twoFactors.userId, to: r.users.id }),
		},
		todos: {
			author: r.one.users({ from: r.todos.authorId, to: r.users.id }),
		},
		gamPageCollections: {
			updater: r.one.users({ from: r.gamPageCollections.updatedBy, to: r.users.id }),
		},
		gamActivityLogs: {
			actor: r.one.users({ from: r.gamActivityLogs.actorId, to: r.users.id }),
		},
	}),
)

// ============================================================================
// SCHEMA
// ============================================================================

export const schema = Object.assign(
	{
		userTypeEnum,
		userRoleEnum,
		departments,
		buildings,
		offices,
		users,
		twoFactors,
		userEsigns,
		sessions,
		accounts,
		verifications,
		todos,
		gamPageCollections,
		gamActivityLogs,
	},
	relations,
)
