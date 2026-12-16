import { installGoogleMobileSignIn } from "@repo/auth/google-mobile-sign-in"

/**
 * ACC-8: with GOOGLE_MOBILE_CLIENT_IDS set, the mobile app may sign in with a
 * Google ID token, under the same rules as web Google sign-in (and only while
 * that is on). Imported in main.ts before anything calls getAuth(). Unset
 * (default) installs nothing, and ID-token sign-in stays off exactly as before.
 */
installGoogleMobileSignIn(process.env)
