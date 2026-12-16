import { verifyGoogleIdToken } from "better-auth/social-providers"

/**
 * ACC-8: Google sign-in from the mobile app with a Google ID token.
 *
 * The web signs in with Google through the redirect flow (`/sign-in/social`
 * → `/callback/google`), and `config.ts` turns Better Auth's ID-token sign-in
 * off. The mobile app uses Google's native SDK instead: it gets an ID token on
 * the phone and posts it to `/sign-in/social` as `{ provider: "google",
 * idToken: { token } }`.
 *
 * When `GOOGLE_MOBILE_CLIENT_IDS` lists the app's Android and iOS OAuth client
 * IDs, the backend installs the hook below before its first `getAuth()`. Only
 * then, and only when web Google sign-in is itself on (cloud deployment,
 * `GOOGLE_OAUTH_ENABLED=true`, client ID and secret, a valid `FRONTEND_URL`),
 * `config.ts`:
 *
 * - turns ID-token sign-in on for Google, verified by `verifyIdToken` below:
 *   Google's signature, issuer and expiry, an audience that is the web (server)
 *   client ID or a listed mobile client ID, and a token issued to one of the
 *   listed mobile clients (`azp` or `aud`). A token issued to any other client,
 *   the web client included, is refused;
 * - treats an ID-token sign-in exactly like the web callback: the same
 *   applicant sign-up rule (verified email only, restricted applicant), the same
 *   guarded linking to an existing account with that verified email
 *   (`google-account-linking.ts`), the same two-factor refusal, and the same
 *   `successful_login` event and "Signed in with Google" session audit.
 *
 * Unset (default, the CLI, every test): nothing is installed and Better Auth
 * behaves exactly as before. `config.ts` reads the hook from `globalThis`
 * because tests load that file with a fixed import list.
 */

/** Read by `config.ts` from `globalThis`. */
export const GOOGLE_MOBILE_SIGN_IN_HOOK = Symbol.for("quanby.auth.google-mobile-sign-in")

const GOOGLE_CLIENT_ID_PATTERN = /^[A-Za-z0-9-]+\.apps\.googleusercontent\.com$/

type GoogleIdTokenVerifier = (options: {
	token: string
	audience: string | string[]
	nonce?: string
}) => Promise<Record<string, unknown> | null>

export interface GoogleMobileSignInHook {
	/** Extra Google provider options that turn ID-token sign-in on for the mobile clients only. */
	providerOptions(webClientId: string): {
		disableIdTokenSignIn: false
		verifyIdToken: (token: string, nonce?: string) => Promise<boolean>
	}
	/** True for a Google ID-token request to `/sign-in/social`. */
	isSignIn(ctx: unknown): boolean
}

/**
 * Parses `GOOGLE_MOBILE_CLIENT_IDS`: a comma-separated list of OAuth client IDs.
 * Blank or unset gives an empty list (off). Throws on an entry that is not a
 * Google OAuth client ID, so a typo stops the backend instead of silently
 * turning mobile sign-in off.
 */
export function parseGoogleMobileClientIds(raw: string | undefined): string[] {
	const ids = (raw ?? "")
		.split(",")
		.map(value => value.trim())
		.filter(Boolean)
	for (const id of ids) {
		if (!GOOGLE_CLIENT_ID_PATTERN.test(id))
			throw new Error(
				"GOOGLE_MOBILE_CLIENT_IDS must list Google OAuth client IDs (…apps.googleusercontent.com)"
			)
	}
	return [...new Set(ids)]
}

/** True when a verified token was issued to one of the mobile clients. */
export function isIssuedToMobileClient(
	claims: Record<string, unknown>,
	mobileClientIds: readonly string[]
): boolean {
	const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
	if (typeof claims.azp === "string") return mobileClientIds.includes(claims.azp)
	return audiences.some(value => typeof value === "string" && mobileClientIds.includes(value))
}

/** True for `POST /sign-in/social` with `{ provider: "google", idToken: { token } }`. */
export function isGoogleIdTokenSignIn(ctx: unknown): boolean {
	if (!ctx || typeof ctx !== "object") return false
	const { path, body } = ctx as { path?: unknown; body?: unknown }
	if (path !== "/sign-in/social" || !body || typeof body !== "object") return false
	const { provider, idToken } = body as { provider?: unknown; idToken?: unknown }
	return (
		provider === "google" &&
		!!idToken &&
		typeof idToken === "object" &&
		typeof (idToken as { token?: unknown }).token === "string"
	)
}

export function createGoogleMobileSignIn(
	mobileClientIds: readonly string[],
	verify: GoogleIdTokenVerifier = verifyGoogleIdToken as GoogleIdTokenVerifier
): GoogleMobileSignInHook {
	const mobile = [...mobileClientIds]
	return {
		providerOptions(webClientId) {
			const audience = [...new Set([webClientId.trim(), ...mobile].filter(Boolean))]
			return {
				disableIdTokenSignIn: false,
				verifyIdToken: async (token, nonce) => {
					if (mobile.length === 0) return false
					try {
						const claims = await verify({ token, audience, nonce })
						return !!claims && isIssuedToMobileClient(claims, mobile)
					} catch {
						return false
					}
				},
			}
		},
		isSignIn: isGoogleIdTokenSignIn,
	}
}

/**
 * Installs the hook when `GOOGLE_MOBILE_CLIENT_IDS` lists at least one client
 * ID. The backend calls this before anything calls `getAuth()`. Returns whether
 * it installed; unset or blank installs nothing (today).
 */
export function installGoogleMobileSignIn(env: Record<string, string | undefined>): boolean {
	const ids = parseGoogleMobileClientIds(env.GOOGLE_MOBILE_CLIENT_IDS)
	if (ids.length === 0) return false
	;(globalThis as Record<symbol, unknown>)[GOOGLE_MOBILE_SIGN_IN_HOOK] =
		createGoogleMobileSignIn(ids)
	return true
}
