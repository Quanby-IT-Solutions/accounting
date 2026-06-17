# Module Tasks: Force Password Change

Route: `/force-password-change`  
Source story: `QBY-AUTH-003`  
Priority: P0

## Scope

Force the Super Administrator to change password before setup when account policy requires it.

## Tasks

- [ ] Build or verify the password-change page exists and loads directly.
- [ ] Add current password, new password, confirm password, and submit controls.
- [ ] Add password visibility toggles with accessible labels.
- [ ] Validate required fields, password confirmation match, password strength, and reuse prevention.
- [ ] Submit through the auth/password API.
- [ ] Clear `mustChangePassword` or equivalent flag on success.
- [ ] Redirect to `/accounting/company-profile` after success.
- [ ] Block direct navigation to workspace pages while password change is required.
- [ ] Show pending, success, validation, and server-error states.
- [ ] Audit successful and failed password-change attempts without storing password values.

## Data And API

- [ ] Confirm schema has password-change state fields.
- [ ] Confirm session refreshes after password change.
- [ ] Confirm audit payload masks all secrets.

## Tests

E2E spec: `apps/web/e2e/02-force-password-change.spec.ts`

- [ ] Required field validation works.
- [ ] Mismatched confirm password blocks submit.
- [ ] Weak password blocks submit.
- [ ] Successful password change redirects to setup.
- [ ] Direct workspace URL redirects back while password change is required.

## Done

- [ ] No user can bypass required password change before setup.
