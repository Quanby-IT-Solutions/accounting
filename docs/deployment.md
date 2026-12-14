# deployment.md — Store release tickets for invoices.ph (Google Play + App Store)

Repository: `Quanby-IT-Solutions/accounting`, branch `mobile-app` (audited at `547b1bf`, 14 Dec 2026).
App: Flutter, `apps/mobile/`. Store name **invoices.ph**. Current ID `com.quanby.einvoicing`. Version `1.0.0+1`.

These tickets use the same format as `docs/mobile/TICKETS.md`. They sit between REL-5 and **REL-6 (Submit to the App Store and Google Play)**: REL-6 cannot start until every ticket below marked **blocks REL-6** is done.

The binding rules still apply: `AGENTS.md`, `.ruler/mobile-rules.md`, `project-rules.md` (shared database: no schema change, no migration), the P-rules, and the owner's ticket defaults in `mobile-rules.md`.

---

## 1. Epic map

Epic `mobile-store` (prefix `STR`) plus the missing backend half of ACC-5.

| ID | Title | Area | Size | Blocks REL-6 | Who |
|---|---|---|---|---|---|
| STR-1 | Confirm the store identity and release configuration | Decision (+ code only if the ID changes) | S | Yes | Product owner + tech lead |
| ACC-5B | Build the account-deletion endpoint (backend half of ACC-5) | `packages/contracts`, `apps/backend` | M | **Yes (hard blocker)** | Backend dev |
| STR-2 | Publish the account-deletion web page for Google Play | Outside this repo (quanbyit.com), or `apps/web` | S | Yes | Product + web |
| STR-3 | Link the privacy policy and terms inside the app | `apps/mobile` | S | Yes | Mobile dev |
| STR-4 | Set iOS export compliance and device family | `apps/mobile/ios` | XS | Yes | Mobile dev |
| STR-5 | Prove 16 KB page-size support on Android | `apps/mobile/tool`, `.github/workflows/mobile.yml` | S–M | Yes | Mobile dev |
| STR-6 | Add fastlane for Android and iOS | `apps/mobile` | M | Yes | Mobile dev / DevOps |
| STR-7 | Add the store listing text | `apps/mobile/*/fastlane/metadata` | S | Yes | Product + mobile dev |
| STR-8 | Android release workflow (Play internal testing) | `.github/workflows` | M | Yes | DevOps |
| STR-9 | iOS release workflow (TestFlight) | `.github/workflows` | M | Yes | DevOps |
| STR-10 | Android promotion workflow (manual, reviewed) | `.github/workflows` | S | No | DevOps |
| STR-11 | Release runbook, ignore rules and docs | `apps/mobile`, `.ruler` | S | Yes | Mobile dev |
| STR-12 | Store accounts, credentials and GitHub secrets | Consoles + GitHub settings (no code) | M | Yes | Account owner + release manager |
| STR-13 | Turn on verified app links | Web deployment env (no code) | XS | No | Release manager |
| STR-14 | First internal release on both stores | Consoles (no code) | S | Yes | Release manager + QA |

Sizes: XS < ½ day, S ≈ 1 day, M ≈ 2–3 days.

## 2. Build order

```
STR-1 (decisions) ──┬─► STR-4, STR-3, STR-7
                    └─► ACC-5B ─► STR-2
STR-5 ──► STR-6 ──► STR-8 ──► STR-10
                └─► STR-9
STR-11 (with STR-6..STR-10)
STR-12 (accounts, keys) ─► STR-14 (first internal release) ─► STR-13 (app links) ─► REL-6
```

Start ACC-5B and STR-12 first. ACC-5B is the longest coding item, and STR-12 waits on the D-U-N-S number. Everything else can be built and merged before the store accounts exist: the workflows simply cannot upload until STR-12 is done.

## 3. Decisions needed before coding (STR-1)

| # | Decision | Options | Recommendation |
|---|---|---|---|
| D-1 | Application ID / bundle ID (permanent after the first upload) | Keep `com.quanby.einvoicing` · or Quanby's convention `com.quanbyit.<product>` (e.g. `com.quanbyit.invoicesph`) | Decide once. Keeping it costs nothing: the repo, tests, docs and REL-6 already use it. Switching costs one small PR (STR-1 "If the ID changes"). |
| D-2 | Store name, price, category | "invoices.ph", free, category Business (Play) / Business or Finance (Apple) | invoices.ph, free, Business |
| D-3 | iPad | Keep iPhone + iPad (needs 13" iPad screenshots, iPad review) · iPhone only | iPhone only for the first release, unless iPad is a sales requirement |
| D-4 | Deleting the sole administrator | ACC-5 refuses the last active administrator. A self-registered user (ACC-4) becomes `super_administrator` of their own company and may be its only user, so they could **never** delete their account, and Apple Guideline 5.1.1(v) would fail. | Refuse only when the company has **other active users** (tell them to hand over administration first). Allow when the requester is the company's only active user. This changes ACC-5's criterion, so the owner must approve it. |
| D-5 | Personal data on deletion | ACC-5: suspend the login, keep everything · or also clear optional profile data (phone, address, nationality, birthdate, gender, profile photo, signature) that BIR retention does not need | Clear the optional profile data too, and state the BIR retention in the privacy policy. Both stores accept retention that is legally required, but expect the rest to be deleted. |
| D-6 | Telemetry in store builds | Sentry / PostHog on · off | Off for the first release unless clients have agreed (PRD D3) |
| D-7 | Production values | `API_BASE_URL` (is it `https://qcas-be.quanbyit.com/api`?), `APP_LINK_HOSTS` (`qcas.quanbyit.com,qaccounting.quanbyit.com`?), privacy policy URL (`https://quanbyit.com/privacy-policy` — does it cover invoices.ph?), terms URL, support URL and email (`software@quanbyit.com`?) | Confirm each |
| D-8 | Encryption | The app uses only HTTPS and OS-provided encryption, plus SQLCipher to encrypt its local database | Confirm, so `ITSAppUsesNonExemptEncryption = NO` is correct (STR-4) |
| D-9 | Seller and copyright name | The name exactly as on the SEC certificate ("Quanby Solutions, Inc." or without the comma) | Check against the SEC certificate |

---

## 4. Tickets

## Epic: mobile-store

**Title:** [STR-1] Confirm the store identity and release configuration

**Epic:** `mobile-store`

**Problem / context:**
The store ID cannot change after the first upload. Several release values are still unconfirmed, and two product rules (D-4, D-5) decide how ACC-5B behaves. The rest of the epic needs these answers.

**User story:**
As the product owner, I want the app's permanent identity and release settings decided and written down so that the team builds the pipeline once and never has to change a published ID.

**Acceptance criteria:**
- *Given* section 3, *when* the owner answers D-1 to D-9, *then* each answer is recorded in the "Store identity" table in `apps/mobile/DEPLOYMENT.md` (STR-11), with the date and who decided.
- *Given* D-1 keeps `com.quanby.einvoicing`, *when* the ticket closes, *then* no code changes.
- *Given* D-1 changes the ID, *when* the change is made, *then* every reference listed below uses the new ID in one PR, `flutter test` passes, and the debug ID is `<new id>.dev`.

**If the ID changes (files):**
- `apps/mobile/android/app/build.gradle.kts`: `applicationId`. Leave `namespace` and the Kotlin package `com.quanby.einvoicing.dev` (`MainActivity.kt`) as they are: they are not user-visible.
- `apps/mobile/ios/Runner.xcodeproj/project.pbxproj`: `PRODUCT_BUNDLE_IDENTIFIER` for Runner Debug (`.dev`), Release and Profile, and the three RunnerTests entries.
- `apps/mobile/lib/core/app_info/app_update_gate.dart`: the Google Play URL.
- `apps/mobile/test/app_update_gate_test.dart`, `apps/mobile/test/privacy_manifest_test.dart`: these assert the ID. Changing an existing test needs the owner's approval (mobile-rules "Still ask the owner"). Record it in the PR.
- Docs: `.ruler/skills/mobile-store-release/SKILL.md`, `apps/mobile/README.md`, `apps/mobile/docs/api.md`, `apps/mobile/docs/password-recovery.md`, `docs/DOMAIN-MODEL.md`, `docs/PRD.md`, `docs/mobile/TICKETS.md` (REL-6), `apps/web/.env.example`. Leave `docs/verification/**` as history.
- `apps/web/features/app-links/lib/well-known.test.ts` is an existing test. Leave it unless it hard-codes the value the web serves; ask the owner first.

**Out of scope:**
- Creating the apps in the consoles (STR-12).

**Technical notes:**
- `git grep -n "com\.quanby\.einvoicing"` lists every reference.

**Definition of done:**
Decisions recorded · code + tests committed and pushed to `mobile-app` (only if the ID changes) · PR reviewed.

**Dependencies:**
None.

---

**Title:** [ACC-5B] Build the account-deletion endpoint (backend half of ACC-5)

**Epic:** `mobile-access` · **Also touches:** `mobile-store`

**Problem / context:**
ACC-5 shipped the phone side only. `apps/mobile/docs/account-deletion.md` says: "The endpoint does not exist yet". The app calls `POST /api/v1/account-deletion-requests` and the server answers 404, so the app says the feature is unavailable. Because the app offers registration (ACC-4), Apple (Guideline 5.1.1(v)) and Google Play both require a working in-app deletion path. **The stores will reject the app without this endpoint.**

**User story:**
As a signed-in user, I want my deletion request to close my login on the server so that I can leave the service, while the invoice records BIR requires are kept.

**Acceptance criteria:**
- *Given* a signed-in user with the `/account` page grant, *when* they send `POST /api/v1/account-deletion-requests` with `{ "email", "password" }` where the email matches their own account and the password is their current one, *then* the server answers **200** with exactly `{ "status": "requested" }`, and in one transaction:
  - sets `users.is_suspended = true` and `updated_at = now()`;
  - deletes every row in `sessions` for that user;
  - inserts one `security_events` row with `event_type = 'account_deletion_requested'`, the request IP, and `details` `{ action: "deletion_requested", source: "self_service", companyId }` (no email, no name: P14);
  - if D-5 is approved, sets `phone_number`, `address`, `nationality`, `birthdate`, `gender`, `image` to `NULL` and clears the stored profile photo and signature. Identity fields kept for BIR (`name`, `email`, `fullname`, the company and branch links) are unchanged.
- *Given* the transaction commits, *when* the response is sent, *then* the company's other active administrators get one email through the existing SMTP (`apps/backend/src/modules/v1/users/email.service.ts`). A failed email is logged without the address and does not fail the request.
- *Given* the email does not match the session user (trimmed, compared case-insensitively), or the password is wrong, *when* the request is sent, *then* the server answers **403**, changes nothing, and writes the page-denial audit row (`@AuditPageDenial`).
- *Given* a user without the `/account` grant, *when* the request is sent, *then* the server answers 403 (audited) and changes nothing.
- *Given* no session, *when* the request is sent, *then* the server answers 401.
- *Given* the requester is an active administrator of a company that **has other active users** and no other active administrator, *when* the request is sent, *then* the server answers **409** with a plain message ("Make another user an administrator before closing your account."), reusing `assertAnotherCompanyAdministrator` (`users.service.ts`). *Given* the requester is the company's only active user, *then* the request succeeds. (This second branch needs D-4 approval; without it, keep ACC-5's rule and record the store risk in the PR.)
- *Given* more than 5 requests from one user in 15 minutes, *when* another arrives, *then* the server answers **429** (reuse `consumeResetBudget`).
- *Given* a malformed body, *when* it arrives, *then* the server answers 400 and changes nothing.
- *Given* the phone app on this backend, *when* a user requests deletion, *then* the ACC-5 screen shows "request received" and returns to sign-in, and signing in again fails the same way any suspended account does.
- *Given* the web app, *when* the SYNC-2 default-mode diff runs, *then* it shows no change.

