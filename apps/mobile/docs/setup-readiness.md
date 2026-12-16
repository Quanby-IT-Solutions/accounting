# Setup readiness (WSP-3, RON-414)

Setup is the web's three steps: Company Profile → Tax Settings → Invoice
Template (`SETUP_FLOW_STEPS`). Each reads **Saved**, **Skipped** or **Needs
setup**. A company administrator who has not finished them is kept in setup,
and creating and posting stay off for them until `onboardingFinished`.

Nothing else blocks an invoice. What the server still lists in `requirements`
(number range, products, customers, users) is not shown and gates nothing, as
on the web. Staff are never asked about setup: the phone does not read
`/setup/state` for their actions.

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
| Setup finished, or anyone who may not run setup                                                           | Nothing |
| An administrator who may change setup (`mayRunSetupWizard`) and has not finished it                       | "Finish invoice setup": each step with its status, an **Open** link to its screen, **Skip** (confirmed), "Set up step by step" and **Finish onboarding** |

## The number range

The new-invoice form (`InvoiceNumberingSection`) reads
`GET /workspace-data/resolve-document-series` for the invoice type. With no
range (404 or 409):

| Who | Sees |
| --- | --- |
| An administrator, company series | The server's reason and the web's `rangeOnly` form: starting, next unused and last allowed number, typed at the template's number length. Saving it (`series.create`) removes the form and the invoice goes on |
| Anyone else | The reason and "Ask your company administrator to configure invoice numbering before saving an invoice." |
| A branch with its own series | The reason and a link to Branch & Numbering |

## Issuing actions

For that administrator, create and post (`invoice.draft.write`,
`invoice.post.write`) wait for finished onboarding (`watchIssueReadiness`).
`actionAvailability(…, readiness:)` keeps them disabled with a reason:

| Readiness | Reason shown                                                                                                  |
| --------- | ------------------------------------------------------------------------------------------------------------- |
| loading   | "Checking invoice setup. Creating and posting start once it is confirmed."                                    |
| failed    | "Invoice setup could not be checked. Creating and posting stay off until it loads." (with Retry on the panel) |
| not finished | "Invoice setup is not finished. Creating and posting start once it is."                                       |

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
