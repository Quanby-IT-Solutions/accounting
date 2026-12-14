import assert from "node:assert/strict"
import test from "node:test"

import { projectWorkspaceSession } from "../dist/workspace-session.js"

const id = "510d591d-e694-457f-823f-09d7336e7119"
const unrelatedId = "0519a8f5-2ea3-4ae0-80ba-3cb26a0b49d2"
const companyId = "476976a0-2eea-41b5-9e98-76148daf64fb"
const session = { id: "test-session", activeCompanyId: companyId }
const user = {
	id,
	role: "super_administrator",
	companyId,
	isAdmin: true,
	emailVerified: true,
	branchId: 7,
}

const db = {
	execute: async () => [
		{
			activeCompanyId: companyId,
			effectiveCompanyId: companyId,
			homeCompanyId: companyId,
			homeRole: user.role,
			homeIsAdmin: true,
			homeBranchId: 7,
			isSuspended: false,
			lockedAt: null,
		},
	],
}

function configure(t, reviewerList) {
	const originalReviewerList = process.env.ONBOARDING_ADMIN_USER_IDS
	const originalPlatformList = process.env.PLATFORM_ADMIN_USER_IDS
	if (reviewerList === undefined) delete process.env.ONBOARDING_ADMIN_USER_IDS
	else process.env.ONBOARDING_ADMIN_USER_IDS = reviewerList
	process.env.PLATFORM_ADMIN_USER_IDS = id
	t.after(() => {
		if (originalReviewerList === undefined) delete process.env.ONBOARDING_ADMIN_USER_IDS
		else process.env.ONBOARDING_ADMIN_USER_IDS = originalReviewerList
		if (originalPlatformList === undefined) delete process.env.PLATFORM_ADMIN_USER_IDS
		else process.env.PLATFORM_ADMIN_USER_IDS = originalPlatformList
	})
}

test("an explicitly configured reviewer has only onboarding authority in the session", async t => {
	configure(t, ` ${id} , ${unrelatedId} `)
	const projected = await projectWorkspaceSession(db, {
		session,
		user: { ...user, isBusinessOwner: true },
	})
	assert.equal(projected.user.isOnboardingAdmin, true)
	assert.equal(projected.user.canReviewOnboarding, true)
	assert.equal(projected.user.isPlatformAdmin, false)
	assert.equal(projected.user.isAdmin, false)
	assert.equal(projected.user.companyId, null)
	assert.equal(projected.user.homeCompanyId, null)
	assert.equal(projected.user.branchId, null)
	assert.equal(projected.user.isBusinessOwner, undefined)
	assert.equal(projected.session.activeCompanyId, null)
})

test("an explicitly empty list disables review without changing ordinary platform access", async t => {
	configure(t, "")
	const projected = await projectWorkspaceSession(db, {
		session,
		user: { ...user, isOnboardingAdmin: true, canReviewOnboarding: true },
	})
	assert.equal(projected.user.isOnboardingAdmin, false)
	assert.equal(projected.user.canReviewOnboarding, false)
	assert.equal(projected.user.isPlatformAdmin, true)
})

test("an unset list keeps existing platform review authority", async t => {
	configure(t, undefined)
	const projected = await projectWorkspaceSession(db, { session, user })
	assert.equal(projected.user.isOnboardingAdmin, false)
	assert.equal(projected.user.canReviewOnboarding, true)
	assert.equal(projected.user.isPlatformAdmin, true)
})

test("an explicitly listed pending applicant still has no review authority", async t => {
	configure(t, id)
	const projected = await projectWorkspaceSession(db, {
		session,
		user: { ...user, restrictedRedirectPath: "/onboarding" },
	})
	assert.equal(projected.user.onboardingRequired, true)
	assert.equal(projected.user.isOnboardingAdmin, false)
	assert.equal(projected.user.canReviewOnboarding, false)
	assert.equal(projected.user.isPlatformAdmin, false)
})