**In scope:**
- Contract first: `packages/contracts/src/modules/v1/account-deletion/account-deletion.schema.ts` (input `{ email: z.string().email(), password: z.string().min(1) }`, output `{ status: z.literal("requested") }`) and `account-deletion.contract.ts` (`oc.route({ method: "POST", path: "/account-deletion-requests", tags: ["Account"] })`). Register it in `contracts.ts`, and in `apps/backend/src/config/api-versions.config.ts` so it is active.
- Add `"account_deletion_requested"` to `SECURITY_EVENT_TYPES` in `packages/contracts/src/modules/v1/security-events/security-events.schema.ts` (additive; `event_type` is a `text` column, so no database change). If the security reports must list it, add one case in `security-events.service.ts`.
- `apps/backend/src/modules/v1/account-deletion/account-deletion.module.ts`, `.controller.ts` (`@Implement`, `@RequireAnyPage("/account")`, `@AuditPageDenial({ module: "account", entityName: "Account deletion request" })`) and `.service.ts`. Add the module to `v1.module.ts`.
- Password check: the same `authContext.password.verify({ hash, password })` that `users.service.ts` already uses (around lines 573 and 591), against the credential row in `accounts`.
- Email: a new `sendAccountDeletionRequestedEmail` in `apps/backend/src/modules/v1/users/email/`, following the existing templates.
- Tests:
  - `account-deletion.service.spec.ts`: success, wrong email, wrong password, last-admin 409, only-user success, rate limit, email failure does not roll back.
  - `apps/backend/test/account-deletion.e2e-spec.ts` on the harness database (never the configured one): status codes, the `users`, `sessions` and `security_events` rows, and that nothing changes on refusal.
- Docs:
  - `apps/mobile/docs/account-deletion.md`: remove "The endpoint does not exist yet".
  - `.ruler/backend-rules.md`: add the `@AuditPageDenial` user to the list, then run `pnpm dlx @intellectronica/ruler apply`.
  - `docs/DOMAIN-MODEL.md`: the endpoint, and the new event type.
  - `apps/mobile/docs/write-operations.md`: the row stays "no Idempotency-Key, never resent".

**Out of scope:**
- Hard deletion of users, companies or invoices (never: BIR retention). Reactivation (administrators do this in SET-9). Any web UI (STR-2 option B is a separate ticket). Any schema change.

**Technical notes:**
- Shared database: this writes existing columns only. No migration, no `schema.ts` change, no `db:*` command against `invoicing`.
- `users.is_suspended` is the flag SET-9 deactivation already uses, so sign-in refusal, sessions and reports behave as they do for a deactivated user.
- Response codes must match the table in `apps/mobile/docs/account-deletion.md`, because the app already maps them.
- Load the `nestjs-framework`, `orpc-contracts`, `better-auth`, `security-hardening`, `test-driven-development` and `verification-before-completion` skills (agent-skill-utilization rule).
- Checks: `pnpm lint && pnpm typecheck`, `pnpm --filter @repo/contracts build`, `pnpm --filter @repo/backend test`, `bash scripts/ci-unit-tests.sh`, and the new e2e spec on the harness.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · audit/permission checks verified · docs updated · owner decisions D-4 and D-5 recorded in the PR.

**Dependencies:**
ACC-4, ACC-5, STR-1 (D-4, D-5).

---

**Title:** [STR-2] Publish the account-deletion web page for Google Play

**Epic:** `mobile-store`

**Problem / context:**
Google Play's Data safety form asks for a **web link** where users can request account deletion without the app. ACC-5 keeps `apps/web` unchanged (SYNC-2), so the simplest compliant option is a page outside this repo.

**User story:**
As a user who no longer has the app installed, I want a web page that tells me how to delete my invoices.ph account so that I can close it anyway.

