import assert from "node:assert/strict"
import test from "node:test"

import { projectWorkspaceSession } from "../dist/workspace-session.js"

process.env.BETTER_AUTH_SECRET = "synthetic-google-test-secret-never-used"
process.env.BETTER_AUTH_TRUSTED_ORIGINS = "https://invoices.example.test"
process.env.DATABASE_URL = "postgres://unused@127.0.0.1:1/no_connection"
process.env.DEPLOYMENT_MODE = "cloud"
process.env.GOOGLE_OAUTH_ENABLED = "true"
process.env.FRONTEND_URL = "https://invoices.example.test"
process.env.GOOGLE_CLIENT_ID = "synthetic.apps.googleusercontent.com"
process.env.GOOGLE_CLIENT_SECRET = "synthetic-google-secret"

const { createAuth } = await import("../dist/config.js")
const auth = createAuth()
const configuration = auth.options
const applicant = { name: "Applicant", email: "new@example.test", emailVerified: true }

test("configured Google sign-in uses the public versioned callback and links verified Google emails to existing accounts", () => {
	const google = configuration.socialProviders.google
	assert.equal(google.redirectURI, "https://invoices.example.test/api/v1/auth/callback/google")
	assert.equal(google.disableSignUp, false)
	assert.equal(google.disableIdTokenSignIn, true)
	assert.equal(configuration.account.accountLinking.enabled, true) // Google account linking
})

test("only a verified Google callback may create a restricted user through Better Auth", async () => {
	const create = configuration.databaseHooks.user.create.before
	const callback = { path: "/callback/:id", params: { id: "google" } }
	assert.equal(await create(applicant, { path: "/sign-up/email" }), false)
	assert.equal(await create(applicant, { ...callback, params: { id: "another-provider" } }), false)
	assert.equal(await create({ ...applicant, emailVerified: false }, callback), false)
	const { data } = await create(
		{ ...applicant, role: "super_administrator", isAdmin: true },
		callback
	)
	assert.equal(data.role, "accountant")
	assert.equal(data.isAdmin, false)
	assert.equal(data.companyId, null)
	assert.equal(data.restrictedRedirectPath, "/onboarding")
})

test("a password applicant can start onboarding while their email remains unverified", async () => {
	const db = {
		execute: async () => [
			{
				activeCompanyId: null,
				effectiveCompanyId: null,
				homeCompanyId: null,
				homeRole: "accountant",
				homeIsAdmin: false,
				isSuspended: false,
				lockedAt: null,
			},
		],
	}
	const projected = await projectWorkspaceSession(db, {
		user: {
			id: "password-applicant",
			companyId: null,
			role: "accountant",
			isAdmin: false,
			emailVerified: false,
			restrictedRedirectPath: "/onboarding",
		},
		session: { id: "applicant-session" },
	})
	assert.equal(projected.user.onboardingRequired, true)
	assert.equal(projected.user.emailVerified, false)
	assert.equal(projected.user.companyId, null)
	assert.equal(projected.user.isAdmin, false)
})
