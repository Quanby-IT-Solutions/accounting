# Tasks: Authentication, Onboarding, and Navigation

Source stories: `QBY-AUTH-*`, `QBY-ONBOARD-*`, `QBY-NAV-001`

## Module: Login

Routes:

- `/login`

Tasks:

- [ ] Keep the login page as a single centered form with no right-side illustration panel.
- [ ] Show Quanby logo, product name, version text, email field, password field, password visibility toggle, login button, shortcut helper, and seeded quick-login account.
- [ ] Wire manual login to the auth API and preserve the existing session cookie behavior.
- [ ] Wire quick login to `admin@quanby.com` and the seeded Super Administrator account.
- [ ] Redirect successful login to `/accounting/company-profile`.
- [ ] Redirect to `/force-password-change` first when `mustChangePassword` or password expiry requires it.
- [ ] Show a generic invalid credentials message without exposing whether email or password failed.
- [ ] Disable duplicate submit while the login request is pending.
- [ ] Add keyboard submit behavior for `Ctrl + Enter` and `Cmd + Enter`.
- [ ] Add loading, validation, and network-error UI states.
- [ ] Add auth tests for valid login, invalid login, quick login, duplicate submit prevention, and setup redirect.

Data and API:

- [ ] Confirm seeded Super Administrator user exists with `user_type = SuperAdmin`.
- [ ] Confirm login response includes enough user/setup flags to choose the next route.
- [ ] Ensure login does not depend on any removed role types.

## Module: Force Password Change

Routes:

- `/force-password-change`

Tasks:

- [ ] Add a focused password-change form if the route does not already have one.
- [ ] Require current password, new password, confirm password, and password strength validation.
- [ ] Prevent using the existing password as the new password.
- [ ] Clear `mustChangePassword` after successful change.
- [ ] Redirect to `/accounting/company-profile` after the password change succeeds.
- [ ] Prevent bypassing this route while password change is still required.
- [ ] Audit successful and failed password-change attempts.
- [ ] Add tests for required fields, mismatch, weak password, success redirect, and bypass prevention.

## Module: First-Login Setup Entry

Routes:

- `/accounting/company-profile`

Tasks:

- [ ] Show the "Setup your account" panel above company profile content when setup is incomplete.
- [ ] Show setup progress for Company Profile, Chart of Accounts, Tax Configuration, Branch Setup, POS Terminals, Products and Services, Customers, and Users and Roles.
- [ ] Add direct action links from each setup step to its route.
- [ ] Highlight the next incomplete setup step.
- [ ] Persist setup progress in the database rather than only in client state.
- [ ] Show a completed state once all required setup checks pass.
- [ ] Ensure the panel is responsive on mobile and does not hide the company profile table.
- [ ] Add tests for incomplete setup, one completed step, all completed steps, and mobile layout.

Setup completion rules:

- [ ] Company profile requires TIN, registered name, address, RDO code, BIR COR number, registered email, registered phone, PTU/accreditation, and software version.
- [ ] Chart of Accounts requires all system posting accounts needed by sales, VAT, inventory, COGS, AR, AP, cash, discount, refund, and retained earnings.
- [ ] Tax Configuration requires active output VAT and non-VAT/exempt mappings.
- [ ] Branch Setup requires at least one head office branch with RDO and PTU data.
- [ ] POS Terminals requires at least one active terminal with serial/model/accreditation/PTU and receipt sequence.
- [ ] Products and Services requires at least one active sellable item with barcode, description, tax, sales, inventory, and COGS mappings.
- [ ] Customers requires a walk-in customer plus required customer fields for credit customers.
- [ ] Users and Roles requires the Super Administrator account to be active and linked to company/branch/terminal context.

## Module: Workspace Gate and Navigation

Routes:

- `/dashboard`
- `/accounting/*`

Tasks:

- [ ] Gate workspace routes when setup is incomplete.
- [ ] Allow setup routes while setup is incomplete.
- [ ] Redirect incomplete setup attempts back to `/accounting/company-profile`.
- [ ] Avoid redirect loops between login, setup, and dashboard.
- [ ] Keep all accounting sidebar links visible to the Super Administrator.
- [ ] Remove or hide obsolete role-gated behavior that assumes non-superadmin roles.
- [ ] Add loading states while session/setup status is being resolved.
- [ ] Add a clear error state if setup status cannot be loaded.
- [ ] Add route tests for direct deep links to setup pages, sales pages, dashboard, and login.

Done when:

- [ ] A fresh seeded login always lands on setup.
- [ ] Setup incomplete users cannot create transactions.
- [ ] Setup complete users can open every accounting route directly.