**Acceptance criteria:**
- *Given* a public URL (e.g. `https://quanbyit.com/invoices-ph/delete-account`), *when* opened signed out, *then* it names the app (invoices.ph) and the developer exactly as on the store listing, explains the in-app path (More → Account → Delete my account), gives a way to request deletion without the app (an email to the support address, answered by an administrator who deactivates the account through SET-9 user management), and says which data is kept and why (BIR record retention) and what is removed (D-5).
- *Given* the URL, *when* STR-12 fills in Play's Data safety form, *then* it is entered as the "delete account URL", and the same text is in the privacy policy.
- *Given* an emailed request, *when* support handles it, *then* the steps are written down (who checks the requester's identity, how the account is deactivated, the reply time).

**In scope:**
- Option A (recommended): a page on quanbyit.com plus the support procedure. No repo change.
- Option B (only if product signs off on a web change): a public page in `apps/web/app/(site)/(public)/account-deletion/page.tsx` with the same content, plus a signed-in form at `/account/delete` that calls ACC-5B's endpoint. This changes web behaviour, so it needs the owner's approval and its own ticket.

**Out of scope:**
- Any change to `apps/web` under option A.

**Technical notes:**
- Apple does not need this page, but linking it from the privacy policy helps App Review.

**Definition of done:**
Page live · URL recorded in `apps/mobile/DEPLOYMENT.md` · support procedure written.

**Dependencies:**
ACC-5B (the in-app path must work), STR-1 (D-5).

---

**Title:** [STR-3] Link the privacy policy and terms inside the app

**Epic:** `mobile-store`

**Problem / context:**
Both stores expect the privacy policy to be reachable inside the app, not only on the listing (Apple 5.1.1(i); Google Play User Data policy). Nothing in `apps/mobile/lib` links to it today. Registration (ACC-4) also collects personal data with no notice beside it.

**User story:**
As a user, I want to open the privacy policy and terms from the app so that I know how my data is used before and after I sign up.

**Acceptance criteria:**
- *Given* the About screen (`lib/features/about/presentation/about_screen.dart`), *when* it opens, *then* it shows "Privacy policy" and "Terms of service" rows (`EntityRowTile` in a `GroupedListCard`, P5 look) that open the URLs in the system browser through `url_launcher` (`LaunchMode.externalApplication`).
- *Given* the registration screen, *when* it opens, *then* a line under the button reads "By creating an account you agree to the Terms of service and Privacy policy", and both parts are links (each at least 48×48 dp, with a semantics label).
- *Given* the sign-in screen, *when* it opens, *then* a "Privacy policy" link sits under the form.
- *Given* the URLs come from `PRIVACY_POLICY_URL` and `TERMS_URL` `--dart-define`s, *when* none is passed, *then* they default to `https://quanbyit.com/privacy-policy` and `https://quanbyit.com/terms-of-service`, and a release build with a non-`https://` value fails to start, like `API_BASE_URL`.
- *Given* the link can't be opened (no browser), *when* tapped, *then* a fixed message is shown ("Couldn't open the page."). The URL is never shown in an error.
- *Given* 360×640 at 200 % text size, in light and dark mode, *when* each changed screen is rendered, *then* nothing overflows (`test/uiux_p5_entry_account_test.dart` gets the new cases).

**In scope:**
- `lib/core/constants/legal_constants.dart` (the two defines, with the `https` check).
- The three screens.
- New tests: `test/legal_links_test.dart` (the launcher is mocked: the right URL and mode), plus new cases appended to `test/about_screen_test.dart` and the UIUX-P5 test (appending is approved by the ticket defaults).
- Add the About and registration routes to `integration_test/accessibility_sweep_test.dart` if they are not already there.
- `apps/mobile/README.md`: list the two defines.

**Out of scope:**
- Writing or hosting the policy text (product / legal). Showing the policy inside the app.

**Technical notes:**
- Before release, product confirms the policy covers invoices.ph: what is collected (see the table in `.ruler/skills/mobile-store-release/SKILL.md`), Sentry and PostHog when enabled, BIR retention, and the deletion path.
- No new dependency: `url_launcher` is already in `pubspec.yaml`.
- Checks: `dart format --set-exit-if-changed lib test`, `flutter analyze lib test`, `flutter test`.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass · docs updated.

**Dependencies:**
STR-1 (D-7 URLs).

---

**Title:** [STR-4] Set iOS export compliance and device family

**Epic:** `mobile-store`

**Problem / context:**
`ios/Runner/Info.plist` has no `ITSAppUsesNonExemptEncryption`, so App Store Connect asks the export compliance question on every build, and TestFlight builds sit in "Missing Compliance". `TARGETED_DEVICE_FAMILY = "1,2"` makes the app an iPad app too, which needs iPad screenshots and an iPad review.

**User story:**
As a release manager, I want each build's export compliance and device family set in the project so that uploads go straight to testing.

**Acceptance criteria:**
- *Given* D-8 is confirmed, *when* `Info.plist` is read, *then* it has `<key>ITSAppUsesNonExemptEncryption</key><false/>`.
- *Given* D-3 = iPhone only, *when* the project is read, *then* `TARGETED_DEVICE_FAMILY = 1` for the Runner target's Debug, Release and Profile configurations, and `UISupportedInterfaceOrientations~ipad` is removed from `Info.plist`. *Given* D-3 = keep iPad, *then* the family stays `"1,2"` and STR-12 adds 13" iPad screenshots.
- *Given* a new test `test/ios_release_settings_test.dart`, *when* it runs, *then* it parses `ios/Runner/Info.plist` and the `project.pbxproj` and fails if the encryption key is missing or not `false`, or if the device family differs from D-3.
- *Given* `plutil -lint ios/Runner/Info.plist` on a Mac, *when* run, *then* it passes.

**In scope:**
- `ios/Runner/Info.plist`, `ios/Runner.xcodeproj/project.pbxproj` (device family only), the new test.

**Out of scope:**
- Signing settings. fastlane sets manual signing on the CI copy only (STR-6). No pbxproj signing change is committed.

**Technical notes:**
- SQLCipher is encryption the app itself uses to protect data on the device. Apple treats that kind of use as exempt, but the owner confirms this as D-8. If unsure, read the export compliance page linked from App Store Connect before you set `false`.
- Don't touch `PrivacyInfo.xcprivacy`; `privacy_manifest_test.dart` guards it.

**Definition of done:**
Code + tests committed and pushed to `mobile-app` · acceptance criteria pass.

**Dependencies:**
STR-1 (D-3, D-8).

---

**Title:** [STR-5] Prove 16 KB page-size support on Android

**Epic:** `mobile-store` · **Also touches:** `ci-quality`

**Problem / context:**
Google Play requires apps targeting Android 15 or later to support 16 KB memory pages. This app targets API 36. The INV-2 verification record (`apps/mobile/docs/verification/inv-2.md`) shows the emulator's "16 KB page size" warning listing `libsentry`, `libsqlcipher`, `libflutter`, `libdartjni` and `libdatastore_shared_counter`. That was a debug install, so the release bundle is unproven. Nothing in CI checks it.

**User story:**
As a release manager, I want CI to fail when a native library is not 16 KB aligned so that Play never rejects an upload for it.

**Acceptance criteria:**
- *Given* `apps/mobile/tool/check_16kb_alignment.py` (below), *when* run on an `.aab` or `.apk`, *then* it prints each 64-bit library (`arm64-v8a`, `x86_64`) with its smallest `PT_LOAD` alignment, and exits 1 if any is below 16384.
- *Given* the `android-release` job in `.github/workflows/mobile.yml`, *when* it runs, *then* it also builds a release app bundle (same throwaway key, same placeholder `API_BASE_URL`) and runs the script on it. The existing steps stay unchanged.
- *Given* the first run, *when* a library fails, *then* the package that ships it is upgraded to a version built for 16 KB pages (candidates by library: `sentry_flutter`, `sqlcipher_flutter_libs`, the Flutter engine, `jni` via `jni_flutter` users, `shared_preferences_android` / AndroidX DataStore), `flutter test` still passes, and the job is green.
- *Given* no library can be fixed by an upgrade, *when* that happens, *then* the PR names the library, the package that ships it and the upstream issue, and STR-8 cannot ship until it is resolved.

**In scope:**
- The script, the CI steps, any package bumps in `pubspec.yaml` / `pubspec.lock`.

**Out of scope:**
- 32-bit ABIs (they only run on 4 KB devices).

**Technical notes:**
- Script (tested on sample 16 KB and 4 KB libraries: it passes the first and fails the second):

```python
#!/usr/bin/env python3
# apps/mobile/tool/check_16kb_alignment.py
"""Fail when a native library in an Android App Bundle or APK is not 16 KB aligned.

Google Play requires apps targeting Android 15+ to support 16 KB memory pages.
Every 64-bit .so (arm64-v8a, x86_64) must have each PT_LOAD segment aligned to
at least 16384 bytes. 32-bit ABIs are not checked (they run on 4 KB devices only).

Usage: python3 check_16kb_alignment.py path/to/app-release.aab [more.aab|.apk ...]
Exit 0 when every 64-bit library passes, 1 otherwise.
"""
import struct
import sys
import zipfile

PAGE = 16384
CHECKED_ABIS = ("arm64-v8a", "x86_64")
PT_LOAD = 1


def min_load_align(data: bytes):
    """Smallest p_align over PT_LOAD segments of a 64-bit ELF, or None if not ELF64."""
    if len(data) < 64 or data[:4] != b"\x7fELF" or data[4] != 2:
        return None
    endian = "<" if data[5] == 1 else ">"
    e_phoff = struct.unpack_from(endian + "Q", data, 0x20)[0]
    e_phentsize, e_phnum = struct.unpack_from(endian + "HH", data, 0x36)
    aligns = []
    for i in range(e_phnum):
        off = e_phoff + i * e_phentsize
        p_type = struct.unpack_from(endian + "I", data, off)[0]
        if p_type == PT_LOAD:
            aligns.append(struct.unpack_from(endian + "Q", data, off + 0x30)[0])
    return min(aligns) if aligns else None


def check(path: str) -> list:
    failures = []
    with zipfile.ZipFile(path) as archive:
        for name in archive.namelist():
            parts = name.split("/")
            if not name.endswith(".so") or not any(abi in parts for abi in CHECKED_ABIS):
                continue
            align = min_load_align(archive.read(name))
            status = "OK" if align is not None and align >= PAGE else "FAIL"
            print(f"{status:4}  align={align}  {name}")
            if status == "FAIL":
                failures.append(name)
    return failures


def main(paths) -> int:
    if not paths:
        print(__doc__)
        return 2
    failures = [f for p in paths for f in check(p)]
    if failures:
        print(f"\n{len(failures)} native librar{'y is' if len(failures) == 1 else 'ies are'} "
              "not 16 KB aligned. Upgrade the package that ships each one.")
        return 1
    print("\nAll 64-bit native libraries are 16 KB aligned.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
```

- Steps to append to the `android-release` job in `mobile.yml`, after "Cleartext denied and not debuggable":

```yaml
      # STR-5: Play requires 16 KB page support for apps targeting Android 15+.
      - name: Build release app bundle
        run: >
          flutter build appbundle --release
          --obfuscate --split-debug-info=build/debug-info
          --dart-define=API_BASE_URL=https://api.invalid/api

      - name: Native libraries are 16 KB aligned
        run: python3 -I tool/check_16kb_alignment.py build/app/outputs/bundle/release/app-release.aab
```

- Official reference: https://developer.android.com/guide/practices/page-sizes

**Definition of done:**
Code committed and pushed to `mobile-app` · `Mobile` workflow green including the new step · any bumped package listed in the PR.

**Dependencies:**
None.

---

**Title:** [STR-6] Add fastlane for Android and iOS

**Epic:** `mobile-store`

**Problem / context:**
There is no release automation (`.ruler/skills/mobile-store-release/SKILL.md`: "Releases are manual"). Quanby's standard is fastlane: `supply` for Play, `match` + `gym` + `pilot` for Apple, with an App Store Connect API key and no Apple ID password in CI.

**User story:**
As a release manager, I want one scripted way to build and upload each platform so that every release is repeatable and the same locally and in CI.

**Acceptance criteria:**
- *Given* `apps/mobile/Gemfile` and a committed `apps/mobile/Gemfile.lock`, *when* `bundle install` runs, *then* the same fastlane version installs everywhere. The lock includes the `x86_64-linux` and `arm64-darwin` platforms.
- *Given* the Android Fastfile, *when* `bundle exec fastlane android build_aab` runs with the signing variables set, *then* it builds `build/app/outputs/bundle/release/app-release.aab`: obfuscated, symbols split to `build/debug-info`, build number `VERSION_CODE_OFFSET + GITHUB_RUN_NUMBER`, and only the non-empty release `--dart-define`s. It refuses to build when `API_BASE_URL` is not `https://`.
- *Given* `fastlane android upload_internal`, *when* run, *then* it uploads that bundle to the **internal** track only, with `release_status` from `PLAY_RELEASE_STATUS` (default `draft`), the changelog from `metadata/android/en-US/changelogs/`, and no listing text, images or screenshots.
- *Given* `fastlane android metadata`, *when* run, *then* only the listing text uploads.
- *Given* `fastlane android promote`, *when* run, *then* the latest internal release is promoted to production at the `ROLLOUT` fraction (default `0.1`; `1.0` completes the rollout). It is only called from STR-10.
- *Given* the iOS Fastfile, *when* `bundle exec fastlane ios beta` runs in CI, *then* it uses the API key, runs `match` read-only, switches the CI copy of the Runner target to manual signing with the match profile, builds with Flutter (obfuscated, split symbols, same build-number rule and defines), archives, and uploads to **TestFlight** without submitting for review or to external testers.
- *Given* `fastlane ios metadata`, *when* run, *then* only listing text uploads (no binary, no screenshots, no submission).
- *Given* `fastlane ios certs`, *when* a release manager runs it on a Mac, *then* match creates or refreshes the App Store certificate and profile. CI never runs this lane.
- *Given* any lane, *when* it runs, *then* no secret value is printed.

**In scope:**
- `apps/mobile/Gemfile`, `apps/mobile/Gemfile.lock`
- `apps/mobile/android/fastlane/Appfile`, `Fastfile`
- `apps/mobile/ios/fastlane/Appfile`, `Fastfile`, `Matchfile`

**Out of scope:**
- Screenshots automation (snapshot/screengrab). Sentry dSYM upload (add later if Sentry is turned on, D-6).

**Technical notes:**
- `apps/mobile` is not a pnpm package; Ruby files there do not affect `pnpm`, turbo or Docker (`.dockerignore` already excludes `apps/mobile`).
- Fastlane path rule: Ruby and `sh` run inside the `fastlane/` folder; actions run from its parent (`android/` or `ios/`).
- Generate the lock once: `cd apps/mobile && bundle lock --add-platform x86_64-linux arm64-darwin && bundle install`. Commit `Gemfile.lock`.
- The existing Gradle signing (`android/app/build.gradle.kts`) already reads `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD` and refuses debug signing. **No Gradle change.**
- `update_code_signing_settings` edits the CI checkout only. Never commit the edited `project.pbxproj`.

```ruby
# apps/mobile/Gemfile
source "https://rubygems.org"

# Pinned through Gemfile.lock (STR-6). Update with `bundle update fastlane`.
gem "fastlane"
```

```ruby
# apps/mobile/android/fastlane/Appfile
package_name(ENV.fetch("APP_IDENTIFIER", "com.quanby.einvoicing"))
```

```ruby
# apps/mobile/android/fastlane/Fastfile
require "shellwords"

default_platform(:android)

# Release config comes only from --dart-define (mobile-rules.md "Configuration").
# Values are not secrets: anything compiled in can be read from the binary.
RELEASE_DEFINES = %w[
  API_BASE_URL APP_LINK_HOSTS APP_STORE_URL
  PRIVACY_POLICY_URL TERMS_URL
  SENTRY_DSN POSTHOG_TOKEN POSTHOG_HOST
].freeze

platform :android do
  # apps/mobile (lanes run inside apps/mobile/android/fastlane).
  def mobile_dir
    File.expand_path("../..")
  end

  def aab_path
    File.join(mobile_dir, "build/app/outputs/bundle/release/app-release.aab")
  end

  # Strictly increasing build number. Set VERSION_CODE_OFFSET above any code
  # already uploaded; GITHUB_RUN_NUMBER grows with every workflow run.
  def build_number
    Integer(ENV.fetch("VERSION_CODE_OFFSET", "0")) + Integer(ENV.fetch("GITHUB_RUN_NUMBER", "1"))
  end

  def dart_defines
    RELEASE_DEFINES.reject { |key| ENV[key].to_s.empty? }
                   .map { |key| "--dart-define=#{key}=#{ENV[key]}".shellescape }
                   .join(" ")
  end

  desc "Build the signed, obfuscated release app bundle"
  lane :build_aab do
    UI.user_error!("API_BASE_URL must start with https://") unless ENV.fetch("API_BASE_URL", "").start_with?("https://")
    sh("cd #{mobile_dir.shellescape} && flutter build appbundle --release " \
       "--obfuscate --split-debug-info=build/debug-info " \
       "--build-number=#{build_number} #{dart_defines}")
    UI.success("Built #{aab_path} (build #{build_number})")
  end

  desc "Upload the built bundle to Google Play internal testing (never production)"
  lane :upload_internal do
    upload_to_play_store(
      package_name: ENV.fetch("APP_IDENTIFIER"),
      json_key_data: ENV.fetch("PLAY_SERVICE_ACCOUNT_JSON"),
      track: "internal",
      aab: aab_path,
      # "draft" until the app has been rolled out once by hand (STR-14);
      # then set the variable PLAY_RELEASE_STATUS=completed.
      release_status: ENV.fetch("PLAY_RELEASE_STATUS", "draft"),
      skip_upload_metadata: true,
      skip_upload_images: true,
      skip_upload_screenshots: true
    )
  end

  desc "Build and upload to internal testing"
  lane :internal do
    build_aab
    upload_internal
  end

  desc "Upload the store listing text only"
  lane :metadata do
    upload_to_play_store(
      package_name: ENV.fetch("APP_IDENTIFIER"),
      json_key_data: ENV.fetch("PLAY_SERVICE_ACCOUNT_JSON"),
      skip_upload_aab: true,
      skip_upload_apk: true,
      skip_upload_changelogs: true,
      skip_upload_images: true,
      skip_upload_screenshots: true
    )
  end

  desc "Promote the latest internal release to production. Called only by android-promote.yml."
  lane :promote do
    rollout = ENV.fetch("ROLLOUT", "0.1")
    options = {
      package_name: ENV.fetch("APP_IDENTIFIER"),
      json_key_data: ENV.fetch("PLAY_SERVICE_ACCOUNT_JSON"),
      track: "internal",
      track_promote_to: "production",
      skip_upload_aab: true,
      skip_upload_apk: true,
      skip_upload_metadata: true,
      skip_upload_changelogs: true,
      skip_upload_images: true,
      skip_upload_screenshots: true
    }
    if rollout == "1.0"
      options[:release_status] = "completed"
    else
      options[:rollout] = rollout
      options[:release_status] = "inProgress"
    end
    upload_to_play_store(options)
  end
end
```

```ruby
# apps/mobile/ios/fastlane/Appfile
app_identifier(ENV.fetch("APP_IDENTIFIER", "com.quanby.einvoicing"))
team_id(ENV["APPLE_TEAM_ID"])
```

```ruby
# apps/mobile/ios/fastlane/Matchfile
git_url(ENV.fetch("MATCH_GIT_URL"))
storage_mode("git")
type("appstore")
app_identifier([ENV.fetch("APP_IDENTIFIER", "com.quanby.einvoicing")])
team_id(ENV.fetch("APPLE_TEAM_ID"))
# MATCH_PASSWORD and MATCH_GIT_BASIC_AUTHORIZATION are read from the environment.
```

```ruby
# apps/mobile/ios/fastlane/Fastfile
require "shellwords"

default_platform(:ios)

RELEASE_DEFINES = %w[
  API_BASE_URL APP_LINK_HOSTS APP_STORE_URL
  PRIVACY_POLICY_URL TERMS_URL
  SENTRY_DSN POSTHOG_TOKEN POSTHOG_HOST
].freeze

platform :ios do
  before_all do
    setup_ci if ENV["CI"] # temporary keychain on CI runners
  end

  # apps/mobile (lanes run inside apps/mobile/ios/fastlane).
  def mobile_dir
    File.expand_path("../..")
  end

  def app_identifier
    ENV.fetch("APP_IDENTIFIER", "com.quanby.einvoicing")
  end

  def build_number
    Integer(ENV.fetch("VERSION_CODE_OFFSET", "0")) + Integer(ENV.fetch("GITHUB_RUN_NUMBER", "1"))
  end

  def dart_defines
    RELEASE_DEFINES.reject { |key| ENV[key].to_s.empty? }
                   .map { |key| "--dart-define=#{key}=#{ENV[key]}".shellescape }
                   .join(" ")
  end

  def asc_api_key
    app_store_connect_api_key(
      key_id: ENV.fetch("ASC_KEY_ID"),
      issuer_id: ENV.fetch("ASC_ISSUER_ID"),
      key_content: ENV.fetch("ASC_KEY_P8_BASE64"),
      is_key_content_base64: true
    )
  end

  desc "Build and upload to TestFlight (never submits for review)"
  lane :beta do
    UI.user_error!("API_BASE_URL must start with https://") unless ENV.fetch("API_BASE_URL", "").start_with?("https://")
    api_key = asc_api_key

    match(type: "appstore", readonly: is_ci, api_key: api_key,
          app_identifier: [app_identifier], team_id: ENV.fetch("APPLE_TEAM_ID"))
    profile = ENV.fetch("sigh_#{app_identifier}_appstore_profile-name")

    # CI copy only: the committed project keeps automatic signing for developers.
    update_code_signing_settings(
      path: "Runner.xcodeproj",
      use_automatic_signing: false,
      team_id: ENV.fetch("APPLE_TEAM_ID"),
      targets: ["Runner"],
      build_configurations: ["Release"],
      code_sign_identity: "Apple Distribution",
      profile_name: profile,
      bundle_identifier: app_identifier
    )

    # Writes FLUTTER_BUILD_NUMBER, the defines and obfuscation into
    # Generated.xcconfig, which the archive below reuses. Runs pod install.
    sh("cd #{mobile_dir.shellescape} && flutter build ios --release --no-codesign " \
       "--obfuscate --split-debug-info=build/debug-info-ios " \
       "--build-number=#{build_number} #{dart_defines}")

    build_app(
      workspace: "Runner.xcworkspace",
      scheme: "Runner",
      configuration: "Release",
      export_method: "app-store",
      output_directory: File.join(mobile_dir, "build/ios/fastlane"),
      export_options: { provisioningProfiles: { app_identifier => profile } }
    )

    upload_to_testflight(
      api_key: api_key,
      skip_waiting_for_build_processing: true,
      distribute_external: false
    )
  end

  desc "Upload App Store listing text only (no binary, no screenshots, no submission)"
  lane :metadata do
    deliver(
      api_key: asc_api_key,
      skip_binary_upload: true,
      skip_screenshots: true,
      submit_for_review: false,
      force: true
    )
  end

  desc "Create or refresh App Store certificates and profiles. Run by a release manager on a Mac, never in CI."
  lane :certs do
    UI.user_error!("Run certs on a Mac, not in CI") if is_ci
    match(type: "appstore", readonly: false, api_key: asc_api_key,
          app_identifier: [app_identifier], team_id: ENV.fetch("APPLE_TEAM_ID"))
  end
end
```

**Definition of done:**
Code committed and pushed to `mobile-app` · `ruby -c` passes on every Fastfile · `bundle exec fastlane lanes` lists both platforms · `bundle exec fastlane android build_aab` succeeds locally with a throwaway key.

**Dependencies:**
STR-5 (the bundle must pass the 16 KB check before uploads start).

---

**Title:** [STR-7] Add the store listing text

**Epic:** `mobile-store`

**Problem / context:**
fastlane uploads listing text from `metadata/` folders, so the text is reviewed in PRs like code. Both stores enforce character limits.

**User story:**
As the product owner, I want the listing text in the repo, within each store's limits, so that it is reviewed and uploaded the same way every time.

**Acceptance criteria:**
- *Given* the files below, *when* a test or script counts characters, *then* every file is within its limit (Play: title 30, short 80, full 4,000, changelog 500. Apple: name 30, subtitle 30, promotional 170, description 4,000, keywords 100, comma-separated).
- *Given* each draft, *when* product reviews it, *then* every `TODO(product)` is resolved and no claim is made that the product cannot back (for example certifications or accreditation).
- *Given* `support_url.txt`, `marketing_url.txt` and `privacy_url.txt`, *when* opened, *then* each answers 200 over https.
- *Given* the demo account for App Review, *when* it is created, *then* it is entered in App Store Connect and Play Console by hand. It is **never** committed (no `review_information/` files with credentials).

**In scope (files and drafts):**

```
apps/mobile/android/fastlane/metadata/android/en-US/title.txt
apps/mobile/android/fastlane/metadata/android/en-US/short_description.txt
apps/mobile/android/fastlane/metadata/android/en-US/full_description.txt
apps/mobile/android/fastlane/metadata/android/en-US/changelogs/default.txt
apps/mobile/ios/fastlane/metadata/en-US/name.txt
apps/mobile/ios/fastlane/metadata/en-US/subtitle.txt
apps/mobile/ios/fastlane/metadata/en-US/promotional_text.txt
apps/mobile/ios/fastlane/metadata/en-US/description.txt
apps/mobile/ios/fastlane/metadata/en-US/keywords.txt
apps/mobile/ios/fastlane/metadata/en-US/release_notes.txt
apps/mobile/ios/fastlane/metadata/en-US/support_url.txt
apps/mobile/ios/fastlane/metadata/en-US/marketing_url.txt
apps/mobile/ios/fastlane/metadata/en-US/privacy_url.txt
apps/mobile/ios/fastlane/metadata/copyright.txt
```

Drafts (product edits; counts checked):

| File | Draft | Chars / limit |
|---|---|---|
| `title.txt`, `name.txt` | `invoices.ph` | 11 / 30 |
| `short_description.txt` | `Create, track and share your business e-invoices from your phone.` | 65 / 80 |
| `subtitle.txt` | `E-invoicing for your business` | 29 / 30 |
| `promotional_text.txt` | `Issue invoices, follow collections and share PDFs with buyers, wherever you are.` | 80 / 170 |
| `keywords.txt` | `invoice,e-invoice,receipt,billing,accounting,VAT,sales,credit memo,collection,Philippines` | 89 / 100 |
| `changelogs/default.txt`, `release_notes.txt` | `First release.` | 14 / 500 |
| `support_url.txt` | `https://quanbyit.com` `TODO(product): product support page?` | — |
| `marketing_url.txt` | `https://quanbyit.com` | — |
| `privacy_url.txt` | `https://quanbyit.com/privacy-policy` (D-7) | — |
| `copyright.txt` | `2026 Quanby Solutions, Inc.` `TODO(product): SEC spelling (D-9)` | — |

`full_description.txt` and `description.txt` (same text, about 1,000 characters):

```
invoices.ph brings your company's e-invoicing to your phone. Sign in with the account your administrator gives you, or create one, and work in the company and branch you are assigned to.

• Browse and search your invoice register, and open each invoice with its saved PDF versions.
• Create cash and charge invoices, review taxes and discounts, and post them.
• Record collections and view payment receipts.
• Request, approve and post credit memos and linked refunds.
• Share an invoice with your buyer by secure link or email, and scan invoice QR codes.
• Prepare draft invoices to capture while offline, then sync them when you are back online.
• See dashboard totals and downtime reports for your branch.

Your access follows the pages your administrator grants you. Your session is kept in your phone's secure storage, and data on the device is encrypted.

TODO(product): confirm each feature is enabled for the first release (gated features stay out of the text), and add a support contact line.
```

**Out of scope:**
- Screenshots and graphics (STR-12, design).

**Technical notes:**
- Add a small check to the `Mobile` job, or `test/store_metadata_test.dart`, that reads each file and asserts its limit. This is optional, but cheap.
- Limits: Play https://support.google.com/googleplay/android-developer/answer/9859152 · Apple fields in App Store Connect help.

**Definition of done:**
Files committed and pushed to `mobile-app` · product sign-off recorded in the PR · no `TODO(product)` left.

**Dependencies:**
STR-1 (D-2, D-7, D-9), STR-6 (folder layout).

---

**Title:** [STR-8] Android release workflow (Play internal testing)

**Epic:** `mobile-store` · **Also touches:** `ci-quality`

**Problem / context:**
Releases must be built the same way every time, with signing material that exists only for the length of the job, and must stop at internal testing (Quanby rule: no automated production releases).

**User story:**
As a release manager, I want pushing a mobile tag to build, check and upload a signed bundle to Play internal testing so that QA can install it the same day.

**Acceptance criteria:**
- *Given* a tag `mobile-v*` or `android-v*`, or a manual run, *when* the workflow runs, *then* it builds the signed bundle through `fastlane android build_aab`, runs the 16 KB check (STR-5) and `scripts/check-apk-assets.sh` on the bundle, uploads it with `fastlane android upload_internal`, and keeps `build/debug-info` as a private workflow artifact for 90 days.
- *Given* a web release tag `v1.*`, *when* pushed, *then* this workflow does **not** run (web releases use `v1.*` in `release-changelog.yml`).
- *Given* the job, *when* it runs, *then* it uses the GitHub Environment `store-release`, `permissions: contents: read`, actions pinned by commit SHA like `mobile.yml`, and Flutter 3.47.1 (same as `mobile.yml`).
- *Given* the keystore, *when* the job ends (pass or fail), *then* the decoded file is deleted, and no secret value appears in the log.
- *Given* any check fails, *when* that happens, *then* nothing is uploaded.
- *Given* `actionlint` (or `yamllint`), *when* run on the file, *then* it passes.

**In scope:**
- `.github/workflows/android-release.yml`

**Out of scope:**
- Production promotion (STR-10).

**Technical notes:**
- The two `uses:` lines marked `TODO(STR-8)` must be pinned to a commit SHA before merge (rule 7: reproducible builds), like the other actions in `mobile.yml`.
- `scripts/check-apk-assets.sh` lists zip entries, so it also works on an `.aab`. Confirm on the first run; if it refuses the extension, check a universal APK made with bundletool instead.

```yaml
# .github/workflows/android-release.yml
name: Android release (Play internal)

# STR-8: build the signed app bundle and upload it to Google Play internal
# testing only. Production is promoted by hand (android-promote.yml).
# Web releases are tagged v1.* (release-changelog.yml), so mobile releases use
# mobile-v* (both platforms) or android-v*.
on:
  workflow_dispatch:
  push:
    tags: ["mobile-v*", "android-v*"]

permissions:
  contents: read

concurrency:
  group: android-release
  cancel-in-progress: false

jobs:
  android:
    name: Build and upload to Play internal
    runs-on: ubuntu-24.04
    environment: store-release
    timeout-minutes: 45
    env:
      APP_IDENTIFIER: ${{ vars.APP_IDENTIFIER }}
      VERSION_CODE_OFFSET: ${{ vars.VERSION_CODE_OFFSET }}
      PLAY_RELEASE_STATUS: ${{ vars.PLAY_RELEASE_STATUS }}
      API_BASE_URL: ${{ vars.API_BASE_URL }}
      APP_LINK_HOSTS: ${{ vars.APP_LINK_HOSTS }}
      APP_STORE_URL: ${{ vars.APP_STORE_URL }}
      PRIVACY_POLICY_URL: ${{ vars.PRIVACY_POLICY_URL }}
      TERMS_URL: ${{ vars.TERMS_URL }}
      SENTRY_DSN: ${{ vars.SENTRY_DSN }}
      POSTHOG_TOKEN: ${{ vars.POSTHOG_TOKEN }}
      POSTHOG_HOST: ${{ vars.POSTHOG_HOST }}
      BUNDLE_GEMFILE: ${{ github.workspace }}/apps/mobile/Gemfile
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6
        with:
          persist-credentials: false

      - name: Setup Java
        uses: actions/setup-java@b6effb05e454b25005698d916606bdc6ffcbf961 # v5.7.0
        with:
          distribution: temurin
          java-version: "17"

      - name: Setup Flutter
        uses: subosito/flutter-action@1a449444c387b1966244ae4d4f8c696479add0b2 # v2.23.0
        with:
          flutter-version: 3.47.1
          channel: stable
          cache: true

      - name: Install packages
        working-directory: apps/mobile
        run: flutter pub get

      - name: Setup Ruby and fastlane
        uses: ruby/setup-ruby@v1 # TODO(STR-8): pin to the release commit SHA
        with:
          ruby-version: "3.3"
          bundler-cache: true
          working-directory: apps/mobile

      - name: Write upload keystore
        env:
          KEYSTORE_B64: ${{ secrets.ANDROID_KEYSTORE_BASE64 }}
        run: |
          umask 077
          printf '%s' "$KEYSTORE_B64" | base64 --decode > "$RUNNER_TEMP/upload-keystore.jks"
          echo "ANDROID_KEYSTORE_PATH=$RUNNER_TEMP/upload-keystore.jks" >> "$GITHUB_ENV"

      - name: Build signed app bundle
        working-directory: apps/mobile/android
        env:
          ANDROID_KEYSTORE_PASSWORD: ${{ secrets.ANDROID_KEYSTORE_PASSWORD }}
          ANDROID_KEY_ALIAS: ${{ secrets.ANDROID_KEY_ALIAS }}
          ANDROID_KEY_PASSWORD: ${{ secrets.ANDROID_KEY_PASSWORD }}
        run: bundle exec fastlane android build_aab

      - name: Native libraries are 16 KB aligned
        working-directory: apps/mobile
        run: python3 -I tool/check_16kb_alignment.py build/app/outputs/bundle/release/app-release.aab

      - name: No env file, key material or symbols in the bundle
        run: bash scripts/check-apk-assets.sh apps/mobile/build/app/outputs/bundle/release/app-release.aab

      - name: Upload to Play internal testing
        working-directory: apps/mobile/android
        env:
          PLAY_SERVICE_ACCOUNT_JSON: ${{ secrets.PLAY_SERVICE_ACCOUNT_JSON }}
        run: bundle exec fastlane android upload_internal

      - name: Keep Dart debug symbols (private, for crash stack traces)
        uses: actions/upload-artifact@v4 # TODO(STR-8): pin to the release commit SHA
        with:
          name: android-debug-info-${{ github.run_number }}
          path: apps/mobile/build/debug-info
          retention-days: 90
          if-no-files-found: error

      - name: Remove keystore
        if: always()
        run: rm -f "$RUNNER_TEMP/upload-keystore.jks"
```

**Definition of done:**
Workflow committed and pushed to `mobile-app` · YAML lint passes · a manual run reaches the upload step (it fails there until STR-12; record that) · after STR-12, a run uploads a draft to internal testing.

**Dependencies:**
STR-5, STR-6. Uploads need STR-12.

---

**Title:** [STR-9] iOS release workflow (TestFlight)

**Epic:** `mobile-store` · **Also touches:** `ci-quality`

**Problem / context:**
iOS is checked by tests only today ("no macOS runner", `mobile.yml`). Apple requires uploads built with Xcode 26 and the iOS 26 SDK (since 28 Apr 2026).

**User story:**
As a release manager, I want pushing a mobile tag to build and upload the iOS app to TestFlight so that testers get it without anyone building on a laptop.

**Acceptance criteria:**
- *Given* a tag `mobile-v*` or `ios-v*`, or a manual run, *when* the workflow runs on `macos-26`, *then* it fails early unless `xcodebuild -version` reports 26 or later, then runs `fastlane ios beta`, and keeps `build/debug-info-ios` as a private artifact for 90 days.
- *Given* a web release tag `v1.*`, *when* pushed, *then* this workflow does not run.
- *Given* the run, *when* it ends, *then* the build is in TestFlight processing, nothing is submitted for review, no external testers are added, and no secret appears in the log.
- *Given* the job, *when* it runs, *then* it uses the Environment `store-release`, `permissions: contents: read`, and pinned actions.

**In scope:**
- `.github/workflows/ios-release.yml`

**Out of scope:**
- App Review submission (manual, STR-14 / REL-6).

**Technical notes:**
- macOS runner minutes cost more than Linux ones. Run on tags and by hand only, never on pull requests.

```yaml
# .github/workflows/ios-release.yml
name: iOS release (TestFlight)

# STR-9: build on macOS with Xcode 26+ and upload to TestFlight only.
# App Review submission stays manual. Web releases are tagged v1.*, so mobile
# releases use mobile-v* (both platforms) or ios-v*.
on:
  workflow_dispatch:
  push:
    tags: ["mobile-v*", "ios-v*"]

permissions:
  contents: read

concurrency:
  group: ios-release
  cancel-in-progress: false

jobs:
  ios:
    name: Build and upload to TestFlight
    runs-on: macos-26
    environment: store-release
    timeout-minutes: 60
    env:
      APP_IDENTIFIER: ${{ vars.APP_IDENTIFIER }}
      APPLE_TEAM_ID: ${{ vars.APPLE_TEAM_ID }}
      VERSION_CODE_OFFSET: ${{ vars.VERSION_CODE_OFFSET }}
      API_BASE_URL: ${{ vars.API_BASE_URL }}
      APP_LINK_HOSTS: ${{ vars.APP_LINK_HOSTS }}
      APP_STORE_URL: ${{ vars.APP_STORE_URL }}
      PRIVACY_POLICY_URL: ${{ vars.PRIVACY_POLICY_URL }}
      TERMS_URL: ${{ vars.TERMS_URL }}
      SENTRY_DSN: ${{ vars.SENTRY_DSN }}
      POSTHOG_TOKEN: ${{ vars.POSTHOG_TOKEN }}
      POSTHOG_HOST: ${{ vars.POSTHOG_HOST }}
      ASC_KEY_ID: ${{ secrets.ASC_KEY_ID }}
      ASC_ISSUER_ID: ${{ secrets.ASC_ISSUER_ID }}
      ASC_KEY_P8_BASE64: ${{ secrets.ASC_KEY_P8_BASE64 }}
      MATCH_GIT_URL: ${{ secrets.MATCH_GIT_URL }}
      MATCH_PASSWORD: ${{ secrets.MATCH_PASSWORD }}
      MATCH_GIT_BASIC_AUTHORIZATION: ${{ secrets.MATCH_GIT_BASIC_AUTHORIZATION }}
      BUNDLE_GEMFILE: ${{ github.workspace }}/apps/mobile/Gemfile
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6
        with:
          persist-credentials: false

      - name: Xcode 26 or later
        run: |
          xcodebuild -version
          major="$(xcodebuild -version | head -1 | awk '{print $2}' | cut -d. -f1)"
          if [ "$major" -lt 26 ]; then echo "Xcode 26+ is required for App Store uploads"; exit 1; fi

      - name: Setup Flutter
        uses: subosito/flutter-action@1a449444c387b1966244ae4d4f8c696479add0b2 # v2.23.0
        with:
          flutter-version: 3.47.1
          channel: stable
          cache: true

      - name: Install packages
        working-directory: apps/mobile
        run: flutter pub get

      - name: Setup Ruby and fastlane
        uses: ruby/setup-ruby@v1 # TODO(STR-9): pin to the release commit SHA
        with:
          ruby-version: "3.3"
          bundler-cache: true
          working-directory: apps/mobile

      - name: Build and upload to TestFlight
        working-directory: apps/mobile/ios
        run: bundle exec fastlane ios beta

      - name: Keep Dart debug symbols (private, for crash stack traces)
        uses: actions/upload-artifact@v4 # TODO(STR-9): pin to the release commit SHA
        with:
          name: ios-debug-info-${{ github.run_number }}
          path: apps/mobile/build/debug-info-ios
          retention-days: 90
          if-no-files-found: error
```

**Definition of done:**
Workflow committed and pushed to `mobile-app` · YAML lint passes · after STR-12, a run puts a build in TestFlight.

**Dependencies:**
STR-4, STR-6. Uploads need STR-12 (API key, match bootstrap).

---

**Title:** [STR-10] Android promotion workflow (manual, reviewed)

**Epic:** `mobile-store`

**Problem / context:**
Production releases are a human decision (Quanby rule 2). A workflow that only a named reviewer can approve keeps that rule and still avoids clicking through Play Console by hand for each step of a staged rollout.

**User story:**
As a release manager, I want to promote a tested internal build to production in stages (10 % → 50 % → 100 %) with a second person's approval so that a bad build reaches few users.

**Acceptance criteria:**
- *Given* a manual run with a `rollout` choice (`0.1`, `0.2`, `0.5`, `1.0`), *when* a required reviewer approves the `store-production` environment, *then* `fastlane android promote` promotes the latest internal release to production at that fraction (`1.0` completes it).
- *Given* no approval, *when* the run waits, *then* nothing is promoted.
- *Given* the workflow, *when* read, *then* it has no `push` or `schedule` trigger.

**In scope:**
- `.github/workflows/android-promote.yml`

**Out of scope:**
- iOS. App Review submission stays in App Store Connect (manual).

**Technical notes:**
- The Play service account needs the "Release to production" permission for this workflow only. Without this workflow, leave that permission off.

```yaml
# .github/workflows/android-promote.yml
name: Android promote (Play production)

# STR-10: manual only, behind the store-production environment's required
# reviewer. Promotes the latest internal release; never builds.
on:
  workflow_dispatch:
    inputs:
      rollout:
        description: "Share of production users (0.1 = 10 %). 1.0 completes the rollout."
        required: true
        default: "0.1"
        type: choice
        options: ["0.1", "0.2", "0.5", "1.0"]

permissions:
  contents: read

concurrency:
  group: android-promote
  cancel-in-progress: false

jobs:
  promote:
    name: Promote internal to production
    runs-on: ubuntu-24.04
    environment: store-production
    timeout-minutes: 15
    env:
      APP_IDENTIFIER: ${{ vars.APP_IDENTIFIER }}
      ROLLOUT: ${{ inputs.rollout }}
      BUNDLE_GEMFILE: ${{ github.workspace }}/apps/mobile/Gemfile
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6
        with:
          persist-credentials: false

      - name: Setup Ruby and fastlane
        uses: ruby/setup-ruby@v1 # TODO(STR-10): pin to the release commit SHA
        with:
          ruby-version: "3.3"
          bundler-cache: true
          working-directory: apps/mobile

      - name: Promote
        working-directory: apps/mobile/android
        env:
          PLAY_SERVICE_ACCOUNT_JSON: ${{ secrets.PLAY_SERVICE_ACCOUNT_JSON }}
        run: bundle exec fastlane android promote
```

**Definition of done:**
Workflow committed and pushed to `mobile-app` · `store-production` environment exists with a required reviewer (STR-12).

**Dependencies:**
STR-8.

---

**Title:** [STR-11] Release runbook, ignore rules and docs

**Epic:** `mobile-store`

**Problem / context:**
The next person to release needs one page that says how. The `mobile-store-release` skill still says "no release pipeline" and "account deletion not built", which is now wrong. The mobile `.gitignore` does not cover Apple key files or fastlane output.

**User story:**
As a developer new to the app, I want a release runbook in the repo so that I can ship a build without asking anyone.

**Acceptance criteria:**
- *Given* `apps/mobile/DEPLOYMENT.md`, *when* read, *then* it covers: the store identity table (STR-1 decisions); how to release (bump `version:` in `pubspec.yaml`, tag `mobile-vX.Y.Z`, where builds appear); every secret and variable (section 5 of this file), with its owner; the one-time setup checklist (section 6); the every-release checklist (section 7); and troubleshooting (common Play and App Store errors).
- *Given* `apps/mobile/.gitignore`, *when* read, *then* it also ignores `*.p8`, `*.p12`, `*.cer`, `*.mobileprovision`, `AuthKey_*.p8`, `*service-account*.json`, `*.aab`, `*.ipa`, `*.dSYM.zip`, `**/fastlane/report.xml`, `**/fastlane/Preview.html`, `**/fastlane/screenshots`, `**/fastlane/test_output`. `git check-ignore` confirms each pattern.
- *Given* `.ruler/skills/mobile-store-release/SKILL.md`, *when* read, *then* the "Release pipeline" row points at fastlane and the three workflows, the "Account deletion" row points at ACC-5 / ACC-5B (and states the retention rule), the "Privacy policy URL" row is filled in, and `pnpm dlx @intellectronica/ruler apply` has been run.
- *Given* `apps/mobile/README.md`, *when* read, *then* the "Release builds" section links to `DEPLOYMENT.md`.

**In scope:**
- `apps/mobile/DEPLOYMENT.md` (new), `apps/mobile/.gitignore`, `.ruler/skills/mobile-store-release/SKILL.md`, `apps/mobile/README.md`.

**Out of scope:**
- Root `AGENTS.md` / `CLAUDE.md` (generated; never edit them directly).

**Technical notes:**
- Write version numbers as they are, e.g. `1.0.0`; the build number is set by CI (`VERSION_CODE_OFFSET + run number`). Do not hand-edit the `+N` part of `version:` for store builds.

**Definition of done:**
Docs committed and pushed to `mobile-app` · reviewed by the release manager.

**Dependencies:**
STR-6 to STR-10 (document what was built).

---

**Title:** [STR-12] Store accounts, credentials and GitHub secrets

**Epic:** `mobile-store`

**Problem / context:**
None of the uploads can work until the developer accounts, the app records and the keys exist. Neither store's API can create an app, and a bot must never hold the signing keys (Quanby rule 1). Tracker items G-13 (Play) and A-10 (Apple) depend on the D-U-N-S number.

**User story:**
As the account owner, I want the store accounts, app records and CI keys set up once and stored safely so that the release workflows can upload.

**Acceptance criteria:**
- *Given* the D-U-N-S number, *when* issued, *then* the Google Play organization account and Apple Developer Program organization membership are active (tracker G-13, A-10).
- *Given* Play Console, *when* set up, *then*:
  - the app "invoices.ph" exists with the STR-1 package name, free, as an app (not a game);
  - API access is linked to a Google Cloud project with the Google Play Android Developer API enabled;
  - a service account with a JSON key exists, invited with "Release apps to testing tracks", "Manage testing tracks" and "View app information" (add "Release to production" only if STR-10 is used).
- *Given* Apple, *when* set up, *then*:
  - the bundle ID is registered with the Associated Domains capability (the app uses `applinks:`);
  - the app record exists in App Store Connect (name, primary language English, bundle ID, SKU e.g. `invoicesph-ios`);
  - a Team API key with the App Manager role exists, and its `.p8` was downloaded once;
  - the private repo `Quanby-IT-Solutions/ios-certificates` exists, with a fine-grained read-only PAT for CI;
  - `bundle exec fastlane ios certs` has been run once from a Mac.
- *Given* the upload key, *when* generated (`keytool -genkeypair -v -keystore upload-keystore.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`), *then* it, its passwords and every key above are stored in the company password manager with an owner and a recovery plan.
- *Given* GitHub, *when* set up, *then*:
  - Environment `store-release` holds every secret and variable in section 5;
  - Environment `store-production` has at least one required reviewer;
  - `VERSION_CODE_OFFSET` is set (e.g. `100`).
- *Given* this ticket's record, *when* written, *then* it names who did each step and when. It contains no secret value.
- *Given* Play App content and Apple App Privacy, *when* filled in, *then* the answers match the table in `.ruler/skills/mobile-store-release/SKILL.md` and the enabled telemetry (D-6), the deletion URL is STR-2's, and both stores' age-rating questionnaires are answered.
- *Given* store graphics, *when* uploaded, *then* Play has the 512×512 icon, the 1024×500 feature graphic and at least 2 phone screenshots, and Apple has 6.9" iPhone screenshots (plus 13" iPad if D-3 keeps iPad).
- *Given* App Review, *when* prepared, *then* a demo account on a non-production company (created by an administrator, synthetic data only) is entered in both consoles' review notes.

