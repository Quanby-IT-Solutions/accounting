# ACC-3 verification record

Ticket: **ACC-3 Recover a forgotten password** (Linear QUANBY-188). Dependency
FND-3 done. How it works: [`../password-recovery.md`](../password-recovery.md).

## Owner decision

Mobile only: no web change in this ticket. The two `.well-known` files the
ticket lists are **not** created, so App Links and universal links cannot
verify yet.

## Acceptance criteria

| Criterion | Result | Evidence (`test/password_recovery_test.dart`) |
| --------- | ------ | --------------------------------------------- |
| Same neutral confirmation whether or not the account exists | Client done | "the same confirmation for …" |
| An allowlisted reset link opens the reset screen; other hosts and paths are ignored | In-app done; verified links blocked on the web files | "allowlist", "links delivered by the platform" |
| Expired or used token is rejected and the app explains how to get a new link | Client done | "an expired or used token is explained", "a refused token offers a new link" |
| Account or company hints in the link prove nothing | Done | "company, account or redirect hints in the link are dropped" |

## Writes

Both calls are in the [write register](../write-operations.md): no key, never
resent automatically.

## Not verified

- No run on an emulator or phone and no real backend: server behaviour is read
  from `users.service.ts` and stubbed in tests.
- Android manifest merge and APK build: the local Flutter (3.50.3) cannot
  configure this Android project (AGP 8.9.1). The host-parsing Gradle code was
  run on its own. CI's `android-release` job is the first full check.
- iOS build and signing.
