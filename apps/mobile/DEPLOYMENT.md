# Releasing invoices.ph (Google Play and the App Store)

The runbook for store releases of `apps/mobile` (STR-11). The tickets are in
[`docs/deployment.md`](../../docs/deployment.md); the store rules (privacy
manifest, Data safety answers, rejections) are in the `mobile-store-release`
skill (`.ruler/skills/mobile-store-release/SKILL.md`).

Production is never automatic. A tag uploads to **Play internal testing** and
**TestFlight** only. Play production is a reviewed manual run (STR-10); App
Review submission is done by hand in App Store Connect.

## Store identity (STR-1)

Recorded 2026-12-14. Decided by the product owner in the store-release goal
brief, which approved the recommendations in `docs/deployment.md` §3.
**TO CONFIRM** marks a value the owner has not given yet: the repo uses the
ticket's default until it is confirmed, and nothing may be uploaded with an
unconfirmed value without the owner's check.

| # | Decision | Answer | Status |
|---|---|---|---|
| D-1 | Application ID / bundle ID (permanent after the first upload) | `com.quanby.einvoicing` (debug `com.quanby.einvoicing.dev`). No code change. | Decided 2026-12-14 |
| D-2 | Store name, price, category | invoices.ph, free, Business (Play) / Business (Apple) | Decided 2026-12-14 |
| D-3 | iPad | iPhone only for the first release (`TARGETED_DEVICE_FAMILY = 1`, STR-4) | Decided 2026-12-14 |
| D-4 | Deleting the sole administrator | Refused (409) only when the company has other active users and no other active administrator; the company's only active user may close their account (ACC-5B) | Decided 2026-12-14 |
| D-5 | Personal data on deletion | Login suspended, sessions ended, optional profile data cleared (phone, address, nationality, birthdate, gender, photo, signature); name, email, company and invoice records kept for BIR retention (ACC-5B) | Decided 2026-12-14. The privacy policy must state the retention. |
| D-6 | Telemetry in store builds | Off: leave `SENTRY_DSN`, `POSTHOG_TOKEN`, `POSTHOG_HOST` unset | Decided 2026-12-14 |
| D-7 | `API_BASE_URL` | **TO CONFIRM** (suggested in the ticket: `https://qcas-be.quanbyit.com/api`). Set as the `API_BASE_URL` variable. | Open |
| D-7 | `APP_LINK_HOSTS` | **TO CONFIRM** (suggested: `qcas.quanbyit.com,qaccounting.quanbyit.com`). Set as the `APP_LINK_HOSTS` variable. | Open |
| D-7 | Privacy policy URL | **TO CONFIRM** that the page covers invoices.ph. The app and `privacy_url.txt` use `https://quanbyit.com/privacy-policy` (answers 200, checked 2026-12-14). | Open |
| D-7 | Terms URL | **TO CONFIRM**. The app uses `https://quanbyit.com/terms-of-service` (answers 200, checked 2026-12-14). | Open |
| D-7 | Support URL and email | **TO CONFIRM**. `support_url.txt` uses `https://quanbyit.com` until a support page is named. | Open |
| D-8 | Encryption | HTTPS, OS encryption and SQLCipher for the app's own database only: `ITSAppUsesNonExemptEncryption = false` (STR-4) | Decided 2026-12-14 |
| D-9 | Seller and copyright name | **TO CONFIRM** against the SEC certificate. `copyright.txt` reads `2026 Quanby Solutions, Inc.` until then. | Open |

Also open before the first public listing (STR-7): product signs off the
listing text in `android/fastlane/metadata` and `ios/fastlane/metadata`,
including that every feature it names ships in the first release.

## What is in the repo

| Piece | Where | Ticket |
|---|---|---|
| Account deletion endpoint | `POST /api/v1/account-deletion-requests` (`apps/backend/src/modules/v1/account-deletion/`) | ACC-5B |
| Deletion page text and support procedure (for quanbyit.com) | [`docs/account-deletion-web-page.md`](docs/account-deletion-web-page.md) | STR-2 |
| Privacy policy and terms links | About, sign-in, registration; `PRIVACY_POLICY_URL`, `TERMS_URL` defines | STR-3 |
| iOS export compliance, iPhone only | `ios/Runner/Info.plist`, `project.pbxproj`; `test/ios_release_settings_test.dart` | STR-4 |
| 16 KB page check | `tool/check_16kb_alignment.py`; `mobile.yml` `android-release` job | STR-5 |
| fastlane | `Gemfile`, `Gemfile.lock` (fastlane 2.243.0), `android/fastlane/`, `ios/fastlane/` | STR-6 |
| Listing text | `android/fastlane/metadata/`, `ios/fastlane/metadata/`; `test/store_metadata_test.dart` | STR-7 |
| Play internal upload | `.github/workflows/android-release.yml` | STR-8 |
| TestFlight upload | `.github/workflows/ios-release.yml` | STR-9 |
| Play production rollout | `.github/workflows/android-promote.yml` | STR-10 |

## How to release

1. Bump `version:` in `pubspec.yaml` (for example `1.0.1+1`). Change the
   `x.y.z` part only: the build number is set by CI as
   `VERSION_CODE_OFFSET + run number`, so leave `+N` alone.
2. Write the release notes: `android/fastlane/metadata/android/en-US/changelogs/default.txt`
   (500 characters) and `ios/fastlane/metadata/en-US/release_notes.txt`.
   `flutter test test/store_metadata_test.dart` checks the limits.