**In scope:**
- Console and GitHub settings only.

**Out of scope:**
- Committing anything secret (never).

**Technical notes:**
- `base64 -w0 upload-keystore.jks` → `ANDROID_KEYSTORE_BASE64`; `base64 -w0 AuthKey_XXXX.p8` → `ASC_KEY_P8_BASE64`; `printf 'user:PAT' | base64 -w0` → `MATCH_GIT_BASIC_AUTHORIZATION`. Run these on the release manager's machine. Never paste the output into chat, tickets or PRs.
- Choose "Use Google-generated key" for Play App Signing on the first upload.

**Definition of done:**
Every criterion checked off in `apps/mobile/DEPLOYMENT.md` "One-time setup" with name and date.

**Dependencies:**
D-U-N-S number, STR-1.

---

**Title:** [STR-13] Turn on verified app links

**Epic:** `mobile-store`

**Problem / context:**
The web app already serves `/.well-known/assetlinks.json` and `/.well-known/apple-app-site-association`, but only when `APP_LINK_ANDROID_PACKAGE`, `APP_LINK_ANDROID_SHA256_CERT_FINGERPRINTS` and `APP_LINK_IOS_APP_IDS` are set (`apps/web/env.ts`). The values only exist after STR-12 / STR-14 (Play's app-signing certificate and Apple's Team ID). Without them, password-reset, buyer and scan links open in the browser instead of the app.

