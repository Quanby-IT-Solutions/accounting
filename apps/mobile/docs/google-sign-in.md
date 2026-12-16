# Google sign-in (ACC-8)

The app signs in with Google through Google's native SDK (`google_sign_in`).
The phone gets a Google ID token and posts it once to the backend:

```
POST /api/v1/auth/sign-in/social
{ "provider": "google", "idToken": { "token": "<Google ID token>" } }
```

Better Auth answers like a password sign-in (`{ token, user }` and the
session cookie), so the rest is the password path: the cookie goes into the
Keychain or Keystore jar, then the required password change and the
workspace.

The backend applies the web's Google rules, nothing more:

- An account already linked to that Google identity signs in. An email
  that Google reports verified also signs in to the existing account with that
  address, under the web's rules (`packages/auth/src/google-account-linking.ts`):
  suspended, locked and two-factor accounts are refused, and an unverified
  public sign-up loses its old password and sessions first.
- Where the web allows Google sign-up, a new user with a verified Google email
  becomes a restricted applicant and starts onboarding.
- An account with two-factor is refused (`PASSWORD_SIGN_IN_REQUIRED`): it signs
  in with email, password and code.
- Suspended or locked accounts are refused.
- A successful sign-in writes `successful_login` and the "Signed in with Google"
  session audit.
- Google sign-in is off on premise and unless `GOOGLE_OAUTH_ENABLED=true`.

The token must be signed by Google and issued to one of the app's client IDs.
A token issued to the web client or to another app is refused.

## What the owner provides

All values are OAuth **client IDs**, which are public identifiers. The app
never gets a client secret.

| Value | Where it goes | Used for |
| --- | --- | --- |
| Web client ID (existing `GOOGLE_CLIENT_ID`) | backend `GOOGLE_CLIENT_ID` (already set), app `--dart-define=GOOGLE_SERVER_CLIENT_ID` | The ID token's audience. Required on Android. |
| Android client ID, release | backend `GOOGLE_MOBILE_CLIENT_IDS` | Lets the backend accept tokens from the Play build |
| Android client ID, debug/dev (`com.quanby.einvoicing.dev`) | backend `GOOGLE_MOBILE_CLIENT_IDS` (dev and staging backends only) | Tokens from debug builds |
| iOS client ID | backend `GOOGLE_MOBILE_CLIENT_IDS`, app `--dart-define=GOOGLE_IOS_CLIENT_ID` | iOS sign-in |
| iOS reversed client ID (`com.googleusercontent.apps.<id>`) | `apps/mobile/ios/Flutter/GoogleSignIn.xcconfig` (not committed) | iOS returns to the app after Google's sheet |

The backend also needs `GOOGLE_OAUTH_ENABLED=true`, `GOOGLE_CLIENT_SECRET` and
an HTTPS `FRONTEND_URL` (the web's Google setup). Mobile sign-in never works
without the web's Google sign-in.

## Google Cloud console

Use the same Google Cloud project as the web's OAuth client, so the OAuth
consent screen (app name, support email, privacy policy) is shared.

1. **Web client** (exists for the web). Nothing changes. Its client ID is the
   app's `GOOGLE_SERVER_CLIENT_ID`.
2. **Android client**: *APIs & Services → Credentials → Create credentials →
   OAuth client ID → Android*.
   - Package name: `com.quanby.einvoicing`.
   - SHA-1 certificate fingerprint of the key that signs the build users install.
     For Play App Signing, take the **app signing key** SHA-1 from Play Console
     (*Test and release → App integrity*). The upload key's SHA-1 is not
     enough.
   - Debug builds use the package `com.quanby.einvoicing.dev` and the debug
     keystore. Create a second Android client with that package and the debug
     SHA-1 (`keytool -list -v -keystore ~/.android/debug.keystore -alias
     androiddebugkey -storepass android`). List it only on dev and staging
     backends.
   - No `google-services.json` is used or committed (`scripts/check-apk-assets.sh`
     refuses it).
3. **iOS client**: *Create credentials → OAuth client ID → iOS*.
   - Bundle ID: the Runner's `PRODUCT_BUNDLE_IDENTIFIER` for the build.
   - Note the client ID and its **iOS URL scheme** (the reversed client ID).

## Backend

```bash
# apps/backend/.env (or the deployment's secret store)
GOOGLE_OAUTH_ENABLED=true
GOOGLE_CLIENT_ID=<web client id>.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=<web client secret>
GOOGLE_MOBILE_CLIENT_IDS=<android client id>.apps.googleusercontent.com,<ios client id>.apps.googleusercontent.com
```

Unset or blank `GOOGLE_MOBILE_CLIENT_IDS` keeps today's behaviour: ID-token
sign-in stays off and the app's request is refused with 404. A value that is
not a Google client ID stops the backend at start-up.

The app sends its API host as `Origin`. It must already be in `CORS_ORIGINS`
and `BETTER_AUTH_TRUSTED_ORIGINS` for the password sign-in; nothing else is
needed for Google.

## Android build

```bash
flutter build apk --release --obfuscate --split-debug-info=build/symbols \
  --dart-define=API_BASE_URL=https://<api host>/api \
  --dart-define=GOOGLE_SERVER_CLIENT_ID=<web client id>.apps.googleusercontent.com
```

Nothing changes in `android/`: `google_sign_in_android` uses Credential Manager
(minimum SDK 24; the app's is 28) and needs no manifest entry.

## iOS build

1. Create `apps/mobile/ios/Flutter/GoogleSignIn.xcconfig` (git-ignored):

   ```
   GOOGLE_IOS_REVERSED_CLIENT_ID = com.googleusercontent.apps.<ios client id prefix>
   ```

   `Debug.xcconfig` and `Release.xcconfig` include it after a placeholder, and
   `Info.plist` uses it as the `CFBundleURLSchemes` entry. Without the file the
   placeholder scheme is used, and the button is hidden because
   `GOOGLE_IOS_CLIENT_ID` is not defined either. In CI, write the file from a
   pipeline variable before `flutter build ipa`.

2. Build with both client IDs:

   ```bash
   flutter build ipa --release --obfuscate --split-debug-info=build/symbols \
     --dart-define=API_BASE_URL=https://<api host>/api \
     --dart-define=GOOGLE_SERVER_CLIENT_ID=<web client id>.apps.googleusercontent.com \
     --dart-define=GOOGLE_IOS_CLIENT_ID=<ios client id>.apps.googleusercontent.com
   ```

The privacy manifest needs no new data type: the ID token carries the email,
name, photo URL and Google account ID, which are already declared.
`google_sign_in_ios` ships its own manifest (no collection, no tracking).

## What the user sees

| Case | App |
| --- | --- |
| Not configured in this build | No Google button |
| Closes Google's sheet | Nothing |
| Signed in | Same as a password sign-in |
| Two-factor account | "This account uses two-factor authentication. Sign in with your email and password, then enter the code." |
| Not linked, sign-up closed, unverified, suspended | One sentence that doesn't say which |
| Server has mobile Google sign-in off (404) | "Google sign-in is not available here…" |
| No answer or 5xx | Try again; never "wrong account" |

The ID token is sent once and is never stored, cached or logged. After each
attempt the app signs out of the Google SDK, so the next tap asks which
account again (the web's `prompt: select_account`). A Google session follows
the server's normal 30-day renewal; "Keep me signed in" applies to the
password sign-in only, as on the web.
