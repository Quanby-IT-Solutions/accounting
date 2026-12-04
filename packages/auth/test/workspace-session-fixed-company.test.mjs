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
				assert.match(query.sql, /ELSE u.company_id END/)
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
				assert.match(query.sql, /ELSE u.company_id END/)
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

test("firm projection clears home branch and keeps verified home recovery after reparenting", async () => {
	const payload = {
		user: {
			id: "portfolio-user",
			companyId: "firm",
			role: "accountant",
			isAdmin: true,
			branchId: 7,
			officeId: 3,
		},
		session: { id: "firm-session" },
	}
	const row = {
		homeCompanyId: "firm",
		homeId: "firm",
		homeType: "accounting_firm",
		homeFirmId: "platform",
		homeStatus: "active",
		homeIsAdmin: true,
		homeRole: "accountant",
		activeCompanyId: "seller",
		effectiveCompanyId: "seller",
		targetId: "seller",
		targetFirmId: "firm",
		targetStatus: "active",
		targetType: "business",
	}
	const db = { execute: async () => [row] }
	const selected = await projectWorkspaceSession(db, payload)
	assert.equal(selected.user.isFirmAdmin, true)
	assert.equal(selected.user.isPlatformAdmin, false)
	assert.equal(selected.user.companyId, "seller")
	assert.equal(selected.user.branchId, null)
	assert.equal(selected.user.officeId, null)
	row.targetFirmId = "other"
	const revoked = await projectWorkspaceSession(db, payload)
	assert.equal(revoked.user.companyId, null)
	assert.equal(revoked.user.isAdmin, false)
	assert.equal(revoked.user.isFirmAdmin, true)
	assert.equal(revoked.user.homeCompanyId, "firm")
	assert.equal(revoked.user.workspaceAccessUnavailable, true)
})