**User story:**
As a user, I want password-reset and invoice links to open in the app so that I don't land in the browser.

**Acceptance criteria:**
- *Given* Play Console → Test and release → App integrity → App signing, *when* read, *then* the **app signing** key's SHA-256 (and the upload key's, for internal testers) is set as `APP_LINK_ANDROID_SHA256_CERT_FINGERPRINTS`, and the package as `APP_LINK_ANDROID_PACKAGE`, on the production web deployment for each host in `APP_LINK_HOSTS`.
- *Given* the Apple Team ID, *when* set, *then* `APP_LINK_IOS_APP_IDS=<TEAMID>.<bundle id>`.
- *Given* `https://<host>/.well-known/assetlinks.json` and `/.well-known/apple-app-site-association`, *when* fetched, *then* both answer 200 with JSON and no redirect.
- *Given* the internal build, *when* a reset link is tapped on Android and iOS, *then* the app opens.
- *Given* `entitlements` lists `qcas.quanbyit.com` and `qaccounting.quanbyit.com`, *when* `APP_LINK_HOSTS` differs, *then* the entitlements file is updated in a small PR (it cannot read the define).

**In scope:**
- Environment variables on the web deployment.

**Out of scope:**
- Web code (already built, ACC-3 / DLV-4).

**Definition of done:**
Both files served on every host · links open the app on both platforms · values recorded (not secret) in `apps/mobile/DEPLOYMENT.md`.

