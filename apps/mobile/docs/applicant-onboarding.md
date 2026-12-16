# Applicant onboarding (ACC-9)

The applicant side of the web's `/onboarding`
(`apps/web/features/landing/components/marketing-onboarding.tsx`). The review
side (`/accounting/onboarding-applications`) is web only.

## Who sees it

| Session | Where the router sends it |
| ------- | ------------------------- |
| `onboardingRequired: true` (session check) or `restrictedRedirectPath: "/onboarding"` (sign-in answer) | `/onboarding`, from every route. Nothing is remembered as a destination. |
| The same, with `mustChangePassword` | `/change-password` first (ACC-2), then `/onboarding`. |
| `isOnboardingAdmin: true` (a dedicated reviewer) | `/onboarding-review`: "Review applications on the web", and Sign out. |
| Anyone else on either screen | On, as from a finished sign-in step. |

`needsApplicantOnboarding` and `isOnboardingReviewerOnly`
(`auth_provider.dart`) decide; `appRedirect` stays pure
(`test/app_redirect_test.dart`). `WorkspaceController` resolves no workspace
for either account: the server refuses their workspace calls ("Complete
onboarding before accessing the workspace."), and no `x-workspace-*` header is
ever sent.

A reviewer signing in is known as one only from the session check
(`get-session`), which the sign-in answer is not. The server refuses their
company list, so `WorkspaceController` reads the session again once and the
router then opens `/onboarding-review` (RON-368). Some reviewers may also open
the system administration pages ([`system-admin.md`](system-admin.md)).

## The form

Three steps, as on the web: **Business details**, **Documents**, **Review and
submit**. Labels, help texts, options, the five categories and limits are
copied from the web and the contract (`applicant_application.dart`):

| Field | Required | Limit | Rule |
| ----- | -------- | ----- | ---- |
| Registered business name | yes | 200 | |
| Trade name | no | 200 | |
| TIN | yes | 20 | `^(?:[0-9]{9}|[0-9]{3}-[0-9]{3}-[0-9]{3})$` |
| Branch code | no | 5 | empty or five digits |
| RDO (Revenue District Office) | yes | 120 | |
| Registered address | yes | 500 | |
| Contact person | yes | 160 | starts from the account name |
| Position | no | 120 | |
| Mobile or phone | yes | 40 | |
| Taxpayer size (EOPT classification) | yes | 50 | one of the web's five options |
| Anything we should know? | no | 1500 | |

- **Next: documents** checks the fields on the phone, then saves. **Save
  draft** saves without checking, as on the web. The TIN is checked with the
  server's submission rule, which is slightly stricter than the web's HTML
  pattern (the web lets `123-456789` past this step and the server then
  refuses the submission).
- A save sends every key the server sent with the form's values, trimmed, so
  older keys (`branchCount`, `system`, ...) are kept.
- **Documents:** the web's four (`documentChecklist`, RON-394): BIR Form 2303
  and the representative's ID, required to continue, then the SEC, DTI or CDA
  registration and the mayor's or business permit, optional. The contract has
  nine kinds; one the form no longer asks for shows only when the application
  already has a file of it, so it can be seen and removed. Review and the
  reviewer's screens list every file. Add a file by camera, photos
  or the file picker (PDF, JPG or PNG; no permission needed for files). A
  file must be non-empty, at most 5 MB, and a PDF, JPEG or PNG by name (files)
  and by content. At most 3 per category and 20 in all; Add is disabled when
  full. Remove has no confirmation, as on the web.
- **Review and submit:** the saved details and documents, and the consent
  box: "I've read the privacy policy and consent to the use of my information
  for onboarding." Without the box ticked nothing is sent. As on the web
  (RON-397), the box can be checked only after the privacy policy was scrolled
  to its end: until then a tap on it opens the policy inside the app
  (`ApplicantPolicyReader`), whose "I've read and agree" turns on at the end
  and checks the box; closing it another way does not. A policy that fits on
  the screen counts as read. The text and dates are the web's, generated with
  the public pages ([`public-info.md`](public-info.md)).

### Layout (RON-374)

- Each step opens at its top, under `StepProgressBar` and its title. The title
  is the only live region, so a step change is announced once.
- The details are grouped (`applicantDetailGroups`), in the form and in the
  review. TIN and branch code, and contact person and position, sit side by
  side from 600 wide; the review has two columns from 840.
- The pinned bar holds the main action, **Save draft** or **Back**, and the
  saved state: "Last saved …" (the server's `updatedAt`, in Manila time),
  "Changes not saved yet." or "Not saved yet.".
- Each document category shows Missing (Not added when optional), Uploading,
  Uploaded, Upload failed with the reason, or Not confirmed after a lost
  answer.
- **Edit** on a review group opens its step; the main action (which saves the
  details) or Back returns to the review. Back does not leave unsaved details,
  because the review shows, and Submit sends, the saved ones.

`test/ron_374_onboarding_form_test.dart` covers this.

## Writes

| Operation | Endpoint | Body |
| --------- | -------- | ---- |
| `applicant.save` | `PUT /onboarding/application` | `{version, details}` |
| `applicant.uploadDocument` | `POST /onboarding/application/documents` | multipart `file`, `kind`, `version` |
| `applicant.removeDocument` | `DELETE /onboarding/application/documents/{id}` | `{version}` |
| `applicant.submit` | `POST /onboarding/application/submit` | `{version, consent: true}` |

Each saves its `operation_record` first (for an upload, the facts only, never
the bytes) under the user's own database with no company or branch
(`applicantRecordContext`), and sends its UUID as `Idempotency-Key`. The
backend keeps no receipt for an applicant (it has no company), so the key
alone proves nothing; what stops a second write is the application
`version`: every write needs the current one and moves it on, so a resend
after the first took effect gets 409. None is replay-safe, and none is resent
automatically.

After a lost answer (timeout, lost connection, 5xx, a 2xx that is not an
application) the app re-reads the application before anything else:

- it shows the change (a newer version with the same details, the new file,
  the file gone, or `submitted`): settled;
- another version: something else changed it; the form locks as on a 409;
- the same version: it did not happen; **Try again** sends the same UUID and
  payload (and the same file, held in memory).

The notice is neutral, never red. A 409 shows the web's sentence and locks
the form until **Reload saved application**.

## States

| Status | Shown |
| ------ | ----- |
| Draft | the form |
| Changes requested | the form, under "Changes requested by our team": the marked items with their remarks, then the note (RON-395, below) |
| Under review (`submitted`) | read-only: the message card, "What happens next", "Submitted details and documents" and "Contact support" (RON-398, below) |
| Approved | the same page with "Congratulations, you're approved!", every step done and **Open your workspace**, which reads the session again; the router then opens workspace selection |
| No application | "There's no onboarding application for this account." and **Go to your workspace** (the same session re-read) |
| Load failed | "We couldn't load your application." with Retry |

There is no "rejected" status in the contract.

### Submitted and approved (RON-398)

`ApplicantStatusView` has the web's parts, order and words. The date submitted
is Manila time. A submitted application is read again 4 seconds after the last
answer, as on the web, only while this page is on top and the app is in the
foreground (`appForegroundProvider`), and at once when the applicant returns
to the app; there is no "Refresh status". A failed check is ignored and the
next one follows. The web's confetti is left out: the app has no decorative
motion.

### Corrections (RON-395)

A reviewer can mark details and documents (`corrections`: an item and an
optional remark) with or without a note. As on the web, "Your application
needs corrections" opens by itself with the items and the note, each marked
field or document says "Needs correction." with its remark, and **Start
correcting** opens the step of the first item and moves to it (**Update my
application**, the top of the form, when there is only a note). Items are in
the order this form shows them, details first. A kind the form no longer asks
for is still named. `test/ron_395_onboarding_corrections_test.dart` covers
this.

## Errors

Fixed sentences only (`applicantRefusalMessage`), never the server's text:
403 on any write, 413, 429 and 400 on upload, 400 on save and submit, 404 on
remove, anything else "Unable to update your application. Please try again." The reviewer's note is the
application's data and is shown as written, as on the web. Document bytes and
URLs are never logged.

## Open questions

- Downloading a saved document (the web links each name) is not offered.
- "Need help? Contact support" (the web's `/contact`) is not offered.

## Opening an uploaded file (RON-396)

Every uploaded file shows its type and size ("PDF · 1.2 MB · View", the web's
words) in the Documents step, the review, and the submitted and approved
pages. A tap opens `ApplicantDocumentViewer`, which reads
`GET /onboarding/applications/{userId}/documents/{documentId}` with
`no-store`. The bytes stay in memory while the viewer is open and are never
cached or logged. "Share or save" writes a temporary copy, opens the share
sheet and deletes the copy, also after a failure. Files can be removed only
in the Documents step.

On Android the share library keeps its own copy in the app's private cache
until the next share, because the receiving app may still be reading it. This
is the same for every file the app shares.
