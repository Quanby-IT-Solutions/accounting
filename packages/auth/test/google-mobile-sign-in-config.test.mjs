import assert from "node:assert/strict"
import test from "node:test"

import {
	createGoogleMobileSignIn,
	GOOGLE_MOBILE_SIGN_IN_HOOK,
} from "../dist/google-mobile-sign-in.js"

// ACC-8: the installed hook inside the real Better Auth options. Synthetic
// values only; the database client is never connected.
process.env.BETTER_AUTH_SECRET = "synthetic-google-mobile-test-secret-never-used"
process.env.BETTER_AUTH_TRUSTED_ORIGINS = "https://invoices.example.test"
process.env.DATABASE_URL = "postgres://unused@127.0.0.1:1/no_connection"
process.env.DEPLOYMENT_MODE = "cloud"
process.env.GOOGLE_OAUTH_ENABLED = "true"
process.env.FRONTEND_URL = "https://invoices.example.test"
process.env.GOOGLE_CLIENT_ID = "100-web.apps.googleusercontent.com"
process.env.GOOGLE_CLIENT_SECRET = "synthetic-google-secret"

const ANDROID = "100-android.apps.googleusercontent.com"
const { createAuth } = await import("../dist/config.js")

const idTokenCtx = {
	path: "/sign-in/social",
	body: { provider: "google", idToken: { token: "t" } },
}
const applicant = { name: "Applicant", email: "new@example.test", emailVerified: true }

function withHook(t, hook) {
	globalThis[GOOGLE_MOBILE_SIGN_IN_HOOK] = hook
	t.after(() => delete globalThis[GOOGLE_MOBILE_SIGN_IN_HOOK])
}

test("without the hook, ID-token sign-in stays off and the ID-token path creates no user", async () => {
	delete globalThis[GOOGLE_MOBILE_SIGN_IN_HOOK]
	const options = createAuth().options
	assert.equal(options.socialProviders.google.disableIdTokenSignIn, true)
	assert.equal(options.socialProviders.google.verifyIdToken, undefined)
	assert.equal(await options.databaseHooks.user.create.before(applicant, idTokenCtx), false)
})

test("with the hook, the app's ID token is verified by the hook and keeps the web client settings", t => {
	withHook(
		t,
		createGoogleMobileSignIn([ANDROID], async () => null)
	)
	const google = createAuth().options.socialProviders.google
	assert.equal(google.disableIdTokenSignIn, false)
	assert.equal(typeof google.verifyIdToken, "function")
	assert.equal(google.clientId, process.env.GOOGLE_CLIENT_ID)
	assert.equal(google.redirectURI, "https://invoices.example.test/api/v1/auth/callback/google")
	assert.equal(google.disableSignUp, false)
})

test("the ID-token path follows the web's sign-up rule: verified email, restricted applicant", async t => {
	withHook(
		t,
		createGoogleMobileSignIn([ANDROID], async () => null)
	)
	const create = createAuth().options.databaseHooks.user.create.before
	assert.equal(await create({ ...applicant, emailVerified: false }, idTokenCtx), false)
	assert.equal(
		await create(applicant, { path: "/sign-in/social", body: { provider: "google" } }),
		false
	)
	assert.equal(await create(applicant, { path: "/sign-up/email" }), false)
	const { data } = await create(
		{ ...applicant, role: "super_administrator", isAdmin: true },
		idTokenCtx
	)
	assert.equal(data.role, "accountant")
	assert.equal(data.isAdmin, false)
	assert.equal(data.companyId, null)
	assert.equal(data.restrictedRedirectPath, "/onboarding")
})

test("the ID-token path keeps the web's account linking guard and blocked link endpoint", async t => {
	withHook(
		t,
		createGoogleMobileSignIn([ANDROID], async () => null)
	)
	const options = createAuth().options
	// Better Auth runs this guard before it links either Google path to an existing account.
	assert.equal(options.account.accountLinking.enabled, true)
	const source = { action: "link-account", method: "oauth", oauth: { providerId: "google" } }
	assert.deepEqual(
		await options.user.validateUserInfo({
			user: { id: "existing-user", email: applicant.email, emailVerified: false },
			source,
		}),
		{ error: "account_not_linked" }
	)
	assert.ok(options.disabledPaths.includes("/link-social"))
})

test("on-premise ignores the hook: no Google provider at all", t => {
	withHook(
		t,
		createGoogleMobileSignIn([ANDROID], async () => null)
	)
	const previous = { ...process.env }
	t.after(() => {
		process.env = previous
	})
	process.env = {
		...previous,
		DEPLOYMENT_MODE: "onpremise",
		FRONTEND_URL: "https://accounting.lan",
	}
	const options = createAuth().options
	assert.deepEqual(Object.keys(options.socialProviders), [])
})