**Dependencies:**
STR-12, STR-14.

---

**Title:** [STR-14] First internal release on both stores

**Epic:** `mobile-store`

**Problem / context:**
On a brand-new Play app, uploads must be drafts until a person rolls out the first release. TestFlight needs internal testers. This ticket proves the whole pipeline end to end before REL-6.

**User story:**
As QA, I want the first build on Play internal testing and TestFlight so that I can test the real store builds on devices.

**Acceptance criteria:**
- *Given* `pubspec.yaml` `version: 1.0.0+1` and a pushed tag `mobile-v1.0.0`, *when* both workflows run, *then* both are green.
- *Given* the Play draft, *when* the release manager rolls it out in Play Console → Testing → Internal testing, *then* the variable `PLAY_RELEASE_STATUS` is set to `completed` for later runs.
- *Given* TestFlight, *when* processing ends, *then* the build has no "Missing Compliance" warning (STR-4), and the internal tester group can install it.
- *Given* the installed builds, *when* QA runs `apps/mobile/docs/acceptance.md` and the REL-4 release matrix on a real Android phone and iPhone, *then* the results are recorded. They also confirm: sign-in against production, account deletion (ACC-5B), the privacy links (STR-3), and that no debug banner or test server appears.
- *Given* the run, *when* it ends, *then* the debug-symbol artifacts exist for both platforms.

