import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import {
	createGoogleMobileSignIn,
	GOOGLE_MOBILE_SIGN_IN_HOOK,
	installGoogleMobileSignIn,
	isGoogleIdTokenSignIn,
	isIssuedToMobileClient,
	parseGoogleMobileClientIds,
} from "../dist/google-mobile-sign-in.js"

// ACC-8: Google sign-in from the mobile app with a Google ID token. No
// database and no network: Google's verifier is replaced by a stub.

const WEB = "100-web.apps.googleusercontent.com"
const ANDROID = "100-android.apps.googleusercontent.com"
const IOS = "100-ios.apps.googleusercontent.com"
const OTHER = "999-other.apps.googleusercontent.com"
const TOKEN = "synthetic.google.id-token"

function stubVerifier(claims) {
	const calls = []
	const verify = async options => {
		calls.push(options)
		return typeof claims === "function" ? claims(options) : claims
	}
	return { verify, calls }
}

test("GOOGLE_MOBILE_CLIENT_IDS: unset or blank is off, a list is trimmed and deduplicated", () => {
	for (const raw of [undefined, "", " ", ",,", " , "])
		assert.deepEqual(parseGoogleMobileClientIds(raw), [])
	assert.deepEqual(parseGoogleMobileClientIds(` ${ANDROID} ,${IOS},${ANDROID}, `), [ANDROID, IOS])
})

test("GOOGLE_MOBILE_CLIENT_IDS: anything that is not a Google client ID stops start-up", () => {
	for (const raw of [
		"not-a-client",
		`${ANDROID},https://evil.test`,
		"*",
		"apps.googleusercontent.com",
	]) {
		assert.throws(() => parseGoogleMobileClientIds(raw), /GOOGLE_MOBILE_CLIENT_IDS/, raw)
	}
})

test("install: nothing is installed while the key is unset (today's behaviour)", t => {
	const previous = globalThis[GOOGLE_MOBILE_SIGN_IN_HOOK]
	t.after(() => {
		if (previous === undefined) delete globalThis[GOOGLE_MOBILE_SIGN_IN_HOOK]
		else globalThis[GOOGLE_MOBILE_SIGN_IN_HOOK] = previous
	})
	delete globalThis[GOOGLE_MOBILE_SIGN_IN_HOOK]
	assert.equal(installGoogleMobileSignIn({}), false)
	assert.equal(installGoogleMobileSignIn({ GOOGLE_MOBILE_CLIENT_IDS: " " }), false)
	assert.equal(globalThis[GOOGLE_MOBILE_SIGN_IN_HOOK], undefined)
	assert.equal(installGoogleMobileSignIn({ GOOGLE_MOBILE_CLIENT_IDS: ANDROID }), true)
	const hook = globalThis[GOOGLE_MOBILE_SIGN_IN_HOOK]
	assert.equal(typeof hook.providerOptions, "function")
	assert.equal(typeof hook.isSignIn, "function")
	assert.equal(GOOGLE_MOBILE_SIGN_IN_HOOK, Symbol.for("quanby.auth.google-mobile-sign-in"))
})

test("only a Google ID-token request to /sign-in/social counts as a mobile Google sign-in", () => {
	const body = { provider: "google", idToken: { token: TOKEN } }
	assert.equal(isGoogleIdTokenSignIn({ path: "/sign-in/social", body }), true)
	for (const ctx of [
		null,
		undefined,
		{},
		{ path: "/sign-in/email", body },
		{ path: "/callback/:id", params: { id: "google" }, body },
		{ path: "/sign-in/social", body: { provider: "google" } },
		{ path: "/sign-in/social", body: { provider: "apple", idToken: { token: TOKEN } } },
		{ path: "/sign-in/social", body: { provider: "google", idToken: { token: 42 } } },
		{ path: "/sign-in/social", body: { provider: "google", idToken: TOKEN } },
	]) {
		assert.equal(isGoogleIdTokenSignIn(ctx), false, JSON.stringify(ctx))
	}
})

