# Setup readiness (WSP-3)

Invoices shows what setup is missing before anyone tries to issue (F1 step 5,
F2). Onboarding and operational readiness are separate, as on the server:

- **Onboarding:** three steps, Company Profile → Tax Settings → Invoice
  Template (the web's `SETUP_FLOW_STEPS`). Each reads **Saved**, **Skipped**
  or **Needs setup**.
- **Operational readiness:** the server's `isComplete`, meaning every
  requirement it checks before issuing is met: company profile, tax
  settings, document series, products and services, customers, and users
  and roles. Skipping or finishing onboarding never makes a seller ready.

## Where it comes from

| What              | Endpoint                         | Notes                                                                                                                                                                                                          |
| ----------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Readiness         | `GET /setup/state`               | `isComplete`, `requirements`, `setupSteps`, `skippedSteps`, `onboardingFinished`. Read fresh for the current workspace; a switch starts from loading (P03). Never `initialize-records`: reading seeds nothing. |
| Skip a step       | `POST /setup/skip-step` `{step}` | Administrator only. Asked to confirm first. A registered replay-safe write ([`write-operations.md`](write-operations.md)).                                                                                     |
| Finish onboarding | `POST /setup/finish-onboarding`  | Administrator only, offered once every step is saved or skipped. Registered replay-safe write.                                                                                                                 |

`GET /setup/module-records` is left to the SET screens that list records.

## What each user sees

| Who                                                                                                       | Sees                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A ready seller (anyone)                                                                                   | Nothing; issuing follows the user's keys.                                                                                                                                                                                                                                                                                                |
| An administrator who may change setup (`setup.company.manage` and administrator authority, not read-only) | "Finish invoice setup": each step with its status, an **Open** link to its screen (`/more/company-profile`, `/more/tax-settings`, `/more/invoice-setup`; SET-1, SET-4, SET-3), **Skip** (confirmed) and **Finish onboarding**, then "Still required before issuing", with links to the screens for what the server still reports missing |
| Staff, or anyone in a read-only workspace (G08)                                                           | "Invoicing is not set up yet" and "An administrator must finish: …", naming the missing requirements, with each step's status; no links and no actions. A read-only workspace also shows its read-only reason.                                                                                                                           |

## Issuing actions

Create and post (`invoice.draft.write`, `invoice.post.write`) are enabled only
when the server says the seller is ready. `actionAvailability(…, readiness:)`
keeps them disabled with a reason:

| Readiness | Reason shown                                                                                                  |
| --------- | ------------------------------------------------------------------------------------------------------------- |
| loading   | "Checking invoice setup. Creating and posting start once it is confirmed."                                    |
| failed    | "Invoice setup could not be checked. Creating and posting stay off until it loads." (with Retry on the panel) |
| not ready | "Invoice setup is not finished. Creating and posting start once it is."                                       |

None of these claims a denial or an administrator refusal (P11). Other
actions are not affected.

## Server checks (AC5)

Skip, finish and complete answer 403 to anyone who may not change setup, and
each refusal is audited. The setup controller marks them
`@AuditPageDenial({ module: "setup", entityName: "Setup progress" })`, and
`FreshActorGuard` audits a marked endpoint's refusals with a `reason`:

- `read_only_workspace`: a `viewer` client membership (G08);
- `read_only_company_access`: no write authority;
- the page grant (no reason field, as for DSH-1): no `/accounting/company-profile`;
- `administrator_required`: skip and finish need administrator authority,
  checked in the controller with the service's own rule and message.

The 403 status and message are unchanged; endpoints without the marker are
unchanged. Proof: `apps/backend/test/setup-read-only.e2e-spec.ts`.

## Tests

- `test/setup_readiness_test.dart` covers parsing, gating, idempotency keys
  and the resend, and the panel for each role, state and accessibility.
- `integration_test/setup_readiness_test.dart` is the device proof in the
  sandbox's new client (firm administrator and read-only user).
