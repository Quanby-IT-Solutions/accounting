# Sandbox accounts

Synthetic accounts in the mobile sandbox, one per role (guide §2, §10). **Names only**: this file never holds a password, and neither does any other file in the repository.

| Role                          | Account                                  | Home company                                          | What the server says about it                                                                                                |
| ----------------------------- | ---------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Business administrator        | `admin@north.demo.quanby.example`        | North Trading Demo                                    | Company administrator, no branch lock                                                                                        |
| Accounting-firm administrator | `firm-admin@sandbox.demo.quanby.example` | Quanby Platform Demo (an accounting firm)             | Firm selector (`firm_admin`); can act for Sandbox Client Demo                                                                |
| Assigned branch staff         | `branch-1@north.demo.quanby.example`     | North Trading Demo, North Branch                      | Staff locked to one branch                                                                                                   |
| Read-only user                | `read-only@sandbox.demo.quanby.example`  | Quanby Platform Demo; `viewer` of Sandbox Client Demo | In the client: `workspaceRole: viewer`, `isReadOnlyWorkspace: true`; any write gets 403 "This client workspace is read-only" |

`seed:invoicing` creates the business administrator and the branch staff (and the other demo accounts). The sandbox creates the firm administrator and the read-only user through the API (`packages/e2e-web/scripts/sandbox-accounts.mjs`). The sandbox checks every row of this table on every run and stops if one doesn't hold.

The read-only user is on the sandbox's `PLATFORM_ADMIN_USER_IDS`, because today's server honours a `viewer` client membership only for allowlisted users (`packages/db/src/workspace-access.ts`). It isn't an administrator. Treat it as the read-only role and never show it platform tools (FND-4).

### Account with email two-factor (ACC-1)

`two-factor@sandbox.demo.quanby.example` (North Trading Demo, Head Office staff) has two-factor turned on. Signing in asks for an emailed code. The sandbox creates it through the API and turns two-factor on with a real emailed code, then checks that sign-in asks for one. It isn't one of the four roles above; its credentials are under `twoFactorAccount` in the credentials file.

### Account that must change its password (ACC-2)

`password-change@sandbox.demo.quanby.example` (North Trading Demo, Head Office staff) is created by North's administrator through `users.create`, which sets `mustChangePassword` like any administrator-issued temporary password. Signing in leads only to the change screen. Once its password is changed, rebuild the sandbox to get it back in that state. Its credentials are under `passwordChangeAccount` in the credentials file.

### Sandbox mail inbox

The sandbox backend sends email (sign-in codes) to a **Mailpit** container instead of anyone's mailbox. Its inbox URL is printed at start and stored under `mailInbox` in the credentials file (`web` for a browser on the computer, `androidEmulator` for the emulator). Open it to read a code by hand.

## Getting the credentials

Passwords are **new on every sandbox run**. The accounts and emails stay the same.

- **Local sandbox**: `pnpm --filter @repo/e2e-web sandbox` writes them to `packages/e2e-web/.auth/sandbox-accounts.json`, readable only by you (0600) and git-ignored.
- **Shared sandbox**: the operator who runs the sandbox shares that file only through the team's approved secret channel (the password manager or secret store the team uses). Never send it in chat, email, an issue, a PR, a screenshot, a log or an app build.

When a sandbox is rebuilt, everyone fetches the new file; old passwords stop working.

## Rules

- Synthetic data only (guide §10). Never add a real person, company, TIN or customer.
- Never create these accounts in the shared `invoicing` database. They exist only in the sandbox's own container.
- Two-factor and forced password change are off for these accounts (ACC-1 and ACC-2 add their own test accounts).