3. Merge to the release branch, then push a tag:
   `git tag mobile-v1.0.1 && git push origin mobile-v1.0.1`. `mobile-v*`
   runs both platforms; `android-v*` or `ios-v*` runs one. Never use `v1.*`:
   that is the web release (`release-changelog.yml`).
4. Builds appear in Play Console → Testing → Internal testing (a **draft**
   until `PLAY_RELEASE_STATUS=completed`, see the one-time checklist) and in
   App Store Connect → TestFlight (processing takes a few minutes).
5. Follow the every-release checklist below.

A workflow can also be started by hand (Actions → "Android release (Play
internal)" or "iOS release (TestFlight)" → Run workflow).

### Running a lane locally

```bash
cd apps/mobile
bundle install                      # once; fastlane version from Gemfile.lock
cd android && bundle exec fastlane lanes
# A local Android bundle needs a JDK (Android Studio's: JAVA_HOME=".../Android Studio.app/Contents/jbr/Contents/Home")
# and the ANDROID_KEYSTORE_PATH / _PASSWORD / ANDROID_KEY_ALIAS / ANDROID_KEY_PASSWORD variables.
API_BASE_URL=https://<api host>/api bundle exec fastlane android build_aab
python3 -I ../tool/check_16kb_alignment.py ../build/app/outputs/bundle/release/app-release.aab
```

If `bundle install` cannot write to the system gem folder, set
`BUNDLE_PATH` to a folder outside the repo for that shell.

| Lane | What it does | Where it runs |
|---|---|---|
| `android build_aab` | Signed, obfuscated release bundle; refuses a non-https `API_BASE_URL` | CI, local |
| `android upload_internal` | Uploads that bundle to the internal track (changelog only) | CI (STR-8) |
| `android internal` | `build_aab` then `upload_internal` | local |
| `android metadata` | Uploads the Play listing text only | local, by hand |
| `android promote` | Internal → production at `ROLLOUT` (0.1 default, 1.0 completes) | CI (STR-10) only |
| `ios beta` | match (read-only on CI), flutter build, archive, TestFlight | CI (STR-9) |
| `ios metadata` | Uploads the App Store listing text only; no binary, no submission | local, by hand |
| `ios certs` | Creates or refreshes the App Store certificate and profile | a Mac, never CI |

## Secrets and variables (GitHub Environment `store-release`)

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

`store-production` (STR-10) needs only `PLAY_SERVICE_ACCOUNT_JSON` and
`APP_IDENTIFIER`, plus a required reviewer.

## One-time setup checklist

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

## Every-release checklist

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

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `API_BASE_URL must start with https://` | The variable is unset or `http://` | Set the `API_BASE_URL` variable in `store-release` |
| Gradle: release signing is not configured | A keystore secret is missing | Check the four `ANDROID_*` secrets; the build never falls back to debug signing |
| `check_16kb_alignment.py` FAIL | A plugin ships a 4 KB-aligned `.so` | Upgrade the package that ships it (STR-5); do not upload |
| Play: "Version code N has already been used" | `VERSION_CODE_OFFSET` too low, or a re-run of an uploaded run | Raise `VERSION_CODE_OFFSET` above the highest uploaded code |
| Play: "Only releases with status draft may be created on draft app" | The app has never been rolled out | Keep `PLAY_RELEASE_STATUS=draft` until the first manual rollout (STR-14) |
| Play: "The caller does not have permission" | Service account not invited, or missing the permission | Play Console → Users and permissions: invite it with release permissions for this app |
| Play: package not found | The app does not exist in Play Console yet, or `APP_IDENTIFIER` differs | Create the app (one-time checklist), check the variable |
| Play: promote does nothing | No release on the internal track | Run STR-8 first |
| match: "Could not decrypt" | Wrong `MATCH_PASSWORD` | Use the passphrase from the password manager |
| match: authentication failed | `MATCH_GIT_BASIC_AUTHORIZATION` expired | Make a new read-only token, store base64 of `user:token` |
| Xcode: "No profiles for com.quanby.einvoicing" | The match profile was never created | Run `bundle exec fastlane ios certs` on a Mac (one-time checklist) |
| TestFlight: "Missing Compliance" | `ITSAppUsesNonExemptEncryption` missing | It is set (STR-4); check `test/ios_release_settings_test.dart` |
| `ITMS-90725` / SDK version | Built with an Xcode older than 26 | The workflow stops early; move to a newer `macos-*` image |
| `ITMS-91053` | A new pod reads a required-reason API | Update `PrivacyInfo.xcprivacy` (skill) |
| App Review 5.1.1(v) | Reviewer cannot find account deletion | More → Account → Delete my account (ACC-5, ACC-5B); add it to the review notes |
| App Review 2.1 | Reviewer cannot sign in | Give a demo account in the review notes (entered by hand, never committed) |
| Bundle exits with "Unexpected platform" | `Gemfile.lock` lacks the runner's platform | `bundle lock --add-platform x86_64-linux arm64-darwin` and commit |

## Keys and files that never enter git

Keystores, `key.properties`, `.p8`/`.p12`/`.cer` files, provisioning profiles,
service-account JSON, store binaries (`.aab`, `.ipa`), `build/debug-info*`
and fastlane output are ignored in `apps/mobile/.gitignore`. Keep the debug
symbols from each release (the workflow artifact, 90 days) privately with the
release if crashes must be read later.