**In scope:**
- Console actions and QA.

**Out of scope:**
- Production rollout and App Review submission (REL-6).

**Definition of done:**
Both builds installable from the stores' test channels · QA record linked · the REL-6 dependency list is satisfied.

**Dependencies:**
ACC-5B, STR-2 to STR-9, STR-11, STR-12.

---

## 5. Secrets and variables (GitHub Environment `store-release`)

Never commit these, and never paste them into chat, tickets or PRs.

| Name | Type | Platform | Content | Owner |
|---|---|---|---|---|
| `ANDROID_KEYSTORE_BASE64` | Secret | Android | `base64 -w0 upload-keystore.jks` | Release manager |
| `ANDROID_KEYSTORE_PASSWORD` | Secret | Android | Keystore password | Release manager |
| `ANDROID_KEY_ALIAS` | Secret | Android | `upload` | Release manager |
| `ANDROID_KEY_PASSWORD` | Secret | Android | Key password | Release manager |
| `PLAY_SERVICE_ACCOUNT_JSON` | Secret | Android | Full JSON of the service-account key (also in `store-production` for STR-10) | Play account owner |
| `ASC_KEY_ID` | Secret | iOS | App Store Connect API key ID | Apple admin |
| `ASC_ISSUER_ID` | Secret | iOS | Issuer ID | Apple admin |
| `ASC_KEY_P8_BASE64` | Secret | iOS | `base64 -w0 AuthKey_XXXX.p8` | Apple admin |
| `MATCH_GIT_URL` | Secret | iOS | HTTPS URL of `ios-certificates` | GitHub org admin |
| `MATCH_PASSWORD` | Secret | iOS | match encryption passphrase | Release manager |
| `MATCH_GIT_BASIC_AUTHORIZATION` | Secret | iOS | base64 of `username:PAT` (read-only) | GitHub org admin |
| `APP_IDENTIFIER` | Variable | Both | `com.quanby.einvoicing` (or the D-1 answer) | Tech lead |
| `APPLE_TEAM_ID` | Variable | iOS | 10-character Team ID | Apple admin |
| `VERSION_CODE_OFFSET` | Variable | Both | e.g. `100` (above any build already uploaded) | Release manager |
| `PLAY_RELEASE_STATUS` | Variable | Android | `draft` until STR-14, then `completed` | Release manager |
| `API_BASE_URL` | Variable | Both | Production API, `https://` (D-7) | Tech lead |
| `APP_LINK_HOSTS` | Variable | Both | Up to 3 hosts, comma-separated (D-7) | Tech lead |
| `APP_STORE_URL` | Variable | Both | App Store page URL, once the listing exists | Release manager |
| `PRIVACY_POLICY_URL`, `TERMS_URL` | Variable | Both | STR-3 (optional; defaults apply) | Product |
| `SENTRY_DSN`, `POSTHOG_TOKEN`, `POSTHOG_HOST` | Variable | Both | Only if D-6 = on. Leave unset to ship with telemetry off. | Tech lead |

