# Password recovery (ACC-3, M02)

A person who forgot their password asks for a reset email on the sign-in screen
and finishes the reset in the app. No backend or contract change.

## Screens

| Route              | Screen                 | Reached from                                      |
| ------------------ | ---------------------- | ------------------------------------------------- |
| `/forgot-password` | `ForgotPasswordScreen` | "Forgot password?" on sign-in; "Request a new link" |
| `/reset-password`  | `ResetPasswordScreen`  | The emailed link only                             |

Both stay open in any session state (`appRedirect`): signed out, signed in, or
while the launch's session check is still unanswered, so a link that starts the
app is not lost. Neither is ever remembered as a return destination.

## Server calls

Both are anonymous oRPC routes (`PasswordRecoveryRepository`). The generic
Better Auth reset routes are disabled.

| Call | Body | The app shows |
| ---- | ---- | ------------- |
| `POST /users/forgot-password/request` | `{email}` | The same sentence for every address: "If this address is registered, a password reset link will be sent." |
| `POST /users/forgot-password/reset` | `{email, token, newPassword}` | Success, or one of the states below |

- 400 `Invalid or expired reset link`: expired (15 minutes), already used, or
  not this account's. The app says so and offers "Request a new link". The
  server sends no error code, so this message is how the case is told apart; if
  it ever changes, its words are still shown, without the button.
- Other 400 (policy, breach, history): the server's words. The token is not
  used up.
- 429 (request only): how long to wait, from `Retry-After`. The server allows 3
  requests an hour per address.
- 503: the password check is down; nothing changed.
- Sent with no answer (timeout, 5xx): the app says the password may already
  have changed. It never resends on its own.

After a reset the server ends the account's sessions. A signed-in phone checks
its session before leaving the screen.

## App links

`lib/core/navigation/app_links.dart` is the allowlist. A link opens a screen
only when it is `https`, on the default port, with no user part, its host is in
`APP_LINK_HOSTS` and its path is exactly `/reset-password`. Anything else is
ignored: a running app stays where it is, a launch starts as usual. Only
`email` and `token` are passed on. The email is shown, never trusted; the
server decides from the token (RF-6). DLV-4 adds its routes to the same list.

```bash
flutter build apk --release \
  --dart-define=API_BASE_URL=https://qcas-be.quanbyit.com/api \
  --dart-define=APP_LINK_HOSTS=qcas.quanbyit.com
```

- Up to 3 hosts, comma-separated. Empty (the default) accepts no link.
- **Android:** `android/app/build.gradle.kts` puts the same hosts in the
  `autoVerify` intent filter.
- **iOS:** entitlements cannot read a dart-define. The hosts are listed in
  `ios/Runner/Runner.entitlements` (Release and Profile only, so a Debug build
  on a free signing team still builds). The Apple App ID needs the Associated
  Domains capability.

**Verification needs two files on each web host, which are not there yet:**
`/.well-known/assetlinks.json` and `/.well-known/apple-app-site-association`.
Until then the emailed link opens the web page, as it does today. The same
happens when the app is not installed.

### Test a link without the web files

Build with `APP_LINK_HOSTS`, then name the package so Android does not ask the
browser:

```bash
adb shell "am start -a android.intent.action.VIEW \
  -d 'https://qcas.quanbyit.com/reset-password?email=a%40b.test&token=<token>' \
  com.quanby.einvoicing.dev"
```

The inner quotes keep `&` from the device shell.

## Secrets (P14)

The token and new password are never stored or logged. Go_router diagnostics
are off and the PostHog plugin keeps deep-link capture off. Android's own
system log records the intent it delivers; the app cannot change that.

Tests: `test/password_recovery_test.dart`.
