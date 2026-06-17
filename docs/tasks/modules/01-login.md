# Module Tasks: Login

Route: `/login`  
Source stories: `QBY-AUTH-001`, `QBY-AUTH-002`  
Priority: P0

## Scope

Authenticate the single Super Administrator role and always route the first operational session into setup.

## Tasks

- [ ] Keep the screen as one polished centered login form.
- [ ] Remove any right-side illustration, carousel, or split-panel content.
- [ ] Show Quanby logo, product name, version text, email, password, password visibility toggle, login button, shortcut helper, and seeded quick-login card.
- [ ] Use the existing auth API/session mechanism for manual login.
- [ ] Add pending state to the login button and block duplicate submits.
- [ ] Add generic invalid-credentials error handling.
- [ ] Add network/server error handling that preserves typed email.
- [ ] Implement `Ctrl + Enter` and `Cmd + Enter` submit behavior.
- [ ] Wire quick login to the seeded `admin@quanby.com` Super Administrator account.
- [ ] Redirect successful login to `/accounting/company-profile`.
- [ ] Redirect to `/force-password-change` first when password policy requires it.
- [ ] Ensure no legacy role routing remains after login.
- [ ] Keep mobile layout centered and readable without horizontal scroll.

## Data And API

- [ ] Confirm seeded user uses `user_type = SuperAdmin`.
- [ ] Confirm login response exposes session, password-change state, and setup state.
- [ ] Confirm failed login does not reveal whether email or password was wrong.

## Tests

E2E spec: `apps/web/e2e/01-login.spec.ts`

- [ ] Valid email/password logs in and redirects to setup.
- [ ] Quick login logs in and redirects to setup.
- [ ] Invalid credentials show a safe error.
- [ ] Double-clicking Login only submits once.
- [ ] Password-change-required user redirects to `/force-password-change`.
- [ ] Mobile viewport shows only the form and no clipped fields.

## Done

- [ ] Login is clean, single-form only, and always routes Super Administrator correctly.