test("a token must be issued to a listed mobile client", () => {
	const mobile = [ANDROID, IOS]
	// Android and iOS with a server client ID: aud is the web client, azp the phone.
	assert.equal(isIssuedToMobileClient({ aud: WEB, azp: ANDROID }, mobile), true)
	assert.equal(isIssuedToMobileClient({ aud: WEB, azp: IOS }, mobile), true)
	// iOS without a server client ID: the phone is the audience.
	assert.equal(isIssuedToMobileClient({ aud: IOS }, mobile), true)
	assert.equal(isIssuedToMobileClient({ aud: [WEB, IOS] }, mobile), true)
	// A web token, or one for another app, is not a mobile sign-in.
	assert.equal(isIssuedToMobileClient({ aud: WEB, azp: WEB }, mobile), false)
	assert.equal(isIssuedToMobileClient({ aud: WEB }, mobile), false)
	assert.equal(isIssuedToMobileClient({ aud: IOS, azp: OTHER }, mobile), false)
	assert.equal(isIssuedToMobileClient({ aud: OTHER, azp: OTHER }, mobile), false)
	assert.equal(isIssuedToMobileClient({}, mobile), false)
})

test("provider options turn ID-token sign-in on and verify against Google's rules", async () => {
	const { verify, calls } = stubVerifier({
		iss: "https://accounts.google.com",
		aud: WEB,
		azp: ANDROID,
	})
	const options = createGoogleMobileSignIn([ANDROID, IOS], verify).providerOptions(` ${WEB} `)
	assert.equal(options.disableIdTokenSignIn, false)
	assert.equal(await options.verifyIdToken(TOKEN, "nonce-1"), true)
	assert.deepEqual(calls, [{ token: TOKEN, audience: [WEB, ANDROID, IOS], nonce: "nonce-1" }])
})

test("verification fails closed", async () => {
	const cases = [
		["Google refuses the token (signature, issuer, expiry, audience)", null],
		["a web-client token", { aud: WEB, azp: WEB }],
		["another app's token", { aud: WEB, azp: OTHER }],
		[
			"the verifier throws (Google keys unreachable)",
			() => {
				throw new Error("JWKS fetch failed")
			},
		],
	]
	for (const [label, claims] of cases) {
		const { verify } = stubVerifier(claims)
		const options = createGoogleMobileSignIn([ANDROID], verify).providerOptions(WEB)
		assert.equal(await options.verifyIdToken(TOKEN), false, label)
	}
	const { verify, calls } = stubVerifier({ aud: WEB, azp: ANDROID })
	assert.equal(
		await createGoogleMobileSignIn([], verify).providerOptions(WEB).verifyIdToken(TOKEN),
		false
	)
	assert.equal(calls.length, 0, "no mobile client: never accepted")
})

test("the hook's isSignIn is the ID-token request check", () => {
	const hook = createGoogleMobileSignIn([ANDROID], async () => null)
	assert.equal(
		hook.isSignIn({
			path: "/sign-in/social",
			body: { provider: "google", idToken: { token: TOKEN } },
		}),
		true
	)
	assert.equal(hook.isSignIn({ path: "/callback/:id", params: { id: "google" } }), false)
})

test("config.ts wires the hook without a new runtime import, only with web Google on", () => {
	const config = readFileSync(new URL("../src/config.ts", import.meta.url), "utf8")
	// Tests load config.ts with a fixed import list: only a type import is allowed.
	assert.match(
		config,
		/^import type \{ GoogleMobileSignInHook \} from "\.\/google-mobile-sign-in\.js"$/m
	)
	assert.doesNotMatch(config, /^import \{[^}]*\} from "\.\/google-mobile-sign-in\.js"/m)
	assert.match(config, /Symbol\.for\("quanby\.auth\.google-mobile-sign-in"\)/)
	assert.match(config, /const googleMobile = googleOrigin\s*\?/)
	// Every hook that treats the web callback as a Google sign-in treats the ID-token path the same.
	assert.doesNotMatch(config, /!isGoogleCallback\(ctx\) \|\| user\.emailVerified/)
	assert.match(config, /!isGoogleSignIn\(ctx\) \|\| user\.emailVerified !== true/)
	assert.match(config, /if \(isGoogleSignIn\(ctx\)\) \{/)
	assert.match(config, /isGoogleCallback\(ctx\) \|\| ctx\?\.path === "\/sign-in\/social"/)
})
