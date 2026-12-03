import assert from "node:assert/strict"
import test from "node:test"
import { PgDialect } from "drizzle-orm/pg-core"

import { projectWorkspaceSession } from "../dist/workspace-session.js"

test("ordinary client session ignores legacy selected companies and preserves assigned branch", async () => {
	const previous = process.env.PLATFORM_ADMIN_USER_IDS
	process.env.PLATFORM_ADMIN_USER_IDS = "platform-only"
	try {
		const db = {
			execute: async statement => {
				const query = new PgDialect().sqlToQuery(statement)
				assert.doesNotMatch(query.sql, /CASE WHEN EXISTS/)
				assert.equal(query.params[0], "own-company")
				return [
					{
						homeCompanyId: "own-company",
						homeRole: "accountant",
						homeIsAdmin: false,
						isSuspended: false,
						lockedAt: null,
						homeId: "own-company",
						homeStatus: "active",
						activeCompanyId: "foreign-company",
						effectiveCompanyId: "own-company",
					},
				]
			},
		}
		const result = await projectWorkspaceSession(db, {
			user: {
				id: "staff",
				companyId: "own-company",
				role: "accountant",
				isAdmin: false,
				branchId: 12,
			},
			session: { id: "session" },
		})
		assert.equal(result.user.companyId, "own-company")
		assert.equal(result.user.branchId, 12)
		assert.equal(result.user.isClientWorkspace, false)
		assert.equal(result.user.isAdmin, false)
		assert.equal(result.user.isPlatformAdmin, false)
	} finally {
		if (previous === undefined) delete process.env.PLATFORM_ADMIN_USER_IDS
		else process.env.PLATFORM_ADMIN_USER_IDS = previous
	}
})

test("company administrator role and incoming flags cannot grant platform access", async () => {
	const previous = process.env.PLATFORM_ADMIN_USER_IDS
	process.env.PLATFORM_ADMIN_USER_IDS = "platform-only"
	try {
		const db = {
			execute: async statement => {
				const query = new PgDialect().sqlToQuery(statement)
				assert.doesNotMatch(query.sql, /CASE WHEN EXISTS/)
				assert.equal(query.params[0], "own-company")
				return [
					{
						homeCompanyId: "own-company",
						homeRole: "super_administrator",
						homeIsAdmin: true,
						isSuspended: false,
						lockedAt: null,
						homeId: "own-company",
						homeStatus: "active",
						activeCompanyId: "foreign-company",
						effectiveCompanyId: "own-company",
					},
				]
			},
		}
		const result = await projectWorkspaceSession(db, {
			user: {
				id: "client-admin",
				companyId: "own-company",
				role: "super_administrator",
				isAdmin: true,
				isPlatformAdmin: true,
				branchId: null,
			},
			session: { id: "session" },
		})
		assert.equal(result.user.companyId, "own-company")
		assert.equal(result.user.isAdmin, true)
		assert.equal(result.user.isPlatformAdmin, false)
		assert.equal(result.user.isClientWorkspace, false)
	} finally {
		if (previous === undefined) delete process.env.PLATFORM_ADMIN_USER_IDS
		else process.env.PLATFORM_ADMIN_USER_IDS = previous
	}
})