## 6. One-time setup checklist (copy into `apps/mobile/DEPLOYMENT.md`)

| # | Step | Who | Done (name, date) |
|---|---|---|---|
| 1 | D-U-N-S number issued (tracker G-13, A-10) | Account owner | |
| 2 | Google Play organization account verified | Account owner | |
| 3 | Apple Developer Program organization membership active | Account Holder | |
| 4 | STR-1 decisions recorded | Product owner + tech lead | |
| 5 | Play app "invoices.ph" created | Play account owner | |
| 6 | Play API access + service account + invite with testing permissions | Play account owner | |
| 7 | Bundle ID registered (Associated Domains on); App Store Connect app created | Apple admin | |
| 8 | App Store Connect Team API key (App Manager), `.p8` downloaded once | Apple admin | |
| 9 | `ios-certificates` repo + read-only PAT; `fastlane ios certs` run on a Mac | GitHub admin + release manager | |
| 10 | Upload keystore generated; all keys in the password manager | Release manager | |
| 11 | GitHub environments `store-release` and `store-production` (with reviewer); secrets and variables added | GitHub admin + release manager | |
| 12 | Play App content: privacy policy, app access (demo login), ads = none, content rating, target audience, Data safety (deletion URL from STR-2) | Product owner | |
| 13 | Apple App Privacy, age rating, category, price (free), availability | Product owner | |
| 14 | Store graphics and screenshots | Design | |
| 15 | First internal release rolled out; `PLAY_RELEASE_STATUS=completed` (STR-14) | Release manager | |
| 16 | Internal testers added (Play list, TestFlight group) | QA | |
| 17 | App-link variables on the web deployment (STR-13) | Release manager | |

## 7. Every-release checklist

| # | Check | Who |
|---|---|---|
| 1 | `version:` in `pubspec.yaml` bumped; `changelogs/default.txt` and `release_notes.txt` written | Developer |
| 2 | Release variables point to production (`API_BASE_URL`, `APP_LINK_HOSTS`) | Developer |
| 3 | Tag `mobile-vX.Y.Z` pushed (not `v1.*`, which is the web release); both workflows green | Developer |
| 4 | Smoke test from Play internal and TestFlight on real devices | QA |
| 5 | New SDK, permission or data collected? Update `PrivacyInfo.xcprivacy` (with its test), Data safety and App Privacy | Product owner |
| 6 | Play: promote with STR-10 (10 % → 50 % → 100 %); watch Android vitals and crash reports | Release manager |
| 7 | Apple: select the build, Submit for Review, choose manual or automatic release | Release manager |
| 8 | Keep the debug-symbol artifacts with the release; note the review outcome in the tracker | Release manager |

Yearly: raise `targetSdk` before Google's 31 August deadline. Move CI to the new Xcode after Apple's spring SDK deadline is announced. Renew the Apple membership. Renew the distribution certificate with `fastlane ios certs` before it expires. Rotate the API key and service account when staff with access leave.

## 8. What was checked, and what was not

Checked: the three workflows pass `actionlint`; every Ruby file passes `ruby -c`; every listing draft is within its store limit; the 16 KB script passes a 16 KB-aligned library and fails a 4 KB one.

Not checked:

- Flutter and Android SDK builds were not run here (no Flutter toolchain in the audit environment). STR-5 and STR-6 prove them on CI.
- The fastlane version and the SHAs for `ruby/setup-ruby` and `actions/upload-artifact` could not be looked up here. They are marked `TODO` and must be pinned before merge.
- `scripts/check-apk-assets.sh` on an `.aab` is expected to work (it lists zip entries); STR-8 confirms it on the first run.
- The 16 KB script was tested on sample libraries, not on this app's bundle.